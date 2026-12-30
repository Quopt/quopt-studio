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
"""sim.optimise — find the policy (values of decision constants) that gives
the best outcome of a model under constraints, by running the model.

Kind combine; input `model` as for Monte Carlo. The objective and each
constraint read one number from a run: a column of the model's result at the
last time, at a given time, or its mean, sum, maximum or minimum over time.
Constraints enter as a penalty: every unit of violation costs `penalty` times
the objective's scale, so the search is pushed back into the feasible region;
the result says whether the best point is feasible.

Methods: nelder_mead (local, bounded simplex: fast for a few smooth
decisions), differential_evolution (global, with integer decisions) or grid
(every combination of `levels` values: transparent for one or two
decisions). For a stochastic model every candidate runs `replications`
times with the same seeds (common random numbers), and the mean counts.

Scenarios: with scenarios (each a list of constant changes), the step finds
the best policy in each scenario and then runs every policy in every
scenario. The regret of a policy in a scenario is how much worse it does
than that scenario's best; the policy with the smallest largest regret is
the robust choice (Savage 1951; Lempert, Popper & Bankes 2003).
"""
import itertools
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from sim_common import base_value, change, model_step, pick, run
from sim_sensitivity import measure as measure1
from stats_common import result

METHODS = ("nelder_mead", "differential_evolution", "grid")
OPS = ("<=", ">=")


def measure(T, output, at, time_value):
    if at == "sum":
        if output not in T.schema.names or T.schema[output].type != NUMBER:
            measure1(T, output, "last", None)  # raises with the list of columns
        return float(np.nansum(np.asarray(T[output], dtype=float)))
    return measure1(T, output, at, time_value)


def decisions_of(params, model):
    out = []
    for k, d in enumerate(params.get("decisions") or [], 1):
        name = str(d.get("name") or "").strip()
        if not name:
            raise ValueError(f"decisions, row {k}: name the constant to decide")
        lo, hi = d.get("min"), d.get("max")
        if lo is None or hi is None or not float(lo) < float(hi):
            raise ValueError(f"decisions, row {k} ({name}): give a min below the max")
        start = base_value(model, name)
        out.append((name, float(lo), float(hi), bool(d.get("integer", False)), start))
    if not out:
        raise ValueError("decisions: add at least one constant to decide, with its range (min and max)")
    if len({n.lower() for n, *_ in out}) < len(out):
        raise ValueError("decisions: each constant once")
    return out


def combine(params, ctx, inputs=None):
    model0 = model_step(ctx, "Optimise policy", params.get("table"))
    ds = decisions_of(params, model0)
    names = [d[0] for d in ds]
    lo = np.array([d[1] for d in ds])
    hi = np.array([d[2] for d in ds])
    integer = np.array([d[3] for d in ds])
    output = params.get("objective")
    if not output:
        raise ValueError("objective: choose the number column of the model's result to optimise")
    at, tval = params.get("at", "last"), params.get("time")
    if at not in ("last", "time", "mean", "sum", "max", "min"):
        raise ValueError("at must be last, time, mean, sum, max or min")
    sense = params.get("direction", "minimise")
    if sense not in ("minimise", "maximise"):
        raise ValueError("direction must be minimise or maximise")
    sign = 1.0 if sense == "minimise" else -1.0
    cons = []
    for k, c in enumerate(params.get("constraints") or [], 1):
        col = str(c.get("output") or "").strip()
        if not col:
            raise ValueError(f"constraints, row {k}: choose the output it limits")
        op = c.get("op", "<=")
        if op not in OPS:
            raise ValueError(f"constraints, row {k}: op must be <= or >=")
        if c.get("value") is None:
            raise ValueError(f"constraints, row {k}: give the limit (value)")
        cons.append((col, c.get("at", "max" if op == "<=" else "min"), c.get("time"), op, float(c["value"])))
    method = params.get("method", "nelder_mead")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    if method == "nelder_mead" and integer.any():
        raise ValueError("integer decisions need method differential_evolution or grid")
    budget = int(params.get("budget", 200))
    if not 5 <= budget <= 20000:
        raise ValueError("budget (most candidate policies) must be between 5 and 20,000")
    reps = int(params.get("replications", 1))
    if not 1 <= reps <= 100:
        raise ValueError("replications must be between 1 and 100")
    seed = int(params.get("seed", 1))
    random_model = "seed" in model0["params"]
    if reps > 1 and not random_model:
        reps = 1  # a deterministic model gives the same run every time
    penalty = float(params.get("penalty", 1000))
    scen = [("base", [])]
    for k, s in enumerate(params.get("scenarios") or [], 1):
        nm = str(s.get("name") or f"scenario {k}")
        ch = [(str(c["name"]), float(c["value"])) for c in (s.get("changes") or [])]
        if not ch:
            raise ValueError(f"scenarios, row {k} ({nm}): give at least one change (name and value)")
        scen.append((nm, ch))
    if len(scen) > 1 and not params.get("include_base", True):
        scen = scen[1:]
    tname = [None]
    log = []

    def evaluate(model, x, sname):
        x = np.where(integer, np.round(x), x)
        objs, viol = [], np.zeros(len(cons))
        vals = np.zeros(len(cons))
        for r in range(reps):
            outs = run(ctx, model, list(zip(names, map(float, x))), seed + r if random_model else None)
            tname[0], T = pick(outs, model, params.get("table"))
            objs.append(measure(T, output, at, tval))
            for i, (col, cat, ct, op, v) in enumerate(cons):
                m = measure(T, col, cat, ct)
                vals[i] += m / reps
        for i, (col, cat, ct, op, v) in enumerate(cons):
            viol[i] = max(0.0, vals[i] - v) if op == "<=" else max(0.0, v - vals[i])
        o = float(np.mean(objs))
        log.append([sname, *map(float, x), o, float(viol.sum()), "yes" if viol.sum() <= 1e-9 else "no"])
        if hasattr(ctx, "report") and len(log) % 10 == 0:
            ctx.report(runs_done=len(log) * reps)
        return o, viol, vals

    def search(model, sname):
        o0, _, _ = evaluate(model, np.array([min(max(d[4] if d[4] is not None else (d[1] + d[2]) / 2, d[1]), d[2]) for d in ds]), sname)
        scl = max(abs(o0), 1.0)
        best = {"f": math.inf}
        count = [0]

        def f(x):
            x = np.clip(np.asarray(x, dtype=float), lo, hi)
            if count[0] >= budget:
                return best["f"] + 1.0
            count[0] += 1
            o, viol, vals = evaluate(model, x, sname)
            val = sign * o / scl + penalty * float(viol.sum()) / scl
            if val < best["f"]:
                best.update(f=val, x=np.where(integer, np.round(x), x), o=o, viol=viol, vals=vals)
            return val

        from scipy import optimize

        if method == "grid":
            k = len(ds)
            lv = int(params.get("levels", 0)) or max(2, int(budget ** (1 / k)))
            axes = [np.unique(np.round(np.linspace(a, b, lv))) if it else np.linspace(a, b, lv) for a, b, it in zip(lo, hi, integer)]
            if math.prod(len(a) for a in axes) > budget:
                raise ValueError(f"grid: {math.prod(len(a) for a in axes):,} points is more than the budget; lower levels or raise the budget")
            for pt in itertools.product(*axes):
                f(np.array(pt))
            message = f"{count[0]} grid points"
        elif method == "nelder_mead":
            x0 = np.array([min(max(d[4] if d[4] is not None else (d[1] + d[2]) / 2, d[1]), d[2]) for d in ds])
            res = optimize.minimize(f, x0, method="Nelder-Mead", bounds=list(zip(lo, hi)), options={"maxfev": budget, "xatol": 1e-7 * float(np.max(hi - lo)), "fatol": 1e-12})
            message = str(res.message)
        else:
            pop = 10
            iters = max(1, budget // (pop * len(ds)) - 1)
            res = optimize.differential_evolution(f, list(zip(lo, hi)), maxiter=iters, popsize=pop, seed=seed, polish=False, tol=1e-10, integrality=integer if integer.any() else None)
            message = str(res.message)
        best["message"], best["evaluations"] = message, count[0]
        return best

    bests, models = [], {}
    for sname, ch in scen:
        m = {**model0, "params": dict(model0["params"]), "inputs": dict(model0["inputs"])}
        for n, v in ch:
            m = change(m, n, v)
        models[sname] = m
        bests.append((sname, search(m, sname)))
    best_rows = [[s, *map(float, b["x"]), b["o"], "yes" if float(b["viol"].sum()) <= 1e-9 else "no", *map(float, b["vals"]), b["evaluations"], b["message"][:200]] for s, b in bests]
    out = {
        "best": result([("scenario", STRING)] + [(n, NUMBER) for n in names] + [(output, NUMBER), ("feasible", STRING)] + [(f"{c[0]}_{c[1]}", NUMBER) for c in cons] + [("evaluations", NUMBER), ("message", STRING)], best_rows),
        "runs": result([("scenario", STRING)] + [(n, NUMBER) for n in names] + [(output, NUMBER), ("violation", NUMBER), ("feasible", STRING)], log),
    }
    summ = [["scenarios", len(scen)], ["evaluations", len(log)], ["model_runs", len(log) * reps], ["replications", reps]]
    if len(scen) > 1:  # every scenario's best policy in every scenario
        grid = []
        for ps, pb in bests:
            for sname, _ in scen:
                o, viol, _ = evaluate(models[sname], pb["x"], f"check: {ps} in {sname}")
                grid.append((ps, sname, o, float(viol.sum()) <= 1e-9))
        own = {s: b["o"] for s, b in bests}
        rob = []
        for ps, sname, o, feas in grid:
            regret = sign * (o - own[sname])
            rob.append([ps, sname, o, "yes" if feas else "no", max(regret, 0.0)])
        worst = {}
        for ps, sname, o, feas, rg in rob:
            worst[ps] = max(worst.get(ps, 0.0), rg if feas == "yes" else math.inf)
        robust = min(worst, key=lambda p: worst[p])
        out["robustness"] = result([("policy_of", STRING), ("scenario", STRING), (output, NUMBER), ("feasible", STRING), ("regret", NUMBER)], rob)
        summ += [["robust_policy_max_regret", worst[robust] if math.isfinite(worst[robust]) else None]]
        out["robust"] = result([("policy_of", STRING), ("max_regret", NUMBER), ("robust", STRING)], [[p, w if math.isfinite(w) else None, "yes" if p == robust else "no"] for p, w in worst.items()])
    if hasattr(ctx, "note"):
        ctx.note(method=method, evaluations=len(log), model=model0["step"], table=tname[0])
    out["summary"] = result([("statistic", STRING), ("value", NUMBER)], summ)
    return out
