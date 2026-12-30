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
"""sim.sensitivity — which constants of a model matter: one-at-a-time
(tornado), Morris screening, or Sobol indices.

Kind combine; input `model` as for Monte Carlo (an output of a simulation
step, which this step runs again). The output measured is one number per
run: a column of the model's result at the last time, at a given time, or
its mean or maximum over time.

- one_at_a_time: each constant at its low and high value, the others at the
  model's value; the swing |y(high) − y(low)| orders a tornado chart.
- morris: r trajectories on a p-level grid with step Δ = p / (2(p − 1));
  per constant the mean of the elementary effects μ, the mean of their
  absolute values μ* (Campolongo, Cariboni & Saltelli 2007) and their
  standard deviation σ (non-linearity or interaction). r(k + 1) runs.
- sobol: Saltelli's scheme with matrices A and B from a scrambled Sobol
  sequence and A_B^(i) (A with column i from B): first-order indices
  S_i = mean(f_B (f_ABi − f_A)) / V (Saltelli et al. 2010) and total indices
  ST_i = mean((f_A − f_ABi)²) / (2V) (Jansen 1999), with bootstrap 95 %
  intervals. N(k + 2) runs.

The page may split the runs over the worker pool: it runs this step with
part = {index, of} on several workers and passes the gathered outcomes back
as given_outcomes, so the indices are computed once from all runs.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from sim_common import base_value, model_step, pick, run
from stats_common import result

METHODS = ("one_at_a_time", "morris", "sobol")


def factors_of(params, model):
    fs = []
    for k, f in enumerate(params.get("constants") or [], 1):
        name = str(f.get("name") or "").strip()
        if not name:
            raise ValueError(f"constants, row {k}: name the constant to vary")
        lo, hi = f.get("min"), f.get("max")
        if lo is None or hi is None or not float(lo) < float(hi):
            raise ValueError(f"constants, row {k} ({name}): give a min below the max")
        fs.append((name, float(lo), float(hi)))
    if not fs:
        raise ValueError("constants: add at least one constant with its range (min and max)")
    if len({n.lower() for n, _, _ in fs}) < len(fs):
        raise ValueError("constants: each constant once")
    return fs


def measure(T, output, at, time_value):
    if output not in T.schema.names or T.schema[output].type != NUMBER:
        nums = [n for n in T.schema.names if T.schema[n].type == NUMBER and n != "time"]
        raise ValueError(f"output: '{output}' is no number column of the model's result. Columns: {', '.join(nums[:30])}")
    y = np.asarray(T[output], dtype=float)
    if at == "last":
        return float(y[-1])
    if at == "mean":
        return float(np.nanmean(y))
    if at == "max":
        return float(np.nanmax(y))
    if at == "min":
        return float(np.nanmin(y))
    if "time" not in T.schema.names:
        raise ValueError("at = time needs a time column in the model's result")
    t = np.asarray(T["time"], dtype=float)
    i = int(np.argmin(np.abs(t - float(time_value))))
    return float(y[i])


def morris_trajectories(k, r, p, rng):
    """r trajectories of k + 1 points on the p-level grid in [0, 1]^k (Morris 1991)."""
    delta = p / (2 * (p - 1))
    starts = np.arange(0, 1 - delta + 1e-12, 1 / (p - 1))
    out = []
    for _ in range(r):
        x = rng.choice(starts, size=k)
        order = rng.permutation(k)
        sign = rng.choice([-1, 1], size=k)
        x = np.where((sign < 0) & (x + delta <= 1 + 1e-12), x + delta, x)  # start high where we step down
        pts, cur = [x.copy()], x.copy()
        steps = []
        for i in order:
            d = -delta if (sign[i] < 0 and cur[i] - delta >= -1e-12) else (delta if cur[i] + delta <= 1 + 1e-12 else -delta)
            cur = cur.copy()
            cur[i] += d
            pts.append(cur)
            steps.append((i, d))
        out.append((np.array(pts), steps))
    return out, delta


def combine(params, ctx, inputs=None):
    model = model_step(ctx, "Analyse sensitivity", params.get("table"))
    fs = factors_of(params, model)
    k = len(fs)
    method = params.get("method", "morris")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    output = params.get("output")
    if not output:
        raise ValueError("output: choose the number column of the model's result to measure")
    at = params.get("at", "last")
    if at not in ("last", "time", "mean", "max", "min"):
        raise ValueError("at must be last, time, mean, max or min")
    seed = int(params.get("seed", 1))
    rng = np.random.default_rng(seed)
    lo = np.array([f[1] for f in fs])
    hi = np.array([f[2] for f in fs])
    names = [f[0] for f in fs]
    random_model = "seed" in model["params"]
    if method == "one_at_a_time":
        U = np.vstack([np.full(k, np.nan)] + [np.where(np.arange(k) == i, v, np.nan) for i in range(k) for v in (0.0, 1.0)])
    elif method == "morris":
        r = int(params.get("samples", 10))
        if not 2 <= r <= 500:
            raise ValueError("samples (trajectories for Morris) must be between 2 and 500")
        p = int(params.get("levels", 4))
        if p < 2 or p % 2:
            raise ValueError("levels must be even, such as 4 or 6")
        trajs, delta = morris_trajectories(k, r, p, rng)
        U = np.vstack([t[0] for t in trajs])
    else:
        from scipy.stats import qmc

        N = int(params.get("samples", 256))
        if not 8 <= N <= 8192:
            raise ValueError("samples (base runs N for Sobol) must be between 8 and 8,192")
        AB = qmc.Sobol(d=2 * k, scramble=True, seed=seed).random(N)
        A, Bm = AB[:, :k], AB[:, k:]
        ABi = [np.where(np.arange(k) == i, Bm, A) for i in range(k)]
        U = np.vstack([A, Bm, *ABi])
    total = len(U)
    if total > 20000:
        raise ValueError(f"{total:,} runs is too many; lower samples")
    X = lo + U * (hi - lo)
    y = np.full(total, np.nan)
    tname = None
    # Split over the worker pool (the page): part {index, of} runs only the runs j with
    # j % of == index; the page gathers their outcomes and passes them back as given_outcomes.
    part = params.get("part") or None
    given = params.get("given_outcomes")
    todo = range(total)
    if part:
        i0, n0 = int(part["index"]), int(part["of"])
        if not 0 <= i0 < n0:
            raise ValueError("part: index must be from 0 to of - 1")
        todo = range(i0, total, n0)
    if given is not None:
        if len(given) != total:
            raise ValueError(f"given_outcomes: {len(given)} values for {total} runs; run the pipeline again")
        y = np.array([np.nan if v is None else float(v) for v in given])
        todo = []
    for j in todo:
        changes = [(names[i], float(X[j, i])) for i in range(k) if not np.isnan(X[j, i])]
        outs = run(ctx, model, changes, seed if random_model else None)  # common random numbers
        tname, T = pick(outs, model, params.get("table"))
        y[j] = measure(T, output, at, params.get("time"))
        if hasattr(ctx, "report") and (j % 10 == 0 or j == total - 1):
            ctx.report(runs_done=j + 1, runs_total=total)
    if part:  # one share of the runs, for the page to gather
        done = list(todo)
        return {"indices": result([("constant", STRING)], []), "summary": result([("statistic", STRING), ("value", NUMBER)], [["runs", len(done)]]),
                "runs": result([("run", NUMBER), (output, NUMBER)], [[j + 1, float(y[j])] for j in done])}
    if np.isnan(y).any():
        raise ValueError("some runs gave no outcome; run the pipeline again")
    if method == "one_at_a_time":
        base = y[0]
        rows = []
        for i in range(k):
            yl, yh = y[1 + 2 * i], y[2 + 2 * i]
            rows.append([names[i], lo[i], hi[i], base_value(model, names[i]), yl, yh, base, abs(yh - yl)])
        rows.sort(key=lambda r: -r[-1])
        idx = result([("constant", STRING), ("low", NUMBER), ("high", NUMBER), ("model_value", NUMBER), ("output_at_low", NUMBER), ("output_at_high", NUMBER), ("output_at_model", NUMBER), ("swing", NUMBER)], rows)
    elif method == "morris":
        ee = [[] for _ in range(k)]
        pos = 0
        for pts, steps in trajs:
            yy = y[pos:pos + k + 1]
            for s, (i, d) in enumerate(steps):
                ee[i].append((yy[s + 1] - yy[s]) / d)  # per unit of the scaled range [0, 1]
            pos += k + 1
        rows = []
        for i in range(k):
            e = np.array(ee[i])
            rows.append([names[i], float(e.mean()), float(np.abs(e).mean()), float(e.std(ddof=1)) if len(e) > 1 else math.nan, len(e)])
        rows.sort(key=lambda r: -r[2])
        idx = result([("constant", STRING), ("mu", NUMBER), ("mu_star", NUMBER), ("sigma", NUMBER), ("effects", NUMBER)], rows)
    else:
        fA, fB = y[:N], y[N:2 * N]
        fAB = y[2 * N:].reshape(k, N)
        V = np.var(np.concatenate([fA, fB]), ddof=1)
        if not V > 0:
            raise ValueError("the output does not change over these ranges: all runs give the same value")

        def indices(sel):
            a, b, ab = fA[sel], fB[sel], fAB[:, sel]
            v = np.var(np.concatenate([a, b]), ddof=1)
            return np.mean(b * (ab - a), axis=1) / v, 0.5 * np.mean((a - ab) ** 2, axis=1) / v

        S1, ST = indices(np.arange(N))
        boot = np.array([np.concatenate(indices(rng.integers(0, N, N))) for _ in range(200)])
        lo1, hi1 = np.percentile(boot[:, :k], [2.5, 97.5], axis=0)
        loT, hiT = np.percentile(boot[:, k:], [2.5, 97.5], axis=0)
        rows = [[names[i], float(S1[i]), float(lo1[i]), float(hi1[i]), float(ST[i]), float(loT[i]), float(hiT[i])] for i in range(k)]
        rows.sort(key=lambda r: -r[4])
        idx = result([("constant", STRING), ("first_order", NUMBER), ("first_low", NUMBER), ("first_high", NUMBER), ("total", NUMBER), ("total_low", NUMBER), ("total_high", NUMBER)], rows)
    runs = result([("run", NUMBER)] + [(n, NUMBER) for n in names] + [(output, NUMBER)],
                  [[j + 1, *[None if np.isnan(v) else float(v) for v in X[j]], float(y[j])] for j in range(total)])
    if hasattr(ctx, "note"):
        ctx.note(method=method, runs=total, model=model["step"], table=tname, output=output)
    return {"indices": idx, "runs": runs,
            "summary": result([("statistic", STRING), ("value", NUMBER)], [["runs", total], ["constants", k], ["output_mean", float(np.mean(y))], ["output_sd", float(np.std(y, ddof=1)) if total > 1 else math.nan]])}
