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
"""stats.nonparametric — rank tests: Mann-Whitney U, Wilcoxon, Kruskal-Wallis, sign.

Kind `combine`. As SPSS (asymptotic, two-sided, corrected for ties, no
continuity correction): Mann-Whitney gives U, Wilcoxon W (the rank sum of
the first group) and Z; Wilcoxon signed-rank gives the rank sums and Z
(zero differences are left out); Kruskal-Wallis gives H with df; the sign
test gives the counts and an exact binomial p for up to 25 pairs, Z above.
Effect size r = |Z| / sqrt(n).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, numbers, result, table

TYPES = ("mann_whitney", "wilcoxon", "kruskal_wallis", "sign")
R_COLS = [("test", STRING), ("statistic_name", STRING), ("statistic", NUMBER), ("z", NUMBER), ("df", NUMBER), ("p", NUMBER), ("n", NUMBER), ("effect_r", NUMBER)]
K_COLS = [("group", STRING), ("n", NUMBER), ("mean_rank", NUMBER), ("sum_of_ranks", NUMBER), ("median", NUMBER)]


def _ties(r):
    _, c = np.unique(r, return_counts=True)
    return float(np.sum(c ** 3 - c))


def combine(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.nonparametric")
    kind = params.get("type", "mann_whitney")
    if kind not in TYPES:
        raise ValueError(f"type must be one of {', '.join(TYPES)}")
    v = column(T, params.get("value"), "value", numeric=True)
    x = numbers(T, v)
    if kind in ("wilcoxon", "sign"):
        s = column(T, params.get("second"), "second", numeric=True)
        y = numbers(T, s)
        ok = ~np.isnan(x) & ~np.isnan(y)
        d = (y - x)[ok]
        nz = d[d != 0]
        n = len(nz)
        if n < 1:
            raise ValueError("value and second: no pair differs")
        if kind == "wilcoxon":
            r = stats.rankdata(np.abs(nz))
            wpos, wneg = float(r[nz > 0].sum()), float(r[nz < 0].sum())
            mu = n * (n + 1) / 4
            sd = np.sqrt(n * (n + 1) * (2 * n + 1) / 24 - _ties(np.abs(nz)) / 48)
            z = (min(wpos, wneg) - mu) / sd
            p = float(2 * stats.norm.sf(abs(z)))
            rows = [[f"{s} - {v}", "W (smaller rank sum)", min(wpos, wneg), z, None, p, int(ok.sum()), abs(z) / np.sqrt(int(ok.sum()))]]
            ranks = [["negative differences", int((nz < 0).sum()), wneg / max(1, (nz < 0).sum()), wneg, None],
                     ["positive differences", int((nz > 0).sum()), wpos / max(1, (nz > 0).sum()), wpos, None],
                     ["ties", int((d == 0).sum()), None, None, None]]
        else:
            pos, neg = int((nz > 0).sum()), int((nz < 0).sum())
            k = min(pos, neg)
            if n <= 25:
                z = None
                p = float(min(1.0, 2 * stats.binom.cdf(k, n, 0.5)))
            else:
                z = (max(pos, neg) - 0.5 - n / 2) / (np.sqrt(n) / 2)
                z = -abs(z)
                p = float(2 * stats.norm.sf(abs(z)))
            rows = [[f"{s} - {v}", "sign (smaller count)", k, z, None, p, int(ok.sum()), abs(z) / np.sqrt(int(ok.sum())) if z is not None else None]]
            ranks = [["negative differences", neg, None, None, None], ["positive differences", pos, None, None, None], ["ties", int((d == 0).sum()), None, None, None]]
        return {"result": result(R_COLS, rows), "ranks": result(K_COLS, ranks)}
    g = column(T, params.get("group"), "group")
    gl = [None if is_missing(a) else label(a) for a in T[g].tolist()]
    ok = ~np.isnan(x) & np.array([a is not None for a in gl])
    xs, gs = x[ok], np.array(gl, dtype=object)[ok]
    levels = sorted(set(gs))
    if kind == "mann_whitney" and len(levels) != 2:
        raise ValueError(f"group: Mann-Whitney compares two groups; '{g}' has {len(levels)}. Use kruskal_wallis, or filter the rows first")
    if len(levels) < 2:
        raise ValueError(f"group: '{g}' needs at least two groups")
    r = stats.rankdata(xs)
    N = len(xs)
    ranks = [[lv, int((gs == lv).sum()), float(r[gs == lv].mean()), float(r[gs == lv].sum()), float(np.median(xs[gs == lv]))] for lv in levels]
    tie = _ties(xs)
    if kind == "mann_whitney":
        n1, n2 = ranks[0][1], ranks[1][1]
        r1 = ranks[0][3]
        u1 = r1 - n1 * (n1 + 1) / 2
        u = min(u1, n1 * n2 - u1)
        sd = np.sqrt(n1 * n2 / 12 * ((N + 1) - tie / (N * (N - 1))))
        z = (u - n1 * n2 / 2) / sd
        p = float(2 * stats.norm.sf(abs(z)))
        rows = [[f"{v} by {g}", "U", u, z, None, p, N, abs(z) / np.sqrt(N)], [f"{v} by {g}", "Wilcoxon W (rank sum of the smaller group)", ranks[1][3] if n2 < n1 else ranks[0][3], z, None, p, N, abs(z) / np.sqrt(N)]]
    else:
        h = stats.kruskal(*[xs[gs == lv] for lv in levels])
        eps = float(h.statistic) / ((N ** 2 - 1) / (N + 1))
        rows = [[f"{v} by {g}", "Kruskal-Wallis H", float(h.statistic), None, len(levels) - 1, float(h.pvalue), N, None], [f"{v} by {g}", "epsilon squared", eps, None, None, None, N, None]]
    return {"result": result(R_COLS, rows), "ranks": result(K_COLS, ranks)}
