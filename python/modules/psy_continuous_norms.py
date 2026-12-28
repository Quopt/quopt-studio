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
"""psy.continuous_norms — norms that change smoothly with age instead of jumping
at the edges of age bands, after the method published by Lenhard, Lenhard,
Suggate & Segerer (2018) and Lenhard, Lenhard & Gary (2019); built from the
papers (cNORM itself is AGPL).

1. Rank the raw scores within age groups (weighted mid-point percentile
   ranks) and turn them into normal scores L (z).
2. Model the raw score as a polynomial in L and age A: r = Σ c_ij L^i A^j,
   i, j = 0..k (k = 4 by default), choosing terms by forward selection until
   the adjusted R² reaches the target or the largest number of terms.
3. Invert the model: for an age and a raw score, the L at which the model
   gives that raw score is the norm score (bisection over L in [−3.5, 3.5]).
Checks: the raw score must rise with L at every age in the norm range
(monotonicity); violations are reported per age.
"""
import math

import numpy as np

from block_common import fields, schema_with
from fit_common import Moments, Triangle
from qstudio.keytable import KeyTable, quantiles_of, runs_of
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, numbers, result, table, weights, with_columns

LMIN, LMAX = -3.5, 3.5
SCALES = {"T": (50, 10), "z": (0, 1), "IQ": (100, 15), "wechsler": (10, 3)}


def ranked_rows(store, kept, edges, groups):
    """[(normal score L, age, raw score, weight)]: the rows in order of age group and raw score, with the rank within the group."""
    from scipy.stats import norm

    order, table = store.sorter(fields(("g", NUMBER), ("r", NUMBER), ("age", NUMBER), ("w", NUMBER)), ["g", "r"]), KeyTable(store, [NUMBER, NUMBER], ["sum", "sum"])
    total = np.zeros(groups)
    for b in kept:
        g = np.clip(np.searchsorted(edges, b["age"], side="right") - 1, 0, groups - 1)
        order.add(Batch(order.schema, {"g": g.astype(float), **b.columns}))
        table.add([g.astype(float), b["r"]], [b["w"], np.ones(b.num_rows)])
        total += np.bincount(g, weights=b["w"], minlength=groups)
    marks, below, last = store.keep(fields(("n", NUMBER), ("L", NUMBER))), 0.0, None
    for (g, r), (w, n) in table.blocks():
        cum = np.cumsum(w) - w
        new, code = runs_of([g])
        start = cum[new]
        if g[0] == last:
            start[0] -= below
        pr = (cum - start[code] + w / 2) / total[g.astype(np.intp)]
        below, last = float(cum[-1] + w[-1] - start[-1]), g[-1]
        marks.add(Batch(marks.schema, {"n": n, "L": norm.ppf(np.clip(pr, 1e-6, 1 - 1e-6))}))
    it, have = iter(marks), None  # how many rows still have the mark, and the mark
    for b in order.blocks():
        parts, need = [], b.num_rows
        while need:
            if have is None or not len(have[0]):
                m = next(it)
                have = [m["n"].astype(np.int64), m["L"]]
            n, L = have
            i = int(np.searchsorted(np.cumsum(n), need, side="right"))
            take = np.repeat(L[:i], n[:i])
            need -= len(take)
            n, L = n[i:].copy(), L[i:]
            if need and len(n):
                take = np.r_[take, np.full(need, L[0])]
                n[0] -= need
                need = 0
            parts.append(take)
            have = [n, L]
        yield np.concatenate(parts), b["age"], b["r"], b["w"]


def terms(k):
    return [(i, j) for i in range(k + 1) for j in range(k + 1) if (i, j) != (0, 0)]


def design(L, A, tl):
    return np.column_stack([np.ones(len(L))] + [L ** i * A ** j for i, j in tl])


async def run(params, ctx, inputs=None):
    from scipy.stats import norm

    T = table(inputs, "Build continuous norms")
    sc = column(T, params.get("score"), "score", numeric=True)
    ac = column(T, params.get("age"), "age", numeric=True)
    wc = params.get("weight")
    kept, about = ctx.store.keep(fields(("r", NUMBER), ("age", NUMBER), ("w", NUMBER))), Moments(1)
    ages_seen, low, high = KeyTable(ctx.store, [NUMBER], ["sum"]), np.full(2, np.inf), np.full(2, -np.inf)

    def rows_of(b):
        r, age = numbers(b, sc), numbers(b, ac)
        w = weights(b, wc) if wc else np.ones(b.num_rows)
        return r, age, w, ~np.isnan(r) & ~np.isnan(age) & ~np.isnan(w)

    async for b in T:
        r, age, w, keep = rows_of(b)
        got = Batch(kept.schema, {"r": r, "age": age, "w": w}).filter(keep)
        if got.num_rows:
            kept.add(got)
            both = np.column_stack([got["r"], got["age"]])
            low, high = np.minimum(low, both.min(axis=0)), np.maximum(high, both.max(axis=0))
            about.add(both[:, :1], got["w"])
            ages_seen.add([got["age"]], [np.ones(got.num_rows)])
    n = kept.num_rows
    if n < 100:
        raise ValueError(f"{n} rows: continuous norms need at least about 100, better several hundred")
    k = int(params.get("degree", 4))
    if not 1 <= k <= 6:
        raise ValueError("degree must be between 1 and 6")
    ng = int(params.get("age_groups") or max(3, min(20, round(n / 150))))
    edges = quantiles_of(ages_seen, np.linspace(0, 1, ng + 1))
    # Scale age to [-1, 1] so powers stay well conditioned.
    (r0, a0), (r1, a1) = low.tolist(), high.tolist()
    scaled = (lambda age: (age - a0) / (a1 - a0) * 2 - 1) if a1 > a0 else np.zeros_like
    allt = terms(k)
    target = float(params.get("target_r2", 0.99))
    maxt = int(params.get("max_terms", 0)) or len(allt)
    chosen = []
    tss = float(about.S[0, 0])
    # All rows as one triangle of the constant, every term and the raw score: each choice of terms follows from it.
    tri = Triangle(len(allt) + 2)
    for L, A, r, w in ranked_rows(ctx.store, kept, edges, ng):
        tri.add(np.column_stack([design(L, scaled(A), allt), r]) * np.sqrt(w)[:, None])
    R = tri.matrix()

    def fit(tl):
        X = R[:, [0, *[1 + allt.index(t) for t in tl]]]
        c, *_ = np.linalg.lstsq(X, R[:, -1], rcond=None)
        rss = float(np.sum((R[:, -1] - X @ c) ** 2))
        r2 = 1 - rss / tss
        p = len(tl)
        adj = 1 - (1 - r2) * (n - 1) / max(n - p - 1, 1)
        return c, r2, adj

    path = []
    c, r2, adj = fit([])
    while len(chosen) < maxt:
        best = None
        for t in allt:
            if t in chosen:
                continue
            cc, rr2, aa = fit(chosen + [t])
            if best is None or aa > best[2]:
                best = (t, rr2, aa, cc)
        if best is None:
            break
        chosen.append(best[0])
        c, r2, adj = best[3], best[1], best[2]
        path.append([len(chosen), f"L^{best[0][0]} A^{best[0][1]}", r2, adj])
        if adj >= target and not params.get("max_terms"):
            break

    def raw_at(Lv, Av):
        return design(np.atleast_1d(Lv), np.full(np.size(Lv), Av), chosen) @ c

    Lgrid = np.linspace(LMIN, LMAX, 701)
    mean0, sd0 = SCALES.get(params.get("scale", "T"), (50, 10))

    def invert(raw, Av):
        curve = raw_at(Lgrid, Av)
        mono = bool(np.all(np.diff(curve) > 0))
        if raw <= curve[0]:
            return LMIN, mono, "below the norm range"
        if raw >= curve[-1]:
            return LMAX, mono, "above the norm range"
        i = int(np.argmax(curve >= raw))
        x0, x1, y0, y1 = Lgrid[i - 1], Lgrid[i], curve[i - 1], curve[i]
        return float(x0 + (raw - y0) * (x1 - x0) / (y1 - y0)) if y1 != y0 else float(x0), mono, ""

    ages = params.get("ages") or list(np.unique(np.round(np.linspace(a0, a1, min(int(a1 - a0) + 1, 41)), 2)) if a1 - a0 >= 1 else [a0, a1])
    rmin, rmax = float(np.floor(r0)), float(np.ceil(r1))
    step = float(params.get("raw_step", 1)) or 1.0
    raws = np.arange(rmin, rmax + step / 2, step)
    norm_rows, viol = [], []
    for ag in ages:
        Av = (float(ag) - a0) / (a1 - a0) * 2 - 1 if a1 > a0 else 0.0
        curve = raw_at(Lgrid[(Lgrid >= -3) & (Lgrid <= 3)], Av)
        bad = int(np.sum(np.diff(curve) <= 0))
        if bad:
            viol.append([float(ag), bad])
        for rv in raws:
            Lv, mono, note = invert(rv, Av)
            norm_rows.append([float(ag), float(rv), float(mean0 + sd0 * Lv), float(norm.cdf(Lv) * 100), note])
    new = [(f"{sc}_norm", NUMBER)]

    def person(b):
        r, age, w, keep = rows_of(b)
        out = np.full(b.num_rows, np.nan)
        if keep.any():
            pairs, which = np.unique(np.column_stack([scaled(age[keep]), r[keep]]), axis=0, return_inverse=True)  # persons of one age and score get one norm
            out[keep] = np.array([mean0 + sd0 * invert(rv, Av)[0] for Av, rv in pairs])[which.reshape(-1)]
        return with_columns(b, [(*new[0], out)])

    curves = []
    for ag in ages:
        Av = (float(ag) - a0) / (a1 - a0) * 2 - 1 if a1 > a0 else 0.0
        for z in (-2, -1, 0, 1, 2):
            curves.append([float(ag), float(norm.cdf(z) * 100), float(raw_at(np.array([z]), Av)[0])])
    model_rows = [["(constant)", 0, 0, float(c[0])]] + [[f"L^{i} A^{j}", i, j, float(v)] for (i, j), v in zip(chosen, c[1:])]
    if hasattr(ctx, "note"):
        ctx.note(rows=n, terms=len(chosen), r2=r2, age_groups=ng)
    return {
        "norms": result([("age", NUMBER), ("raw_score", NUMBER), ("norm_score", NUMBER), ("percentile", NUMBER), ("note", STRING)], norm_rows),
        "data": T.map(schema_with(T.schema, new), lambda: person),
        "model": result([("term", STRING), ("power_L", NUMBER), ("power_age", NUMBER), ("coefficient", NUMBER)], model_rows),
        "percentile_curves": result([("age", NUMBER), ("percentile", NUMBER), ("raw_score", NUMBER)], curves),
        "selection": result([("terms", NUMBER), ("added", STRING), ("r2", NUMBER), ("adjusted_r2", NUMBER)], path),
        "checks": result([("age", NUMBER), ("monotonicity_violations", NUMBER)], viol),
        "summary": result([("statistic", STRING), ("value", NUMBER), ("text", STRING)], [["rows", n, ""], ["age_groups", ng, ""], ["terms", len(chosen), ""], ["r2", r2, ""], ["adjusted_r2", adj, ""],
                                                                                         ["ages_with_violations", len(viol), "the model is not monotonic there: lower the degree or the terms" if viol else ""], ["age_min", a0, ""], ["age_max", a1, ""]]),
    }
