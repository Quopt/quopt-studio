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
"""sim.world3_explain: why does a World3 variable turn? (ROADMAP 7k)

Runs World3 from the same sector parts as sim.world3_solve, records which
variables every equation reads, and explains the turn of one variable with
qstudio.explain: its flows (for population: births against deaths), then the
inputs that changed it most, a few levels back, with link scores and the
feedback loops met on the way. The assistant turns the result into words.
"""
import math

import numpy as np
from world3_model import DELAYS_OF, FIRST_STEP, VARIABLES, Run
from world3_solve import join_parts

from qstudio.dominance import Dominance
from qstudio.explain import Explainer, Model, chain_text
from qstudio.table import NUMBER, STRING, Batch, Field, Schema


class TracingRun(Run):
    """A World3 run that records the variables each equation reads, and can
    evaluate one equation again with some inputs set to other values."""

    def __init__(self, *a, **kw):
        self.edges = {}
        self._stack = []
        self._override = None
        super().__init__(*a, **kw)

    def g(self, name, k):
        if self._override is not None and name in self._override:
            return self._override[name]
        if self._stack:
            self.edges.setdefault(self._stack[-1], set()).add(name)
        v = self.values[name][k]
        if not math.isnan(v):
            return v
        if k == 0 and name in FIRST_STEP and name not in self.aux:
            return FIRST_STEP[name]
        if name in self._busy:
            raise RuntimeError(f"equation loop at {name}")
        self._busy.add(name)
        self._stack.append(name)
        try:
            v = self.aux[name](k)
        finally:
            self._stack.pop()
            self._busy.discard(name)
        self.values[name][k] = v
        return v


class World3Model(Model):
    time_unit = "year"

    def __init__(self, run, titles=None):
        self.run = run
        self.time = run.time
        self.titles = titles or {}
        self._flows = {}
        k = run.n - 1
        for level, (_, rate) in run.LEVELS.items():
            run._stack.append(level)
            try:
                base = rate(run.g, k)
                flows = []
                for f in sorted(run.edges.get(level, ())):
                    run._override = {f: run.values[f][k] + 1.0}
                    try:
                        flows.append((f, 1 if rate(run.g, k) - base > 0 else -1))
                    finally:
                        run._override = None
                self._flows[level] = flows
            finally:
                run._stack.pop()

    def names(self):
        return VARIABLES

    def series(self, name):
        return self.run.values[name]

    def kind(self, name):
        if name in self.run.LEVELS:
            return "level"
        if name in DELAYS_OF:
            return "delay"
        if name in self.run.aux:
            return "aux"
        return "constant"

    def parents(self, name):
        return sorted(self.run.edges.get(name, ()))

    def flows(self, name):
        return self._flows.get(name, [])

    def delay_input(self, name):
        return DELAYS_OF[name]

    def evaluate(self, name, k, override):
        self.run._override = override
        try:
            return float(self.run.aux[name](k))
        finally:
            self.run._override = None

    def title(self, name):
        return self.titles.get(name, name)


def explain_run(consts, tables, params, target, year=None, titles=None, window=10.0, depth=12, dominance=None):
    """The chain of causes; with dominance={} (or loop names) also fills it
    with the loop dominance through the target over the whole run (7l)."""
    if target not in VARIABLES:
        raise ValueError(f"unknown World3 variable {target!r}")
    p = {k: float(params[k]) for k in ("year_min", "year_max", "dt", "pyear", "iphst")}
    run = TracingRun(consts, tables, **p).run()
    ex = Explainer(World3Model(run, titles), window=window, depth=depth)
    out = ex.explain(target, year)
    if dominance is not None:
        d = Dominance(ex)
        dominance.update(d.analyse(names=params.get("loop_names") or {}, through=target))
        dominance["lines"] = d.text(dominance, ex.m.title(target))
    return out


def dominance_tables(res):
    """The loop dominance as two small tables: per time step and per period."""
    st, pe = res.get("steps") or [], res.get("periods") or []
    steps = Batch(Schema([Field("time", NUMBER), Field("loop", STRING), Field("polarity", STRING), Field("share_pct", NUMBER),
                          Field("reinforcing_pct", NUMBER), Field("loop_set", STRING)]),
                  {"time": np.array([s["time"] for s in st], dtype=float), "loop": np.array([s["loop"] for s in st], dtype=object),
                   "polarity": np.array([s["polarity"] for s in st], dtype=object), "share_pct": np.array([s["share_pct"] for s in st], dtype=float),
                   "reinforcing_pct": np.array([s["reinforcing_pct"] for s in st], dtype=float), "loop_set": np.array([s["set"] for s in st], dtype=object)})
    periods = Batch(Schema([Field("from", NUMBER), Field("to", NUMBER), Field("loop", STRING), Field("name", STRING), Field("polarity", STRING), Field("share_pct", NUMBER)]),
                    {"from": np.array([x["from"] for x in pe], dtype=float), "to": np.array([x["to"] for x in pe], dtype=float),
                     "loop": np.array([x["loop"] for x in pe], dtype=object), "name": np.array([x["name"] for x in pe], dtype=object),
                     "polarity": np.array([x["polarity"] for x in pe], dtype=object), "share_pct": np.array([x["share_pct"] for x in pe], dtype=float)})
    return steps, periods


def _titles(batch):
    if batch is None:
        return {}
    return {str(n): str(t) for n, t in zip(batch["name"], batch["title"])}


def _lines(lines):
    return Batch(Schema([Field("line", STRING)]), {"line": np.array([str(x) for x in lines], dtype=object)})


def run_tool(params, consts, tables, titles):
    """One question of the assistant (7k, 7l): causes, loops, loop_score, compare or dominance."""
    tool = params["tool"]
    p = {k: float(params[k]) for k in ("year_min", "year_max", "dt", "pyear", "iphst")}
    run = TracingRun(consts, tables, **p).run()
    ex = Explainer(World3Model(run, titles), window=float(params.get("window", 10)), depth=int(params.get("depth", 12)))
    var = params.get("target") or "pop"
    if var not in VARIABLES:
        raise ValueError(f"unknown World3 variable {var!r}; use a name from the variable list")
    y0 = float(params.get("from") if params.get("from") is not None else p["year_min"])
    y1 = float(params.get("to") if params.get("to") is not None else p["year_max"])
    names = params.get("loop_names") or {}
    if tool == "causes":
        return ex.causes(var, y0, y1)
    if tool == "loops":
        return ex.loops(var, y0, y1, names)[0]
    if tool == "loop_score":
        return ex.loop_score(str(params.get("loop") or ""), y0, y1, float(params.get("every", 5)), names, through=var)
    if tool == "compare":
        return chain_text(*ex.explain(var, between=(y0, y1)))
    if tool == "dominance":
        d = Dominance(ex)
        return d.text(d.analyse(y0, y1, names, through=var), ex.m.title(var))
    raise ValueError(f"unknown tool {tool!r}")


def simulate(params, ctx, inputs=None):
    inputs = inputs or {}
    consts, tables = join_parts({k: v for k, v in inputs.items() if k != "labels"})
    titles = _titles(inputs.get("labels"))
    if params.get("tool") and params["tool"] != "chain":
        lines = run_tool(params, consts, tables, titles)
        ctx.note(tool=params["tool"], lines=len(lines))
        return {"text": _lines(lines)}
    target = params.get("target") or "pop"
    year = params.get("year")
    dom = {} if params.get("dominance", True) else None
    summary, rows, loops = explain_run(consts, tables, params, target, None if year is None else float(year), titles,
                                       float(params.get("window", 10)), int(params.get("depth", 12)), dom)
    lines = chain_text(summary, rows, loops)
    if dom is not None:
        lines = lines + [""] + dom["lines"]
    ctx.note(turn=summary["turn"], year=summary["year"], causes=len(rows) - 1, loops=len(loops))
    num = ["depth", "before", "after", "change_pct", "share_pct", "polarity"]
    txt = ["name", "title", "effect_on", "role", "kind"]
    cols = {c: np.array([np.nan if r[c] is None else float(r[c]) for r in rows]) for c in num}
    cols.update({c: np.array([r[c] for r in rows], dtype=object) for c in txt})
    order = ["depth", "name", "title", "effect_on", "role", "kind", "before", "after", "change_pct", "share_pct",
             "polarity"]
    chain = Batch(Schema([Field(c, NUMBER if c in num else STRING) for c in order]), cols)
    text = _lines(lines)
    lp = Batch(Schema([Field("loop", STRING), Field("polarity", STRING)]),
               {"loop": np.array([x["loop"] for x in loops], dtype=object),
                "polarity": np.array([x["polarity"] for x in loops], dtype=object)})
    out = {"text": text, "chain": chain, "loops": lp}
    if dom is not None:
        out["dominance"], out["dominance_periods"] = dominance_tables(dom)
    return out
