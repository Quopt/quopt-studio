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
"""sim.monte_carlo: run a model many times with constants drawn from
distributions; percentile bands, a summary and which constant matters most.

Draws are random or Latin hypercube (each of the `runs` equal-probability
strata of every distribution is used exactly once, in a random order per
constant; McKay, Beckman & Conover 1979). Inverse distribution functions:
uniform, triangular (closed form), normal (statistics.NormalDist) and
lognormal from the mean and sd of the variable itself.
"""
import math
from statistics import NormalDist

import numpy as np

from qstudio.table import NUMBER
from sim_common import bands, base_value, keys_and_values, model_step, pick, run, stack, summary
from stats_common import result

DISTS = ("uniform", "normal", "triangular", "lognormal")


def check_draw(i, d):
    name = str(d.get("name") or "").strip()
    if not name:
        raise ValueError(f"draws, row {i}: name the constant to vary")
    dist = d.get("distribution") or "uniform"
    if dist not in DISTS:
        raise ValueError(f"draws, row {i} ({name}): distribution must be one of {', '.join(DISTS)}")
    need = {"uniform": ("min", "max"), "triangular": ("min", "mode", "max"), "normal": ("mean", "sd"), "lognormal": ("mean", "sd")}[dist]
    for k in need:
        if d.get(k) is None:
            raise ValueError(f"draws, row {i} ({name}): a {dist} distribution needs {' and '.join(need)}")
    if dist in ("uniform", "triangular") and not d["min"] < d["max"]:
        raise ValueError(f"draws, row {i} ({name}): min must be below max")
    if dist == "triangular" and not d["min"] <= d["mode"] <= d["max"]:
        raise ValueError(f"draws, row {i} ({name}): the mode must lie between min and max")
    if dist in ("normal", "lognormal") and not d["sd"] > 0:
        raise ValueError(f"draws, row {i} ({name}): sd must be above 0")
    if dist == "lognormal" and not d["mean"] > 0:
        raise ValueError(f"draws, row {i} ({name}): a lognormal variable needs a mean above 0")
    return name, dist


def inverse(dist, d, u):
    """The value with cumulative probability u (0 < u < 1)."""
    if dist == "uniform":
        return d["min"] + u * (d["max"] - d["min"])
    if dist == "triangular":
        a, c, b = float(d["min"]), float(d["mode"]), float(d["max"])
        f = (c - a) / (b - a)
        return a + math.sqrt(u * (b - a) * (c - a)) if u < f else b - math.sqrt((1 - u) * (b - a) * (b - c))
    if dist == "normal":
        return NormalDist(d["mean"], d["sd"]).inv_cdf(u)
    s2 = math.log(1 + (d["sd"] / d["mean"]) ** 2)  # lognormal with this mean and sd
    return math.exp(NormalDist(math.log(d["mean"]) - s2 / 2, math.sqrt(s2)).inv_cdf(u))


def uniforms(n, k, rng, lhs):
    if not lhs:
        return rng.uniform(1e-12, 1 - 1e-12, size=(n, k))
    u = np.empty((n, k))
    for j in range(k):
        u[:, j] = (rng.permutation(n) + rng.uniform(0, 1, n)) / n
    return np.clip(u, 1e-12, 1 - 1e-12)


def ranks(x):
    order = np.argsort(x, kind="mergesort")
    r = np.empty(len(x))
    r[order] = np.arange(len(x))
    # ties get the mean rank
    vals = x[order]
    i = 0
    while i < len(x):
        j = i
        while j + 1 < len(x) and vals[j + 1] == vals[i]:
            j += 1
        r[order[i:j + 1]] = (i + j) / 2
        i = j + 1
    return r


def combine(params, ctx, inputs=None):
    model = model_step(ctx, "Run Monte Carlo", params.get("table"))
    draws = [check_draw(i + 1, d) + (d,) for i, d in enumerate(params.get("draws") or [])]
    if not draws:
        raise ValueError("draws: add at least one constant to vary, with its distribution")
    n = int(params.get("runs", 200))
    if not 2 <= n <= 5000:
        raise ValueError("runs must be between 2 and 5,000")
    seed = int(params.get("seed", 1))
    rng = np.random.default_rng(seed)
    U = uniforms(n, len(draws), rng, (params.get("sampling") or "latin_hypercube") == "latin_hypercube")
    vals = np.array([[inverse(dist, d, U[r, j]) for j, (_, dist, d) in enumerate(draws)] for r in range(n)])
    random_model = "seed" in model["params"] and params.get("vary_seed", True)
    tables, tname = [], None
    for r in range(n):
        outs = run(ctx, model, [(name, float(vals[r, j])) for j, (name, _, _) in enumerate(draws)], seed + r if random_model else None)
        tname, T = pick(outs, model, params.get("table"))
        tables.append(T)
        if hasattr(ctx, "report"):
            ctx.report(runs_done=r + 1, runs_total=n)
    keys, nums = keys_and_values(tables[0], params.get("outputs"))
    kv, arr = stack(tables, keys, nums)
    conf = float(params.get("confidence", 0.95))
    # Sensitivity: Spearman correlation of every drawn constant with every output in the last row.
    sens = []
    last = arr[:, -1, :]
    for j, (name, dist, _) in enumerate(draws):
        for v in range(len(nums)):
            y = last[:, v]
            ok = ~np.isnan(y)
            rho = float(np.corrcoef(ranks(vals[ok, j]), ranks(y[ok]))[0, 1]) if ok.sum() > 2 and np.ptp(y[ok]) > 0 else None
            sens.append([name, nums[v], rho])
    sens.sort(key=lambda r: (r[1], -abs(r[2]) if r[2] is not None else 0))
    drawn = result([("run", NUMBER)] + [(name, NUMBER) for name, _, _ in draws], [[r + 1, *vals[r]] for r in range(n)])
    inputs_used = result([("name", "string"), ("distribution", "string"), ("base", NUMBER), ("mean", NUMBER), ("p5", NUMBER), ("p95", NUMBER)],
                         [[name, dist, base_value(model, name), float(vals[:, j].mean()), float(np.percentile(vals[:, j], 5)), float(np.percentile(vals[:, j], 95))] for j, (name, dist, _) in enumerate(draws)])
    if hasattr(ctx, "note"):
        ctx.note(runs=n, model=model["step"], table=tname, sampling=params.get("sampling") or "latin_hypercube")
    return {"bands": bands(kv, keys, nums, arr, tables[0].schema), "summary": summary(kv, keys, nums, arr, conf, tables[0].schema),
            "draws": drawn, "inputs": inputs_used,
            "sensitivity": result([("constant", "string"), ("variable", "string"), ("spearman_r", NUMBER)], sens)}
