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
"""sim.sd_explain: why does a variable of a system dynamics model change? (ADR-0026, ADR-0033)

The same why-analysis as sim.world3_explain, for every model of the System
dynamics step (ADR-0024): it runs the step's equations again, and
qstudio.explain finds the turning point of the asked variable, the flows that
change it, the inputs that caused that change a few levels back (link scores,
as in Loops That Matter) and the feedback loops on the way. The assistant
turns the lines into words and, from size M, asks the tools (causes, loops,
loop_score, compare, dominance) itself. Nothing is guessed: every number is
computed from the model's own equations.
"""
import numpy as np
from sim_system_dynamics import Explained, Model, Run, dominance_tables

from qstudio.dominance import Dominance
from qstudio.explain import Explainer, chain_text
from qstudio.table import NUMBER, STRING, Batch, Field, Schema


def _lines(lines):
    return Batch(Schema([Field("line", STRING)]), {"line": np.array([str(x) for x in lines], dtype=object)})


def _num(params, key):
    v = params.get(key)
    return None if v is None or v == "" else float(v)


def first_turn(t, s):
    """The time of the first peak or trough of a series, or None."""
    sign = np.sign(np.diff(np.asarray(s, dtype=float)))
    for i in range(1, len(sign)):
        if sign[i - 1] * sign[i] < 0:
            return float(t[i])
    return None


def prepare(params, inputs):
    """The run with its explainer, the target's display name and the run's span."""
    m = Model(inputs.get("equations"), inputs.get("constants"), inputs.get("tables"))
    run = Run(m, float(params.get("start", 0)), float(params.get("stop", 100)), float(params.get("dt", 0.25)))
    names, out = run.run()
    ex = Explained(m, run, names, out)
    t = ex.time
    span = float(t[-1] - t[0]) if len(t) > 1 else 1.0
    window = _num(params, "window") or span / 20
    explainer = Explainer(ex, window=window, depth=int(params.get("depth", 12)))
    target = str(params.get("target") or "").strip()
    if not target:  # no variable asked: the first stock
        target = next((r["name"] for r in m.rows.values() if r["kind"] == "stock"), None) or ex.names()[0]
    key = target.lower()
    if key not in m.rows or m.rows[key]["kind"] == "constant" or key not in ex.col:
        raise ValueError(f"unknown variable {target!r}; use a name from the equations (not a constant)")
    return explainer, m.rows[key]["name"], span


def run_tool(params, inputs):
    """One question of the assistant: causes, loops, loop_score, compare or dominance."""
    tool = params["tool"]
    ex, var, span = prepare(params, inputs)
    t = ex.m.time
    y0 = _num(params, "from")
    y1 = _num(params, "to")
    y0 = float(t[0]) if y0 is None else y0
    y1 = float(t[-1]) if y1 is None else y1
    names = params.get("loop_names") or {}
    if tool == "causes":
        return ex.causes(var, y0, y1)
    if tool == "loops":
        return ex.loops(var, y0, y1, names)[0]
    if tool == "loop_score":
        return ex.loop_score(str(params.get("loop") or ""), y0, y1, _num(params, "every") or span / 10, names, through=var)
    if tool == "compare":
        return chain_text(*ex.explain(var, between=(y0, y1)))
    if tool == "dominance":
        d = Dominance(ex, search_every=span / 40)
        return d.text(d.analyse(y0, y1, names, through=var), ex.m.title(var))
    raise ValueError(f"unknown tool {tool!r}")


def simulate(params, ctx, inputs=None):
    inputs = inputs or {}
    if params.get("tool") and params["tool"] != "chain":
        lines = run_tool(params, inputs)
        ctx.note(tool=params["tool"], lines=len(lines))
        return {"text": _lines(lines)}
    ex, var, span = prepare(params, inputs)
    year = _num(params, "year")
    if year is None:  # no time asked: the first peak or low point (an oscillation has many of the same strength)
        year = first_turn(ex.m.time, ex.m.series(var))
    summary, rows, loops = ex.explain(var, year)
    lines = chain_text(summary, rows, loops)
    dom = None
    if params.get("loop_dominance", True):
        d = Dominance(ex, search_every=span / 40)
        dom = d.analyse(names=params.get("loop_names") or {}, through=var)
        lines = lines + [""] + d.text(dom, ex.m.title(var))
    ctx.note(turn=summary["turn"], time=summary["year"], causes=len(rows) - 1, loops=len(loops))
    num = ["depth", "before", "after", "change_pct", "share_pct", "polarity"]
    txt = ["name", "title", "effect_on", "role", "kind"]
    cols = {c: np.array([np.nan if r[c] is None else float(r[c]) for r in rows]) for c in num}
    cols.update({c: np.array([r[c] for r in rows], dtype=object) for c in txt})
    order = ["depth", "name", "title", "effect_on", "role", "kind", "before", "after", "change_pct", "share_pct", "polarity"]
    chain = Batch(Schema([Field(c, NUMBER if c in num else STRING) for c in order]), cols)
    lp = Batch(Schema([Field("loop", STRING), Field("polarity", STRING)]),
               {"loop": np.array([x["loop"] for x in loops], dtype=object),
                "polarity": np.array([x["polarity"] for x in loops], dtype=object)})
    out = {"text": _lines(lines), "chain": chain, "loops": lp}
    if dom is not None:
        out["dominance"], out["dominance_periods"] = dominance_tables(dom)
    return out
