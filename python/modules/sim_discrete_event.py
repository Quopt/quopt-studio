# Copyright (C) 2026 Quopt IT Services B.V.
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
#
# This file is part of Quopt Studio. It is dual licensed. You may use it
# under the terms of:
#   - the GNU Affero General Public License, version 3, as published by the
#     Free Software Foundation (see the LICENSE file), or
#   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
#
# This program is distributed in the hope that it will be useful, but WITHOUT
# ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
# FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
#
"""sim.discrete_event: processes and events on a simulated clock (ROADMAP 7j).

A second kind of simulation next to system dynamics (ADR-0034), in the style of
Simula's process view: every entity (a patient, an order, a ship) follows the
script of its process, step by step, and the simulated clock jumps from event
to event. The model is data, three tables in the `.qs`:

- `sources`: where entities come from. One row per arrival stream: process,
  interarrival (a duration, see below), first (time of the first arrival,
  default 0), limit (at most this many entities; empty for no limit), doc.
- `resources`: name, capacity (whole units, such as 2 doctors), doc.
- `processes`: the scripts. One row per step: process, step (a label), action,
  resource, amount (default 1), duration, next, probability, doc. Actions:
    seize    wait (first come, first served) until `amount` units of
             `resource` are free, then take them
    hold     let `duration` pass (Simula's hold)
    release  give `amount` units of `resource` back
    branch   with `probability` go on at step `next`, otherwise at the next row
    goto     go on at step `next`
    leave    leave the system (also at the end of the script)
  An entity that still holds units when it leaves gives them back.

Durations are a number or one of exp(mean), uniform(a, b), normal(mean, sd)
(cut at 0), lognormal(mean, sd), tri(low, mode, high) and const(x); never
Python's eval. Random numbers come from one generator seeded with `seed`, so a
run is reproducible and a set of seeds is a set of replications (ADR-0011).

Statistics start after `warmup`. Outputs: `timeline` (every `save_every` time
units: entities in the system, and per resource the queue and the units in
use), `entities` (one row per entity: arrival, departure, time waited, time in
the system), `summary` (per resource: utilisation, mean and largest queue, mean
wait, number served; per process: entities, mean and 90th percentile of the
wait and of the time in the system), `structure` (the model as rows, for the
page and the assistant) and `labels` (titles for the charts).
"""
import heapq
import math
import re

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

ACTIONS = ("seize", "hold", "release", "branch", "goto", "leave")
DIST = re.compile(r"^\s*([a-z]+)\s*\(\s*([^()]*)\)\s*$", re.I)
NPARAMS = {"exp": 1, "uniform": 2, "normal": 2, "lognormal": 2, "tri": 3, "const": 1}


def _col(b, name, default=""):
    if b is None or name not in b.schema.names:
        return [default] * (0 if b is None else b.num_rows)
    return [default if v is None or (isinstance(v, float) and math.isnan(v)) else v for v in b[name]]


def duration(text, where):
    """A duration as a function of the random generator; checked once, here."""
    if text is None or str(text).strip() == "":
        raise ValueError(f"{where}: a duration is needed")
    s = str(text).strip()
    try:
        x = float(s)
    except ValueError:
        pass
    else:
        if x < 0:
            raise ValueError(f"{where}: a duration cannot be negative")
        return (lambda rng: x), x
    m = DIST.match(s)
    if not m or m.group(1).lower() not in NPARAMS:
        raise ValueError(f"{where}: {s!r} is not a duration; use a number or {', '.join(f'{k}(…)' for k in NPARAMS)}")
    kind = m.group(1).lower()
    try:
        a = [float(v) for v in m.group(2).split(",") if v.strip() != ""]
    except ValueError:
        raise ValueError(f"{where}: {s!r} needs numbers between the brackets") from None
    if len(a) != NPARAMS[kind]:
        raise ValueError(f"{where}: {kind} takes {NPARAMS[kind]} number(s)")
    if any(v < 0 for v in a):
        raise ValueError(f"{where}: {s!r}: numbers cannot be negative")
    if kind == "exp":
        return (lambda rng: rng.exponential(a[0])), a[0]
    if kind == "uniform":
        lo, hi = sorted(a)
        return (lambda rng: rng.uniform(lo, hi)), (lo + hi) / 2
    if kind == "normal":
        return (lambda rng: max(0.0, rng.normal(a[0], a[1]))), a[0]
    if kind == "lognormal":
        if a[0] <= 0:
            raise ValueError(f"{where}: lognormal needs a mean above 0")
        s2 = math.log(1 + (a[1] / a[0]) ** 2)
        mu = math.log(a[0]) - s2 / 2
        return (lambda rng: rng.lognormal(mu, math.sqrt(s2))), a[0]
    if kind == "tri":
        lo, mode, hi = a
        if not lo <= mode <= hi or lo == hi:
            raise ValueError(f"{where}: tri(low, mode, high) needs low <= mode <= high and low < high")
        return (lambda rng: rng.triangular(lo, mode, hi)), (lo + mode + hi) / 3
    return (lambda rng: a[0]), a[0]


class Model:
    def __init__(self, sources, resources, processes):
        for b, name in ((sources, "sources"), (resources, "resources"), (processes, "processes")):
            if b is None:
                raise ValueError(f"the input {name} is needed")
        self.resources = {}
        for n, cap, doc in zip(_col(resources, "name"), _col(resources, "capacity", None), _col(resources, "doc")):
            n = str(n).strip()
            if not n:
                continue
            if n in self.resources:
                raise ValueError(f"resource {n!r} is defined twice")
            if cap is None or float(cap) < 1 or float(cap) != int(float(cap)):
                raise ValueError(f"resource {n!r}: capacity must be a whole number of at least 1")
            self.resources[n] = {"capacity": int(float(cap)), "doc": str(doc or "")}
        self.scripts = {}
        cols = ("process", "step", "action", "resource", "amount", "duration", "next", "probability", "doc")
        for i, row in enumerate(zip(*[_col(processes, c, None) for c in cols])):
            proc, step, action, res, amount, dur, nxt, prob, doc = row
            proc = str(proc or "").strip()
            if not proc:
                continue
            where = f"process {proc!r}, step {str(step or i + 1)!r}"
            action = str(action or "").strip().lower()
            if action not in ACTIONS:
                raise ValueError(f"{where}: action must be one of {', '.join(ACTIONS)}")
            st = {"step": str(step).strip() if step not in (None, "") else str(len(self.scripts.get(proc, [])) + 1),
                  "action": action, "resource": str(res or "").strip(), "amount": 1, "next": str(nxt or "").strip(),
                  "probability": None, "doc": str(doc or ""), "duration": str(dur or "").strip()}
            if action in ("seize", "release"):
                if st["resource"] not in self.resources:
                    raise ValueError(f"{where}: {st['resource']!r} is not a resource")
                st["amount"] = int(float(amount)) if amount not in (None, "") else 1
                if not 1 <= st["amount"] <= self.resources[st["resource"]]["capacity"]:
                    raise ValueError(f"{where}: amount must be between 1 and the capacity of {st['resource']!r}")
            if action == "hold":
                st["draw"], st["mean"] = duration(dur, where)
            if action == "branch":
                try:
                    p = float(prob)
                except (TypeError, ValueError):
                    raise ValueError(f"{where}: branch needs a probability between 0 and 1") from None
                if not 0 <= p <= 1:
                    raise ValueError(f"{where}: branch needs a probability between 0 and 1")
                st["probability"] = p
            self.scripts.setdefault(proc, []).append(st)
        for proc, script in self.scripts.items():
            labels = [s["step"] for s in script]
            if len(set(labels)) != len(labels):
                raise ValueError(f"process {proc!r}: step labels must be unique")
            for s in script:
                if s["action"] in ("branch", "goto"):
                    if s["next"] not in labels:
                        raise ValueError(f"process {proc!r}, step {s['step']!r}: next step {s['next']!r} is not in the script")
                    s["to"] = labels.index(s["next"])
        self.sources = []
        for proc, ia, first, limit, doc in zip(_col(sources, "process"), _col(sources, "interarrival", None), _col(sources, "first", None),
                                               _col(sources, "limit", None), _col(sources, "doc")):
            proc = str(proc or "").strip()
            if not proc:
                continue
            if proc not in self.scripts:
                raise ValueError(f"source for {proc!r}: there is no process with that name")
            draw, mean = duration(ia, f"source for {proc!r}")
            if mean <= 0:
                raise ValueError(f"source for {proc!r}: the time between arrivals must be above 0")
            lim = None if limit in (None, "") else int(float(limit))
            self.sources.append({"process": proc, "draw": draw, "mean": mean, "interarrival": str(ia),
                                 "first": float(first) if first not in (None, "") else 0.0, "limit": lim, "doc": str(doc or "")})
        if not self.sources:
            raise ValueError("sources has no arrival stream")


class Run:
    def __init__(self, model, stop, seed=1, warmup=0.0, max_entities=200000):
        if not stop > 0:
            raise ValueError("stop must be above 0")
        if not 0 <= warmup < stop:
            raise ValueError("warmup must be at least 0 and before stop")
        self.m, self.stop, self.warmup = model, float(stop), float(warmup)
        self.rng = np.random.default_rng(int(seed))
        self.max_entities = int(max_entities)
        self.events, self.seq, self.now = [], 0, 0.0
        self.free = {r: v["capacity"] for r, v in model.resources.items()}
        self.queue = {r: [] for r in model.resources}  # FIFO of (entity, amount)
        self.change = {r: [(0.0, 0, 0)] for r in model.resources}  # (time, queue length, units in use)
        self.inside = [(0.0, 0)]
        self.waits = {r: [] for r in model.resources}
        self.served = {r: 0 for r in model.resources}
        self.entities = []  # dicts

    def at(self, t, fn, *args):
        self.seq += 1
        heapq.heappush(self.events, (t, self.seq, fn, args))

    def _mark(self, r):
        cap = self.m.resources[r]["capacity"]
        self.change[r].append((self.now, len(self.queue[r]), cap - self.free[r]))

    def arrive(self, src, k):
        if len(self.entities) >= self.max_entities:
            raise ValueError(f"more than {self.max_entities} entities: shorten the run or raise max_entities")
        e = {"id": len(self.entities) + 1, "process": src["process"], "arrival": self.now, "departure": math.nan,
             "wait": 0.0, "pc": 0, "held": {}, "since": None}
        self.entities.append(e)
        self.inside.append((self.now, self.inside[-1][1] + 1))
        if src["limit"] is None or k + 1 < src["limit"]:
            self.at(self.now + src["draw"](self.rng), self.arrive, src, k + 1)
        self.advance(e)

    def advance(self, e):
        script = self.m.scripts[e["process"]]
        while e["pc"] < len(script):
            s = script[e["pc"]]
            a = s["action"]
            if a == "seize":
                r, n = s["resource"], s["amount"]
                if self.free[r] >= n and not self.queue[r]:
                    self._take(e, r, n, 0.0)
                    e["pc"] += 1
                    continue
                self.queue[r].append((e, n))
                e["since"] = self.now
                self._mark(r)
                return
            if a == "hold":
                e["pc"] += 1
                self.at(self.now + s["draw"](self.rng), self.advance, e)
                return
            if a == "release":
                self._give(e, s["resource"], s["amount"])
                e["pc"] += 1
                continue
            if a == "branch":
                e["pc"] = s["to"] if self.rng.random() < s["probability"] else e["pc"] + 1
                continue
            if a == "goto":
                e["pc"] = s["to"]
                continue
            break  # leave
        self.depart(e)

    def _take(self, e, r, n, waited):
        self.free[r] -= n
        e["held"][r] = e["held"].get(r, 0) + n
        e["wait"] += waited
        if e["arrival"] >= self.warmup:
            self.waits[r].append(waited)
            self.served[r] += 1
        self._mark(r)

    def _give(self, e, r, n):
        n = min(n, e["held"].get(r, 0))
        if n <= 0:
            return
        e["held"][r] -= n
        self.free[r] += n
        while self.queue[r] and self.free[r] >= self.queue[r][0][1]:  # first come, first served
            w, k = self.queue[r].pop(0)
            self._take(w, r, k, self.now - w["since"])
            w["pc"] += 1
            self.at(self.now, self.advance, w)
        self._mark(r)

    def depart(self, e):
        for r, n in list(e["held"].items()):
            if n:
                self._give(e, r, n)
        e["departure"] = self.now
        self.inside.append((self.now, self.inside[-1][1] - 1))

    def run(self, report=None):
        for src in self.m.sources:
            self.at(src["first"], self.arrive, src, 0)
        n = 0
        while self.events and self.events[0][0] <= self.stop:
            t, _, fn, args = heapq.heappop(self.events)
            self.now = t
            fn(*args)
            n += 1
            if report and n % 20000 == 0:
                report(int(t), int(self.stop))
        self.now = self.stop
        return self


# ------------------------------------------------------------ statistics
def _step_values(changes, grid):
    """Value of a piecewise-constant series at each time of the grid."""
    ts = np.array([c[0] for c in changes])
    idx = np.searchsorted(ts, grid, side="right") - 1
    return idx


def _time_average(times, values, a, b):
    """Time-weighted mean of a piecewise-constant series on [a, b]."""
    if b <= a:
        return math.nan
    t = np.asarray(times, dtype=float)
    v = np.asarray(values, dtype=float)
    ends = np.append(t[1:], b)
    lo, hi = np.clip(t, a, b), np.clip(ends, a, b)
    return float(np.sum(v * (hi - lo)) / (b - a))


def outputs(run, save_every, entity="entities"):
    m, a, b = run.m, run.warmup, run.stop
    grid = np.arange(0.0, b + 1e-9, float(save_every))
    if grid[-1] < b:
        grid = np.append(grid, b)
    cols = {"time": grid}
    ii = _step_values(run.inside, grid)
    cols["in_system"] = np.array([run.inside[i][1] for i in ii], dtype=float)
    labels = [("time", "Time"), ("in_system", f"{entity.capitalize()} in the system [{entity}]")]
    for r in m.resources:
        ch = run.change[r]
        ix = _step_values(ch, grid)
        cols[f"{r}_queue"] = np.array([ch[i][1] for i in ix], dtype=float)
        cols[f"{r}_busy"] = np.array([ch[i][2] for i in ix], dtype=float)
        labels += [(f"{r}_queue", f"Waiting for {r} [{entity}]"), (f"{r}_busy", f"{r.capitalize()} in use [units]")]
    timeline = Batch(Schema([Field(c, NUMBER) for c in cols]), cols)
    ents = [e for e in run.entities if e["arrival"] >= a]
    dep = np.array([e["departure"] for e in ents], dtype=float)
    arr = np.array([e["arrival"] for e in ents], dtype=float)
    entities = Batch(Schema([Field("id", NUMBER), Field("process", STRING), Field("arrival", NUMBER), Field("departure", NUMBER),
                             Field("wait", NUMBER), Field("time_in_system", NUMBER)]),
                     {"id": np.array([e["id"] for e in ents], dtype=float), "process": np.array([e["process"] for e in ents], dtype=object),
                      "arrival": arr, "departure": dep, "wait": np.array([e["wait"] for e in ents], dtype=float), "time_in_system": dep - arr})
    rows = []
    for r, v in m.resources.items():
        ch = run.change[r]
        t = [c[0] for c in ch]
        busy = _time_average(t, [c[2] for c in ch], a, b)
        q = _time_average(t, [c[1] for c in ch], a, b)
        qmax = max((c[1] for c in ch if c[0] >= a), default=0)
        w = run.waits[r]
        rows.append(["resource", r, float(v["capacity"]), float(run.served[r]), busy / v["capacity"], q, float(qmax),
                     float(np.mean(w)) if w else math.nan, float(np.percentile(w, 90)) if w else math.nan, math.nan, math.nan])
    for proc in m.scripts:
        done = [e for e in ents if e["process"] == proc and not math.isnan(e["departure"])]
        n_all = sum(1 for e in ents if e["process"] == proc)
        w = np.array([e["wait"] for e in done])
        tis = np.array([e["departure"] - e["arrival"] for e in done])
        rows.append(["process", proc, math.nan, float(n_all), math.nan, math.nan, math.nan,
                     float(w.mean()) if len(w) else math.nan, float(np.percentile(w, 90)) if len(w) else math.nan,
                     float(tis.mean()) if len(tis) else math.nan, float(np.percentile(tis, 90)) if len(tis) else math.nan])
    names = ["kind", "name", "capacity", "count", "utilisation", "mean_queue", "max_queue", "mean_wait", "p90_wait",
             "mean_time_in_system", "p90_time_in_system"]
    summary = Batch.from_rows(Schema([Field(c, STRING if c in ("kind", "name") else NUMBER) for c in names]), rows)
    lab = Batch(Schema([Field("name", STRING), Field("title", STRING)]),
                {"name": np.array([x for x, _ in labels], dtype=object), "title": np.array([y for _, y in labels], dtype=object)})
    return timeline, entities, summary, lab


def structure(m):
    rows = []
    for s in m.sources:
        rows.append(["source", s["process"], "", "arrive", "", "", s["interarrival"], "", "",
                     f"first at {s['first']:g}" + (f", at most {s['limit']}" if s["limit"] is not None else ""), s["doc"]])
    for r, v in m.resources.items():
        rows.append(["resource", r, "", "", "", str(v["capacity"]), "", "", "", "", v["doc"]])
    for proc, script in m.scripts.items():
        for i, s in enumerate(script):
            rows.append(["step", proc, s["step"], s["action"], s["resource"], str(s["amount"]) if s["action"] in ("seize", "release") else "",
                         s["duration"] if s["action"] == "hold" else "", s["next"], "" if s["probability"] is None else f"{s['probability']:g}",
                         str(i + 1), s["doc"]])
    names = ["kind", "process", "step", "action", "resource", "amount", "duration", "next", "probability", "order", "doc"]
    return Batch.from_rows(Schema([Field(c, STRING) for c in names]), rows)


def simulate(params, ctx, inputs=None):
    inputs = inputs or {}
    m = Model(inputs.get("sources"), inputs.get("resources"), inputs.get("processes"))
    run = Run(m, float(params["stop"]), int(params.get("seed", 1)), float(params.get("warmup", 0)),
              int(params.get("max_entities", 200000)))
    run.run(lambda t, n: ctx.report(rows=t, rows_total=n) if hasattr(ctx, "report") else None)
    timeline, entities, summary, labels = outputs(run, float(params.get("save_every", 1)), str(params.get("entity") or "entities"))
    ctx.note(entities=len(run.entities), resources=len(m.resources), processes=len(m.scripts))
    return {"timeline": timeline, "entities": entities, "summary": summary, "structure": structure(m), "labels": labels}
