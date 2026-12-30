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
"""sim.experiment_design — a designed set of runs over chosen constants
(factors), run on the model, with main effects and interactions.

Kind combine; input `model` as for Monte Carlo. Designs:
- full_factorial: every combination of the levels of every factor;
- fractional: a two-level 2^(k−p) design from the standard generators
  (Box, Hunter & Hunter 2005, table 6.22): resolution III or better, with
  the aliases reported;
- one_at_a_time: the centre, then each factor at its low and high level;
- latin_hypercube and sobol: space-filling designs with `runs` points.
Each design point runs `replications` times (a random model with seeds
seed, seed + 1, …; the same seeds at every point, common random numbers).
Effects: a regression of each response on the factors coded −1 … +1 and
their two-way products (where the design allows them); the effect of a
factor is twice its coefficient: the change in the response from its low to
its high level. With replications, standard errors and p-values.
"""
import itertools
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from sim_common import model_step, pick, run
from stats_common import result

DESIGNS = ("full_factorial", "fractional", "one_at_a_time", "latin_hypercube", "sobol")
# Generators of 2^(k-p) designs (BHH 2005, table 6.22): extra factors as products of the base ones.
GENERATORS = {3: ["AB"], 4: ["ABC"], 5: ["ABCD"], 6: ["ABC", "BCD"], 7: ["ABC", "BCD", "ACD"], 8: ["BCDE", "ACDE"],
              9: ["ABCD", "ACEF", "CDEF"], 10: ["ABCG", "BCDE", "ACDF"], 11: ["ABCG", "BCDE", "ACDF", "ABCDEFG"]}
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def factors_of(params):
    fs = []
    for k, f in enumerate(params.get("factors") or [], 1):
        name = str(f.get("name") or "").strip()
        if not name:
            raise ValueError(f"factors, row {k}: name the constant")
        lo, hi = f.get("low"), f.get("high")
        if lo is None or hi is None or not float(lo) < float(hi):
            raise ValueError(f"factors, row {k} ({name}): give a low value below the high value")
        lev = int(f.get("levels") or 2)
        if not 2 <= lev <= 9:
            raise ValueError(f"factors, row {k} ({name}): levels from 2 to 9")
        fs.append((name, float(lo), float(hi), lev))
    if not fs:
        raise ValueError("factors: add at least one constant with a low and a high value")
    if len({n.lower() for n, *_ in fs}) < len(fs):
        raise ValueError("factors: each constant once")
    return fs


def fractional(k):
    """Coded −1/+1 matrix of the 2^(k−p) design, its generators and alias pairs."""
    if k < 3:
        return np.array(list(itertools.product([-1, 1], repeat=k)))[:, ::-1].astype(float), [], []
    if k not in GENERATORS:
        raise ValueError("fractional designs here go up to 11 factors")
    gens = GENERATORS[k]
    base = k - len(gens)
    M = np.array(list(itertools.product([-1, 1], repeat=base)))[:, ::-1].astype(float)
    cols = [M[:, i] for i in range(base)]
    words = []
    for j, g in enumerate(gens):
        cols.append(np.prod([M[:, LETTERS.index(c)] for c in g], axis=0))
        words.append(f"{LETTERS[base + j]} = {g}")
    D = np.column_stack(cols)
    return D, words, alias_pairs(D)


def alias_pairs(D):
    """Main effects and two-way interactions whose columns coincide (or are opposite)."""
    k = D.shape[1]
    terms = [(LETTERS[i], D[:, i]) for i in range(k)] + [(LETTERS[i] + LETTERS[j], D[:, i] * D[:, j]) for i in range(k) for j in range(i + 1, k)]
    out = []
    for a in range(len(terms)):
        for b in range(a + 1, len(terms)):
            if abs(abs(terms[a][1] @ terms[b][1]) - len(D)) < 1e-9:
                out.append((terms[a][0], terms[b][0]))
    return out


def design_matrix(fs, design, n_runs, seed):
    k = len(fs)
    if design == "full_factorial":
        grids = [np.linspace(-1, 1, lev) for *_, lev in fs]
        U = np.array(list(itertools.product(*grids)))
        return U, [], []
    if design == "fractional":
        if any(lev != 2 for *_, lev in fs):
            raise ValueError("fractional designs use two levels per factor; set levels to 2")
        return fractional(k)
    if design == "one_at_a_time":
        rows = [np.zeros(k)]
        for i in range(k):
            for v in (-1.0, 1.0):
                r = np.zeros(k)
                r[i] = v
                rows.append(r)
        return np.array(rows), [], []
    if not 2 <= n_runs <= 5000:
        raise ValueError("runs must be between 2 and 5,000")
    if design == "latin_hypercube":
        rng = np.random.default_rng(seed)
        U = np.column_stack([(rng.permutation(n_runs) + rng.random(n_runs)) / n_runs for _ in range(k)])
    else:
        from scipy.stats import qmc

        U = qmc.Sobol(d=k, scramble=True, seed=seed).random(n_runs)
    return 2 * U - 1, [], []


def effects(C, Y, names, labels, k, replicated):
    """OLS of each response on coded main effects and estimable two-way products."""
    from scipy import stats

    n = len(C)
    cols, terms = [np.ones(n)], ["(mean)"]
    for i in range(k):
        cols.append(C[:, i])
        terms.append(labels[i])
    for i in range(k):
        for j in range(i + 1, k):
            cols.append(C[:, i] * C[:, j])
            terms.append(f"{labels[i]} × {labels[j]}")
    X = np.column_stack(cols)
    keep, Q = [], np.zeros((n, 0))
    for c in range(X.shape[1]):  # keep a column only if it adds information (aliased terms are dropped)
        v = X[:, c] - (Q @ (Q.T @ X[:, c]) if Q.shape[1] else 0)
        if np.linalg.norm(v) > 1e-8 * max(1.0, np.linalg.norm(X[:, c])):
            Q = np.column_stack([Q, v / np.linalg.norm(v)])
            keep.append(c)
    X = X[:, keep]
    terms = [terms[c] for c in keep]
    out = []
    for r, resp in enumerate(names):
        y = Y[:, r]
        ok = ~np.isnan(y)
        b, *_ = np.linalg.lstsq(X[ok], y[ok], rcond=None)
        df = int(ok.sum()) - X.shape[1]
        se = p = [None] * len(b)
        if replicated and df > 0:
            e = y[ok] - X[ok] @ b
            s2 = float(e @ e) / df
            se = np.sqrt(np.diag(np.linalg.pinv(X[ok].T @ X[ok])) * s2)
            p = [float(2 * stats.t.sf(abs(bi / si), df)) if si > 0 else None for bi, si in zip(b, se)]
        for t, (term, bi) in enumerate(zip(terms, b)):
            if t == 0:
                out.append([resp, term, float(bi), None, None, None])
            else:
                out.append([resp, term, float(2 * bi), float(bi), None if se[t] is None else float(2 * se[t]), p[t]])
    return out


def combine(params, ctx, inputs=None):
    model = model_step(ctx, "Design simulation experiment", params.get("table"))
    fs = factors_of(params)
    k = len(fs)
    design = params.get("design", "full_factorial")
    if design not in DESIGNS:
        raise ValueError(f"design must be one of {', '.join(DESIGNS)}")
    seed = int(params.get("seed", 1))
    reps = int(params.get("replications", 1))
    if not 1 <= reps <= 200:
        raise ValueError("replications must be between 1 and 200")
    responses = list(params.get("responses") or [])
    if not responses:
        raise ValueError("responses: choose the number columns of the model's result to measure (their value at the last time)")
    C, words, aliases = design_matrix(fs, design, int(params.get("runs", 20)), seed)
    lo = np.array([f[1] for f in fs])
    hi = np.array([f[2] for f in fs])
    X = lo + (C + 1) / 2 * (hi - lo)
    total = len(C) * reps
    if total > 20000:
        raise ValueError(f"{total:,} runs is too many; use a fractional or space-filling design, or fewer levels")
    random_model = "seed" in model["params"]
    if reps > 1 and not random_model:
        raise ValueError(f"step '{model['step']}' has no random seed: replications give the same result; set replications to 1")
    Y = np.full((total, len(responses)), np.nan)
    rows_res, done = [], 0
    for i in range(len(C)):
        for r in range(reps):
            outs = run(ctx, model, [(fs[j][0], float(X[i, j])) for j in range(k)], seed + r if random_model else None)
            _, T = pick(outs, model, params.get("table"))
            for c, resp in enumerate(responses):
                if resp not in T.schema.names or T.schema[resp].type != NUMBER:
                    raise ValueError(f"responses: '{resp}' is no number column of the model's result")
                Y[done, c] = float(np.asarray(T[resp], dtype=float)[-1])
            rows_res.append([i + 1, r + 1, *X[i].tolist(), *Y[done].tolist()])
            done += 1
            if hasattr(ctx, "report") and (done % 10 == 0 or done == total):
                ctx.report(runs_done=done, runs_total=total)
    names = [f[0] for f in fs]
    Crep = np.repeat(C, reps, axis=0)
    eff = effects(Crep, Y, responses, names, k, reps > 1)
    if hasattr(ctx, "note"):
        ctx.note(design=design, points=len(C), runs=total, model=model["step"])
    info = [["design", design], ["points", str(len(C))], ["runs", str(total)]] + [["generator", w] for w in words] + [["alias", f"{a} = {b}"] for a, b in aliases[:40]]
    letters = {LETTERS[i]: names[i] for i in range(k)}
    info = [[a, "".join(letters.get(ch, ch) + (" × " if n < len(b) - 1 and b[n + 1] in letters and ch in letters else "") for n, ch in enumerate(b)) if a in ("generator", "alias") else b] for a, b in info]
    return {"design": result([("point", NUMBER)] + [(n, NUMBER) for n in names] + [(f"{n}_coded", NUMBER) for n in names],
                             [[i + 1, *X[i].tolist(), *C[i].tolist()] for i in range(len(C))]),
            "results": result([("point", NUMBER), ("replication", NUMBER)] + [(n, NUMBER) for n in names] + [(r, NUMBER) for r in responses], rows_res),
            "effects": result([("response", STRING), ("term", STRING), ("effect", NUMBER), ("coefficient", NUMBER), ("se", NUMBER), ("p", NUMBER)], eff),
            "info": result([("item", STRING), ("value", STRING)], info)}
