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
"""sim.des_explain: why is an outcome of a discrete event model what it is? (ADR-0026)

The why-analysis of the Discrete event step (ADR-0034), owner 2026-12-21: the
app computes the causes, the language model only tells them. A queueing model
has no equations to walk back, so the causes are found by experiment: the
model runs a few times (replications, seeds seed .. seed + n − 1) and then once
more per change, one change at a time: one more unit of each resource, arrivals
more and less often, every service time longer and shorter by step_pct (10 %).
Every arrival stream and every hold step draws from its own random stream, so
a change meets the same patients with the same service times (common random
numbers) and the difference is the change, not chance. Each change gets its
effect on the target and its share of all effects; with the utilisation,
queue and wait of every resource this names the bottleneck.

A discrete event model has no feedback loops computed: the tools loops,
loop_score and dominance say so and point to causes.
"""
import math

import numpy as np
from sim_discrete_event import Model, Run

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

STEP_PCT = 10.0  # the size of a rate change, ±%, when the step names none (step_pct)


def step_pct(params):
    v = params.get("step_pct")
    v = STEP_PCT if v is None or v == "" else float(v)
    if not 1 <= v <= 50:
        raise ValueError("step_pct must be between 1 and 50")
    return v


def no_loops(pct):
    return ("A discrete event model has no feedback loops computed: its causes come from experiments "
            f"(one more unit of a resource, arrivals and service times {pct:g}% faster or slower). Use causes for them.")


def _lines(lines):
    return Batch(Schema([Field("line", STRING)]), {"line": np.array([str(x) for x in lines], dtype=object)})


def _num(params, key):
    v = params.get(key)
    return None if v is None or v == "" else float(v)


def _fmt(x):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return "–"
    a = abs(x)
    return f"{x:.0f}" if a >= 100 else f"{x:.1f}" if a >= 10 else f"{x:.2f}" if a >= 0.1 else f"{x:.3g}"


def _pct(x):
    return "–" if x is None or math.isnan(x) else f"{x:+.0f}%"


def build(inputs):
    return Model(inputs.get("sources"), inputs.get("resources"), inputs.get("processes"))


def holds(m):
    """Every hold step: (process, step label, the step)."""
    return [(p, s["step"], s) for p, script in m.scripts.items() for s in script if s["action"] == "hold"]


class Streams:
    """Common random numbers: one generator per arrival stream and per hold step,
    reset for each replication, so every variant meets the same draws."""

    def __init__(self, m):
        self.gen = {}
        self.parts = [("src", i, s) for i, s in enumerate(m.sources)] + [("hold", i, s) for i, (_, _, s) in enumerate(holds(m))]
        for kind, i, s in self.parts:
            orig = s["draw"]
            s["draw"] = (lambda rng, o=orig, k=(kind, i), f=s: o(self.gen[k]) * f.get("_scale", 1.0))

    def reset(self, seed):
        ss = np.random.SeedSequence(int(seed))
        for (kind, i, _), child in zip(self.parts, ss.spawn(len(self.parts))):
            self.gen[(kind, i)] = np.random.default_rng(child)


# ------------------------------------------------------------ measures
def targets(m):
    """The outcomes the step can explain: (name, title, unit kind)."""
    out = [("wait", "Mean wait", "time"), ("time_in_system", "Mean time in the system", "time"),
           ("throughput", "Departures per time unit", "rate"), ("in_system", "Entities in the system", "count")]
    for r in m.resources:
        out += [(f"{r}_queue", f"Waiting for {r}", "count"), (f"{r}_busy", f"{r} in use", "count"),
                (f"{r}_utilisation", f"Utilisation of {r}", "share")]
    return out


def _tavg(changes, k, a, b):
    t = np.array([c[0] for c in changes], dtype=float)
    v = np.array([c[k] for c in changes], dtype=float)
    if b <= a:
        return math.nan
    ends = np.append(t[1:], b)
    return float(np.sum(v * (np.clip(ends, a, b) - np.clip(t, a, b))) / (b - a))


def measure(run, name, a, b):
    """One outcome of a finished run over the period a..b."""
    m = run.m
    if name in ("wait", "time_in_system"):
        done = [e for e in run.entities if a <= e["arrival"] <= b and not math.isnan(e["departure"])]
        if not done:
            return math.nan
        return float(np.mean([e["wait"] if name == "wait" else e["departure"] - e["arrival"] for e in done]))
    if name == "throughput":
        return sum(1 for e in run.entities if a <= e["departure"] <= b) / (b - a) if b > a else math.nan
    if name == "in_system":
        return _tavg(run.inside, 1, a, b)
    for r in m.resources:
        if name == f"{r}_queue":
            return _tavg(run.change[r], 1, a, b)
        if name == f"{r}_busy":
            return _tavg(run.change[r], 2, a, b)
        if name == f"{r}_utilisation":
            return _tavg(run.change[r], 2, a, b) / m.resources[r]["capacity"]
    raise ValueError(f"unknown outcome {name!r}")


def resource_stats(run, a, b):
    out = {}
    for r, v in run.m.resources.items():
        w = run.waits[r]
        out[r] = {"capacity": v["capacity"], "utilisation": _tavg(run.change[r], 2, a, b) / v["capacity"],
                  "queue": _tavg(run.change[r], 1, a, b), "wait": float(np.mean(w)) if w else math.nan, "served": run.served[r]}
    return out


class Experiment:
    def __init__(self, params, inputs):
        self.inputs, self.params = inputs, params
        self.stop = float(params.get("stop", 480))
        self.warmup = float(params.get("warmup", 0) or 0)
        self.seed = int(params.get("seed", 1))
        self.reps = int(params.get("replications", 5))
        if not 1 <= self.reps <= 50:
            raise ValueError("replications must be between 1 and 50")
        self.step = step_pct(params)
        self.unit = str(params.get("time_unit") or "minute")
        self.units = self.unit if self.unit.endswith("s") else f"{self.unit}s"
        self.entity = str(params.get("entity") or "entities")
        self.max_entities = int(params.get("max_entities", 200000))
        m = build(inputs)
        names = [t[0] for t in targets(m)]
        target = str(params.get("target") or "").strip() or "wait"  # no outcome asked: the mean wait
        alias = {"mean_wait": "wait", "waiting": "wait", "waiting_time": "wait", "time_in_system": "time_in_system"}
        target = alias.get(target.lower(), target)
        if target not in names:
            raise ValueError(f"unknown outcome {target!r}; one of: {', '.join(names)}")
        self.target = target
        self.title = dict((t[0], t[1]) for t in targets(m))[target]
        self.kind = dict((t[0], t[2]) for t in targets(m))[target]

    def runs(self, change=None, a=None, b=None):
        """The target (and the resources) averaged over the replications, with one change applied."""
        a = self.warmup if a is None else a
        b = self.stop if b is None else b
        m = build(self.inputs)
        if change:
            change(m)
        streams = Streams(m)
        vals, res = [], []
        for k in range(self.reps):
            streams.reset(self.seed + k)
            run = Run(m, self.stop, self.seed + k, self.warmup, self.max_entities).run()
            vals.append(measure(run, self.target, a, b))
            res.append(resource_stats(run, a, b))
        v = np.array(vals, dtype=float)
        mean = float(np.nanmean(v)) if np.isfinite(v).any() else math.nan
        stats = {r: {k: float(np.nanmean([x[r][k] for x in res])) if any(np.isfinite(x[r][k]) for x in res) else math.nan
                     for k in res[0][r]} for r in res[0]}
        return mean, stats

    def changes(self, m):
        """The one-at-a-time changes: (label, input, function on a model)."""
        out, step, pct = [], self.step / 100, f"{self.step:g}%"
        for r, v in m.resources.items():
            out.append((f"one more {r} ({v['capacity'] + 1} instead of {v['capacity']})", f"capacity of {r}",
                        lambda mm, r=r: mm.resources[r].__setitem__("capacity", mm.resources[r]["capacity"] + 1)))
        for i, s in enumerate(m.sources):
            for sign, word in ((1, "more"), (-1, "less")):
                f = 1 / (1 + sign * step)  # arrivals 10 % more often: the time between them / 1.1
                out.append((f"arrivals of {s['process']} {pct} {word} often", f"arrival rate of {s['process']}",
                            lambda mm, i=i, f=f: mm.sources[i].__setitem__("_scale", f)))
        for i, (p, label, _) in enumerate(holds(m)):
            for sign, word in ((1, "longer"), (-1, "shorter")):
                out.append((f"service time {label} ({p}) {pct} {word}", f"service time {label}",
                            lambda mm, i=i, f=1 + sign * step: holds(mm)[i][2].__setitem__("_scale", f)))
        return out


def effects(ex):
    """Base value, the resources and one row per change: label, input, value, effect, share."""
    base, stats = ex.runs()
    rows = []
    for label, inp, fn in ex.changes(build(ex.inputs)):
        v, _ = ex.runs(fn)
        rows.append({"change": label, "input": inp, "value": v, "effect": v - base,
                     "effect_pct": (v - base) / abs(base) * 100 if base else math.nan})
    tot = sum(abs(r["effect"]) for r in rows if np.isfinite(r["effect"]))
    for r in rows:
        r["share_pct"] = abs(r["effect"]) / tot * 100 if tot and np.isfinite(r["effect"]) else math.nan
    rows.sort(key=lambda r: -(abs(r["effect"]) if np.isfinite(r["effect"]) else -1))
    return base, stats, rows


def _unit(ex):
    return {"time": f" {ex.units}", "rate": f" per {ex.unit}",
            "count": "", "share": ""}[ex.kind]


def _val(ex, v):
    return f"{v * 100:.0f}%" if ex.kind == "share" and v == v else f"{_fmt(v)}{_unit(ex)}"


def resource_lines(ex, stats):
    order = sorted(stats, key=lambda r: -stats[r]["utilisation"])
    lines = [f"- {r}: {stats[r]['utilisation'] * 100:.0f}% busy (capacity {stats[r]['capacity']:.0f}), mean queue {_fmt(stats[r]['queue'])}, "
             f"mean wait {_fmt(stats[r]['wait'])} {ex.units}" for r in order]
    return order, lines


def chain(ex):
    base, stats, rows = effects(ex)
    order, rl = resource_lines(ex, stats)
    seeds = f"seed {ex.seed}" if ex.reps == 1 else f"seeds {ex.seed}–{ex.seed + ex.reps - 1}"
    lines = [f"Why: {ex.title} [{ex.target}] is {_val(ex, base)} (mean of {ex.reps} run(s), {seeds}, {ex.warmup:g}–{ex.stop:g} {ex.units})."]
    # the conclusions first: a long list of effects may be shortened for the language model
    top = next((r for r in rows if np.isfinite(r["effect"]) and r["effect"] != 0), None)
    cap = next((r for r in rows if r["input"].startswith("capacity of ") and np.isfinite(r["effect"]) and r["effect"] != 0), None)
    if top and order:
        b = order[0]
        lines.append(f"In short: the strongest lever is {top['change']} ({_pct(top['effect_pct'])}); "
                     f"the busiest resource is {b} ({stats[b]['utilisation'] * 100:.0f}% busy).")
    if cap:  # the bottleneck for this outcome: the resource whose extra unit changes it most
        lines.append(f"Bottleneck for {ex.title}: {cap['input'][len('capacity of '):]} (one more unit: {_pct(cap['effect_pct'])}).")
    lines += ["Resources, busiest first:"] + rl
    if order:
        b = order[0]
        lines.append(f"Busiest resource: {b}, {stats[b]['utilisation'] * 100:.0f}% busy; a queue grows fast when a resource is near 100% busy.")
    lines.append(f"Effect of one change at a time on {ex.title} (same random numbers in every run):")
    for r in rows:
        lines.append(f"- {r['change']}: {_val(ex, r['value'])} instead of {_val(ex, base)} ({_pct(r['effect_pct'])}), {_fmt(r['share_pct'])}% of all effects")
    return base, stats, rows, lines


def compare(ex, a, b):
    """The target and every resource in two periods: start..a against a..b."""
    t0 = ex.warmup
    if a is None or b is None or not t0 < a < b:
        mid = (ex.warmup + ex.stop) / 2
        a, b = mid, ex.stop
    v1, s1 = ex.runs(a=t0, b=a)
    v2, s2 = ex.runs(a=a, b=b)
    lines = [f"{ex.title} [{ex.target}]: {_val(ex, v1)} in {t0:g}–{a:g} {ex.units}, {_val(ex, v2)} in {a:g}–{b:g} {ex.units} "
             f"({_pct((v2 - v1) / abs(v1) * 100 if v1 else math.nan)}; mean of {ex.reps} run(s))."]
    ch = sorted(s1, key=lambda r: -abs(s2[r]["utilisation"] - s1[r]["utilisation"]))
    for r in ch:
        lines.append(f"- {r}: {s1[r]['utilisation'] * 100:.0f}% → {s2[r]['utilisation'] * 100:.0f}% busy, "
                     f"mean queue {_fmt(s1[r]['queue'])} → {_fmt(s2[r]['queue'])}")
    if ch:
        lines.append(f"The resource that changed most: {ch[0]}.")
    return lines


def explained(params, inputs):
    """The experiment, and a line when the outcome asked cannot be measured: a wait or a time in the
    system is known when an entity leaves, and in a closed model (machines that break down again and
    again) none does. Then the queue of the busiest resource is explained."""
    ex = Experiment(params, inputs)
    if ex.target not in ("wait", "time_in_system"):
        return ex, None
    base, stats = ex.runs()
    if not math.isnan(base) or not stats:
        return ex, None
    busiest = max(stats, key=lambda r: stats[r]["utilisation"])
    other = Experiment(dict(params, target=f"{busiest}_queue"), inputs)
    return other, (f"{ex.title} [{ex.target}] cannot be measured: none of the {ex.entity} left the system in "
                   f"{ex.warmup:g}–{ex.stop:g} {ex.units}. Explained instead: {other.title}, the queue of the busiest resource.")


def simulate(params, ctx, inputs=None):
    inputs = inputs or {}
    tool = params.get("tool") or "chain"
    if tool in ("loops", "loop_score", "dominance"):
        ctx.note(tool=tool, lines=1)
        return {"text": _lines([no_loops(step_pct(params))])}
    ex, note = explained(params, inputs)
    if tool == "compare":
        lines = compare(ex, _num(params, "from"), _num(params, "to")) + ([note] if note else [])
        ctx.note(tool=tool, lines=len(lines))
        return {"text": _lines(lines)}
    if tool not in ("chain", "causes"):
        raise ValueError(f"unknown tool {tool!r}")
    base, stats, rows, lines = chain(ex)
    if note:
        lines.insert(1, note)  # after the "Why:" line, which names what is explained
    if tool == "causes":
        ctx.note(tool=tool, lines=len(lines))
        return {"text": _lines(lines)}
    ctx.note(target=ex.target, value=base if math.isfinite(base) else None, changes=len(rows), replications=ex.reps)
    eff = Batch(Schema([Field("change", STRING), Field("input", STRING), Field("base", NUMBER), Field("value", NUMBER),
                        Field("effect", NUMBER), Field("effect_pct", NUMBER), Field("share_pct", NUMBER)]),
                {"change": np.array([r["change"] for r in rows], dtype=object), "input": np.array([r["input"] for r in rows], dtype=object),
                 "base": np.full(len(rows), base), **{k: np.array([r[k] for r in rows], dtype=float) for k in ("value", "effect", "effect_pct", "share_pct")}})
    names = sorted(stats, key=lambda r: -stats[r]["utilisation"])
    res = Batch(Schema([Field("resource", STRING)] + [Field(k, NUMBER) for k in ("capacity", "utilisation", "mean_queue", "mean_wait", "served")]),
                {"resource": np.array(names, dtype=object), "capacity": np.array([stats[r]["capacity"] for r in names], dtype=float),
                 "utilisation": np.array([stats[r]["utilisation"] for r in names], dtype=float),
                 "mean_queue": np.array([stats[r]["queue"] for r in names], dtype=float),
                 "mean_wait": np.array([stats[r]["wait"] for r in names], dtype=float),
                 "served": np.array([stats[r]["served"] for r in names], dtype=float)})
    return {"text": _lines(lines), "effects": eff, "resources": res}
