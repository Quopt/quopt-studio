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
"""psy.invariance — measurement invariance across groups (gender, language,
test version) as a sequence of multi-group CFA models (Meredith 1993;
Vandenberg & Lance 2000):
  - configural: the same items measure the same factors in every group;
  - metric: equal loadings (a unit of the factor means the same);
  - scalar: equal intercepts too (group means can be compared);
  - strict: equal residual variances too (observed scores are comparable).
Identification: factor variances 1 and means 0 in the first group; from
metric on, the other groups' variances are free, from scalar on their means.
Each level is compared with the one before by Δχ², ΔCFI (≥ −0.01, Cheung &
Rensvold 2002) and ΔRMSEA (≤ 0.015, Chen 2007). Partial invariance: items
whose intercepts (or loadings) may differ between groups.
"""
import math

import numpy as np

import cfa_common as cc
from fit_common import Moments
from qstudio.table import NUMBER, STRING
from stats_common import column, label, numbers, per_value, result, table

LEVELS = ("configural", "metric", "scalar", "strict")


def build(level, items, factors, pat, G, free_int=(), free_load=()):
    p, k = len(items), len(factors)
    s = cc.Spec(G, p, k, True)
    lv = LEVELS.index(level)
    shared = {}

    def par(key, g, share):
        if share:
            if key not in shared:
                shared[key] = s.new(key)
            return shared[key]
        return s.new(f"{key} [group {g + 1}]")

    for g in range(G):
        for i in range(p):
            for j in range(k):
                if pat[i, j]:
                    s.L[g][i, j] = par(f"{factors[j]} =~ {items[i]}", g, lv >= 1 and items[i] not in free_load)
            s.T[g][i, i] = par(f"{items[i]} ~~ {items[i]}", g, lv >= 3)
            s.tau[g][i] = par(f"{items[i]} ~ 1", g, lv >= 2 and items[i] not in free_int)
        for a in range(k):
            if lv >= 1 and g > 0:
                s.P[g][a, a] = s.new(f"{factors[a]} ~~ {factors[a]} [group {g + 1}]")
            for b in range(a + 1, k):
                s.P[g][a, b] = s.new(f"{factors[a]} ~~ {factors[b]} [group {g + 1}]")
            if lv >= 2 and g > 0:
                s.al[g][a] = s.new(f"{factors[a]} ~ 1 [group {g + 1}]")
    return s


async def run(params, ctx, inputs=None):
    from scipy import stats

    D = table(inputs, "Test measurement invariance")
    items, factors, pat = cc.parse_factors(params.get("factors"), D.schema.names)
    gc = column(D, params.get("group"), "group")
    levels = [l for l in LEVELS if l in (params.get("levels") or LEVELS)]
    if "configural" not in levels:
        levels = ["configural"] + levels
    free_int = set(params.get("free_intercepts") or [])
    free_load = set(params.get("free_loadings") or [])
    per = {}  # per group the means and covariances of the items; the models need no more
    async for b in D:
        X = np.column_stack([numbers(b, i) for i in items])
        gv = np.array(per_value(label, b[gc]), dtype=object)
        full = ~np.isnan(X).any(axis=1)
        for g in set(gv[full].tolist()) - {"", "None", "nan"}:
            per.setdefault(g, Moments(len(items))).add(X[full & np.equal(gv, g).astype(bool)])
    groups = sorted(per)
    if len(groups) < 2:
        raise ValueError("group: at least two groups are needed")
    S, M, N = [], [], []
    for g in groups:
        m = per[g]
        if m.n <= len(items):
            raise ValueError(f"group '{g}': {m.n} complete rows for {len(items)} items; too few")
        S.append(m.S / m.n), M.append(m.mean), N.append(m.n)
    G, p = len(groups), len(items)
    Ntot = sum(N)
    chi2_b, df_b = cc.baseline_chi2(S, M, N, True)
    fits, specs, ths = [], {}, {}
    prev = None
    for lvl in levels:
        sp = build(lvl, items, factors, pat, G, free_int, free_load)
        start = cc.start_values(sp, S, M)
        if prev is not None:  # start from the previous level's estimates where names match
            ps, pt = prev
            look = {n_.split(" [")[0]: pt[i] for i, n_ in enumerate(ps.names)}
            for i, n_ in enumerate(sp.names):
                if n_ in look:
                    start[i] = look[n_]
                elif n_.split(" [")[0] in look:
                    start[i] = look[n_.split(" [")[0]]
        th, F, conv = cc.fit(sp, S, M, N, start)
        chi2 = Ntot * F
        df = G * (p * (p + 1) // 2 + p) - sp.n
        fi = cc.fit_indices(chi2, df, chi2_b, df_b, Ntot, G)
        fi["srmr"] = cc.srmr(sp, th, S, M, N)
        row = [lvl, chi2, df, fi["p"], fi["cfi"], fi["tli"], fi["rmsea"], fi["srmr"]]
        if fits:
            pc = fits[-1]
            dchi, ddf = chi2 - pc[1], df - pc[2]
            dcfi = fi["cfi"] - pc[4]
            drm = fi["rmsea"] - pc[6]
            holds = dcfi >= -0.01 and drm <= 0.015
            row += [dchi, ddf, float(stats.chi2.sf(dchi, ddf)) if ddf > 0 else None, dcfi, drm, "yes" if holds else "no"]
        else:
            row += [None, None, None, None, None, "yes" if (fi["cfi"] or 0) >= 0.9 else "no"]
        fits.append(row)
        specs[lvl], ths[lvl] = sp, th
        prev = (sp, th)
    highest = "none"
    for r in fits:
        if r[-1] == "yes":
            highest = r[0]
        else:
            break
    par_rows = []
    for lvl in levels:
        sp, th = specs[lvl], ths[lvl]
        for g, gn in enumerate(groups):
            L, P, T, tau, al = sp.mats(th, g)
            for i in range(p):
                for j in range(len(factors)):
                    if pat[i, j]:
                        par_rows.append([lvl, gn, "loading", factors[j], items[i], float(L[i, j])])
                par_rows.append([lvl, gn, "intercept", "", items[i], float(tau[i])])
                par_rows.append([lvl, gn, "residual variance", "", items[i], float(T[i, i])])
            for a, f in enumerate(factors):
                par_rows.append([lvl, gn, "factor mean", f, "", float(al[a])])
                par_rows.append([lvl, gn, "factor variance", f, "", float(P[a, a])])
    if hasattr(ctx, "note"):
        ctx.note(groups=G, levels=len(levels), highest=highest)
    return {
        "fits": result([("level", STRING), ("chi2", NUMBER), ("df", NUMBER), ("p", NUMBER), ("cfi", NUMBER), ("tli", NUMBER), ("rmsea", NUMBER), ("srmr", NUMBER),
                        ("delta_chi2", NUMBER), ("delta_df", NUMBER), ("delta_p", NUMBER), ("delta_cfi", NUMBER), ("delta_rmsea", NUMBER), ("holds", STRING)], fits),
        "parameters": result([("level", STRING), ("group", STRING), ("parameter", STRING), ("factor", STRING), ("item", STRING), ("estimate", NUMBER)], par_rows),
        "summary": result([("statistic", STRING), ("value", NUMBER), ("text", STRING)], [["groups", G, ", ".join(groups)], ["rows", Ntot, ""], ["highest_level_that_holds", LEVELS.index(highest) + 1 if highest != "none" else 0, highest]]),
    }
