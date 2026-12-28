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

Kind `blocks`. As SPSS (asymptotic, two-sided, corrected for ties, no
continuity correction): Mann-Whitney gives U, Wilcoxon W (the rank sum of
the first group) and Z; Wilcoxon signed-rank gives the rank sums and Z
(zero differences are left out); Kruskal-Wallis gives H with df; the sign
test gives the counts and an exact binomial p for up to 25 pairs, Z above.
Effect size r = |Z| / sqrt(n).
"""
import numpy as np

from fit_common import Levels
from qstudio.keytable import medians
from qstudio.table import NUMBER, STRING
from rank_common import ranked
from stats_common import column, numbers, result, table

TYPES = ("mann_whitney", "wilcoxon", "kruskal_wallis", "sign")
R_COLS = [("test", STRING), ("statistic_name", STRING), ("statistic", NUMBER), ("z", NUMBER), ("df", NUMBER), ("p", NUMBER), ("n", NUMBER), ("effect_r", NUMBER)]
K_COLS = [("group", STRING), ("n", NUMBER), ("mean_rank", NUMBER), ("sum_of_ranks", NUMBER), ("median", NUMBER)]


async def run(params, ctx, inputs=None):
    from scipy import stats

    data = table(inputs, "stats.nonparametric")
    kind = params.get("type", "mann_whitney")
    if kind not in TYPES:
        raise ValueError(f"type must be one of {', '.join(TYPES)}")
    v = column(data, params.get("value"), "value", numeric=True)
    if kind in ("wilcoxon", "sign"):
        s = column(data, params.get("second"), "second", numeric=True)
        sizes = ctx.store.key_table([NUMBER, NUMBER], ["sum"])  # by size of the difference and its sign: how many
        pairs = pos = neg = 0
        async for b in data:
            d = numbers(b, s) - numbers(b, v)
            d = d[~np.isnan(d)]
            pairs += len(d)
            d = d[d != 0]
            pos, neg = pos + int((d > 0).sum()), neg + int((d < 0).sum())
            if kind == "wilcoxon":
                sizes.add([np.abs(d), np.sign(d)], [np.ones(len(d))])
        n, ties = pos + neg, pairs - pos - neg
        if n < 1:
            raise ValueError("value and second: no pair differs")
        if kind == "wilcoxon":
            wpos = wneg = tie = 0.0
            for (_, sign), c, r, t in ranked(sizes.blocks()):
                wpos, wneg = wpos + float((c * r)[sign > 0].sum()), wneg + float((c * r)[sign < 0].sum())
                tie += float((t ** 3 - t).sum())
            mu = n * (n + 1) / 4
            sd = np.sqrt(n * (n + 1) * (2 * n + 1) / 24 - tie / 48)
            z = (min(wpos, wneg) - mu) / sd
            p = float(2 * stats.norm.sf(abs(z)))
            rows = [[f"{s} - {v}", "W (smaller rank sum)", min(wpos, wneg), z, None, p, pairs, abs(z) / np.sqrt(pairs)]]
            ranks = [["negative differences", neg, wneg / max(1, neg), wneg, None], ["positive differences", pos, wpos / max(1, pos), wpos, None], ["ties", ties, None, None, None]]
        else:
            k = min(pos, neg)
            if n <= 25:
                z = None
                p = float(min(1.0, 2 * stats.binom.cdf(k, n, 0.5)))
            else:
                z = (max(pos, neg) - 0.5 - n / 2) / (np.sqrt(n) / 2)
                z = -abs(z)
                p = float(2 * stats.norm.sf(abs(z)))
            rows = [[f"{s} - {v}", "sign (smaller count)", k, z, None, p, pairs, abs(z) / np.sqrt(pairs) if z is not None else None]]
            ranks = [["negative differences", neg, None, None, None], ["positive differences", pos, None, None, None], ["ties", ties, None, None, None]]
        return {"result": result(R_COLS, rows), "ranks": result(K_COLS, ranks)}
    g = column(data, params.get("group"), "group")
    groups = Levels()
    by_value, by_group = (ctx.store.key_table([NUMBER, NUMBER], ["sum"]) for _ in range(2))
    async for b in data:
        x, code = numbers(b, v), groups.codes(b[g]).astype(float)
        ok = ~np.isnan(x) & (code >= 0)
        x, code = x[ok], code[ok]
        by_value.add([x, code], [np.ones(len(x))])
        by_group.add([code, x], [np.ones(len(x))])
    size, middle = {}, {}
    for (code,), _, n, med in medians(by_group, 1):
        size.update(zip(code.astype(int).tolist(), n.tolist()))
        middle.update(zip(code.astype(int).tolist(), med.tolist()))
    levels = sorted((lv, i) for lv, i in groups.place.items() if i in size)
    if kind == "mann_whitney" and len(levels) != 2:
        raise ValueError(f"group: Mann-Whitney compares two groups; '{g}' has {len(levels)}. Use kruskal_wallis, or filter the rows first")
    if len(levels) < 2:
        raise ValueError(f"group: '{g}' needs at least two groups")
    sums, tie = np.zeros(len(groups.place)), 0.0
    for (_, code), c, r, t in ranked(by_value.blocks()):
        sums += np.bincount(code.astype(np.intp), weights=c * r, minlength=len(sums))
        tie += float((t ** 3 - t).sum())
    N = int(sum(size.values()))
    ranks = [[lv, int(size[i]), float(sums[i] / size[i]), float(sums[i]), middle[i]] for lv, i in levels]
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
        same = 1 - tie / (N ** 3 - N)
        # about the middle rank: with many rows the usual formula loses digits
        h = 12 / (N * (N + 1.0)) * sum(n * (mean - (N + 1) / 2) ** 2 for _, n, mean, _, _ in ranks) / same if same else float("nan")  # all values equal: there is nothing to rank
        eps = h / ((N ** 2 - 1) / (N + 1))
        rows = [[f"{v} by {g}", "Kruskal-Wallis H", h, None, len(levels) - 1, float(stats.chi2.sf(h, len(levels) - 1)), N, None], [f"{v} by {g}", "epsilon squared", eps, None, None, None, N, None]]
    return {"result": result(R_COLS, rows), "ranks": result(K_COLS, ranks)}
