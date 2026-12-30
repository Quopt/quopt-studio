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
"""sim.calibrate — fit model constants so the simulated series match observed
data (Sterman 2000, ch. 21; Oliva 2003).

Kind combine. Inputs: `model` (any output of a simulation step, which this
step runs again) and `observed` (a table with a time column and observed
series). Each pair links an observed column to a column of the model's
result; the simulated series is read at the observed times by linear
interpolation.

Objective: the sum over pairs of the squared errors, each pair scaled by
  - sse: nothing (series in the same units),
  - weighted: 1 / the variance of the observed series (series in different
    units count alike), times the pair's weight,
  - relative: errors as a share of the observed value.
Methods: least_squares (SciPy's trust-region reflective, within the bounds;
also gives approximate standard errors and correlations from the Jacobian),
nelder_mead (bounded simplex) or differential_evolution (global, slower).
Observations from `holdout_from` on are not fitted: they test the fit.

Fit statistics per pair: RMSE, MAPE, R² and Theil's inequality statistics,
which split the mean squared error into bias (U^M), unequal variation (U^S)
and unequal covariation (U^C) (Sterman 1984).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from sim_common import base_value, model_step, pick, run
from stats_common import result, table

METHODS = ("least_squares", "nelder_mead", "differential_evolution")
OBJECTIVES = ("sse", "weighted", "relative")


def constants_of(params, model):
    out = []
    for k, f in enumerate(params.get("constants") or [], 1):
        name = str(f.get("name") or "").strip()
        if not name:
            raise ValueError(f"constants, row {k}: name the constant to fit")
        lo, hi = f.get("min"), f.get("max")
        if lo is None or hi is None or not float(lo) < float(hi):
            raise ValueError(f"constants, row {k} ({name}): give a min below the max")
        start = f.get("start")
        if start is None:
            start = base_value(model, name)
        if start is None:
            start = (float(lo) + float(hi)) / 2
        start = min(max(float(start), float(lo)), float(hi))
        out.append((name, float(lo), float(hi), start))
    if not out:
        raise ValueError("constants: add at least one constant to fit, with its range (min and max)")
    if len({n.lower() for n, *_ in out}) < len(out):
        raise ValueError("constants: each constant once")
    return out


def theil(sim, obs):
    """MSE and Theil's U^M, U^S, U^C (they add up to 1)."""
    mse = float(np.mean((sim - obs) ** 2))
    if not mse > 0:
        return mse, 0.0, 0.0, 0.0
    ss, so = float(np.std(sim)), float(np.std(obs))
    r = float(np.corrcoef(sim, obs)[0, 1]) if ss > 0 and so > 0 else 0.0
    um = (float(np.mean(sim)) - float(np.mean(obs))) ** 2 / mse
    us = (ss - so) ** 2 / mse
    uc = 2 * (1 - r) * ss * so / mse
    return mse, um, us, uc


def combine(params, ctx, inputs=None):
    model = model_step(ctx, "Calibrate model")
    cs = constants_of(params, model)
    names = [c[0] for c in cs]
    lo = np.array([c[1] for c in cs])
    hi = np.array([c[2] for c in cs])
    x0 = np.array([c[3] for c in cs])
    O = table(inputs, "Calibrate model", "observed")
    tcol = params.get("time") or "time"
    if tcol not in O.schema.names:
        raise ValueError(f"time: the observed data has no column '{tcol}'. Columns: {', '.join(O.schema.names)}")
    pairs = []
    for k, p in enumerate(params.get("pairs") or [], 1):
        o, s = str(p.get("observed") or "").strip(), str(p.get("simulated") or p.get("observed") or "").strip()
        if o not in O.schema.names:
            raise ValueError(f"pairs, row {k}: '{o}' is no column of the observed data. Columns: {', '.join(O.schema.names)}")
        pairs.append((o, s, float(p.get("weight", 1) or 1)))
    if not pairs:
        raise ValueError("pairs: link at least one observed column to a column of the model's result")
    method = params.get("method", "least_squares")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    objective = params.get("objective", "sse")
    if objective not in OBJECTIVES:
        raise ValueError(f"objective must be one of {', '.join(OBJECTIVES)}")
    budget = int(params.get("budget", 300))
    if not 10 <= budget <= 20000:
        raise ValueError("budget (most model runs) must be between 10 and 20,000")
    holdout = params.get("holdout_from")
    seed = int(params.get("seed", 1))
    random_model = "seed" in model["params"]

    t_obs = np.asarray(O[tcol], dtype=float)
    series = []  # per pair: (observed name, simulated name, weight, times, values, fit mask)
    for o, s, w in pairs:
        y = np.asarray(O[o], dtype=float)
        ok = ~np.isnan(y) & ~np.isnan(t_obs)
        fit = ok & (t_obs < float(holdout) if holdout is not None else ok)
        if fit.sum() < 1:
            raise ValueError(f"pair {o}: no observed values to fit (before holdout_from)")
        series.append((o, s, w, t_obs[ok], y[ok], fit[ok]))
    n_fit = sum(int(f.sum()) for *_, f in series)
    if n_fit <= len(cs) and method == "least_squares":
        raise ValueError(f"{n_fit} observed values to fit {len(cs)} constants: give more observations or fit fewer constants")
    scale = []
    for o, s, w, t, y, f in series:
        if objective == "weighted":
            v = float(np.var(y[f])) if f.sum() > 1 else 0.0
            scale.append(w / math.sqrt(v) if v > 0 else w)
        else:
            scale.append(math.sqrt(w))

    history = []
    tname = [None]

    def simulate(x):
        outs = run(ctx, model, list(zip(names, map(float, x))), seed if random_model else None)
        tname[0], T = pick(outs, model, params.get("table"))
        if "time" not in T.schema.names:
            raise ValueError("the model's result has no time column to match the observed times")
        ts = np.asarray(T["time"], dtype=float)
        sims = []
        for o, s, w, t, y, f in series:
            if s not in T.schema.names:
                nums = [n for n in T.schema.names if T.schema[n].type == NUMBER and n != "time"]
                raise ValueError(f"pairs: '{s}' is no column of the model's result. Columns: {', '.join(nums[:30])}")
            sims.append(np.interp(t, ts, np.asarray(T[s], dtype=float), left=np.nan, right=np.nan))
        return sims

    def residuals(x):
        sims = simulate(x)
        parts = []
        for (o, s, w, t, y, f), sim, sc in zip(series, sims, scale):
            e = sim[f] - y[f]
            if objective == "relative":
                e = e / np.where(np.abs(y[f]) > 0, np.abs(y[f]), 1.0)
            parts.append(e * sc)
        r = np.concatenate(parts)
        r = np.where(np.isnan(r), 1e6, r)  # observed times outside the simulated period
        history.append([*map(float, x), float(r @ r)])
        if hasattr(ctx, "report") and len(history) % 10 == 0:
            ctx.report(runs_done=len(history), runs_total=budget)
        return r

    def sse(x):
        if len(history) >= budget:
            return history[-1][-1]
        r = residuals(np.clip(x, lo, hi))
        return float(r @ r)

    from scipy import optimize

    se = np.full(len(cs), np.nan)
    corr = None
    if method == "least_squares":
        span = hi - lo
        res = optimize.least_squares(lambda u: residuals(lo + u * span), (x0 - lo) / span, bounds=(0, 1), method="trf", max_nfev=budget, x_scale="jac")
        xb = lo + res.x * span
        J = res.jac / span  # d residual / d constant
        dof = max(len(res.fun) - len(cs), 1)
        s2 = float(res.fun @ res.fun) / dof
        try:
            cov = np.linalg.pinv(J.T @ J) * s2
            se = np.sqrt(np.clip(np.diag(cov), 0, None))
            d = np.where(se > 0, se, np.nan)
            corr = cov / np.outer(d, d)
        except np.linalg.LinAlgError:
            pass
        message, converged = res.message, bool(res.success)
    elif method == "nelder_mead":
        res = optimize.minimize(sse, x0, method="Nelder-Mead", bounds=list(zip(lo, hi)), options={"maxfev": budget, "xatol": 1e-6 * float(np.max(hi - lo)), "fatol": 1e-10})
        xb, message, converged = np.clip(res.x, lo, hi), str(res.message), bool(res.success)
    else:
        k = len(cs)
        pop = 10
        iters = max(1, budget // (pop * k) - 1)
        res = optimize.differential_evolution(sse, list(zip(lo, hi)), maxiter=iters, popsize=pop, seed=seed, polish=False, tol=1e-8, x0=x0, init="sobol" if (pop * k) & (pop * k - 1) == 0 else "latinhypercube")
        xb, message, converged = res.x, str(res.message), bool(res.success)

    sims = simulate(xb)
    fit_rows, stat_rows = [], []
    for (o, s, w, t, y, f), sim in zip(series, sims):
        for ti, yi, si, fi in zip(t, y, sim, f):
            fit_rows.append([float(ti), o, float(yi), None if np.isnan(si) else float(si), None if np.isnan(si) else float(si - yi), "fit" if fi else "holdout"])
        for part, m in (("fit", f), ("holdout", ~f)):
            if m.sum() == 0:
                continue
            a, b = y[m], sim[m]
            good = ~np.isnan(b)
            a, b = a[good], b[good]
            if not len(a):
                continue
            mse, um, us, uc = theil(b, a)
            nz = np.abs(a) > 0
            mape = float(np.mean(np.abs((b[nz] - a[nz]) / a[nz]))) * 100 if nz.any() else math.nan
            ss_tot = float(np.sum((a - a.mean()) ** 2))
            r2 = 1 - float(np.sum((a - b) ** 2)) / ss_tot if ss_tot > 0 else math.nan
            stat_rows.append([o, s, part, len(a), math.sqrt(mse), mape, r2, um, us, uc])
    at_bound = [bool(np.isclose(v, l, rtol=0, atol=1e-6 * (h - l)) or np.isclose(v, h, rtol=0, atol=1e-6 * (h - l))) for v, l, h in zip(xb, lo, hi)]
    const_rows = [[n, float(s0), float(v), float(l), float(h), None if np.isnan(e) else float(e),
                   None if np.isnan(e) or v == 0 else float(e / abs(v)) * 100, "yes" if b else "no"]
                  for n, s0, v, l, h, e, b in zip(names, x0, xb, lo, hi, se, at_bound)]
    corr_rows = []
    if corr is not None:
        for i in range(len(cs)):
            for j in range(i + 1, len(cs)):
                c = corr[i, j]
                corr_rows.append([names[i], names[j], None if np.isnan(c) else float(c), "yes" if not np.isnan(c) and abs(c) > 0.9 else "no"])
    obj = float(np.sum(np.square(residuals(xb)))) if history else math.nan
    if hasattr(ctx, "note"):
        ctx.note(method=method, runs=len(history), model=model["step"], table=tname[0], converged=converged)
    return {
        "constants": result([("constant", STRING), ("start", NUMBER), ("estimate", NUMBER), ("min", NUMBER), ("max", NUMBER), ("se", NUMBER), ("se_percent", NUMBER), ("at_bound", STRING)], const_rows),
        "fit": result([("time", NUMBER), ("series", STRING), ("observed", NUMBER), ("simulated", NUMBER), ("error", NUMBER), ("part", STRING)], fit_rows),
        "statistics": result([("series", STRING), ("simulated", STRING), ("part", STRING), ("n", NUMBER), ("rmse", NUMBER), ("mape", NUMBER), ("r2", NUMBER), ("theil_um", NUMBER), ("theil_us", NUMBER), ("theil_uc", NUMBER)], stat_rows),
        "correlation": result([("constant_1", STRING), ("constant_2", STRING), ("correlation", NUMBER), ("hard_to_separate", STRING)], corr_rows),
        "runs": result([("run", NUMBER)] + [(n, NUMBER) for n in names] + [("objective", NUMBER)], [[i + 1, *h] for i, h in enumerate(history)]),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["runs", len(history)], ["objective", obj], ["observations_fitted", n_fit], ["constants", len(cs)], ["converged", int(converged)], ["at_bound", sum(at_bound)]]),
    }
