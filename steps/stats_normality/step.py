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
"""stats.normality — skewness, kurtosis, Shapiro-Wilk, Kolmogorov-Smirnov, Q-Q points.

Kind `blocks`. As SPSS Explore: skewness and kurtosis are the bias-adjusted
G1 and G2 (excess kurtosis) with their standard errors; Shapiro-Wilk from
SciPy; Kolmogorov-Smirnov with the Lilliefors correction (mean and sd taken
from the data) from statsmodels. The Q-Q points use Blom's plotting
positions, (i - 3/8) / (n + 1/4).
"""
import numpy as np

from fit_common import Levels
from qstudio.table import NUMBER, STRING
from rank_common import at_places, parts_of
from stats_common import column, columns, numbers, result, table


def _shape(n, p2, p3, p4):
    """Skewness and excess kurtosis with their standard errors, from the sums of powers of the distances to the mean."""
    s2 = p2 / n
    g1 = p3 / n / s2 ** 1.5
    g2 = p4 / n / s2 ** 2 - 3
    G1 = np.sqrt(n * (n - 1)) / (n - 2) * g1
    G2 = (n - 1) / ((n - 2) * (n - 3)) * ((n + 1) * g2 + 6) if n > 3 else None
    ses = np.sqrt(6 * n * (n - 1) / ((n - 2) * (n + 1) * (n + 3)))
    sek = 2 * ses * np.sqrt((n * n - 1) / ((n - 3) * (n + 5))) if n > 3 else None
    return G1, ses, G2, sek


async def run(params, ctx, inputs=None):
    from scipy import stats
    from statsmodels.stats._lilliefors import get_lilliefors_table

    data = table(inputs, "stats.normality")
    names = columns(data, params.get("columns"), "columns", numeric=True)
    g = params.get("group") or ""
    if g:
        column(data, g, "group")
    groups = Levels()
    values = [ctx.store.key_table([NUMBER, NUMBER], ["sum"]) for _ in names]  # per column: by group and value, how many
    figures = [ctx.store.key_table([NUMBER], ["var"]) for _ in names]
    async for b in data:
        code = groups.codes(b[g]).astype(float) if g else np.zeros(b.num_rows)
        for c, vals, figs in zip(names, values, figures):
            x = numbers(b, c)
            ok = ~np.isnan(x) & (code >= 0)
            one = np.ones(int(ok.sum()))
            vals.add([code[ok], x[ok]], [one])
            figs.add([code[ok]], [one, x[ok], 0 * one])
    levels = sorted((lv, i) for lv, i in groups.place.items()) if g else [("", 0)]
    rows, qq = [], []
    for c, vals, figs in zip(names, values, figures):
        F = {}
        for (code,), (n, mean, ss) in figs.blocks():
            for i, a, m, s in zip(code.astype(int).tolist(), n.tolist(), mean.tolist(), ss.tolist()):
                F[i] = {"n": int(a), "mean": m, "sd": float(np.sqrt(s / (a - 1))) if a > 1 else 0.0, "powers": np.zeros(3), "D": 0.0, "low": np.inf, "high": -np.inf, "all": []}
        for i, x, n, before in parts_of(vals):
            f = F[i]
            f["low"], f["high"] = min(f["low"], x[0]), max(f["high"], x[-1])
            d = x - f["mean"]
            f["powers"] += [n @ d ** 2, n @ d ** 3, n @ d ** 4]
            if f["sd"] > 0 and f["high"] > f["low"]:  # Lilliefors: the largest distance between the steps and the normal curve
                run = before + np.cumsum(n)
                cdf = stats.norm.cdf(d / f["sd"])
                f["D"] = max(f["D"], float((run / f["n"] - cdf).max()), float((cdf - (run - n) / f["n"]).max()))
            if f["n"] <= 5000:
                f["all"].append(np.repeat(x, n.astype(int)))
        picks = {i: np.arange(0, f["n"], max(1, f["n"] // 400)) for i, f in F.items() if f["n"] >= 3}
        points = at_places(vals, picks)
        for lv, i in levels:
            f = F.get(i, {"n": 0})
            n = f["n"]
            if n < 3:
                rows.append([c, lv, n] + [None] * 10)
                continue
            with np.errstate(divide="ignore", invalid="ignore"):
                shape = _shape(n, *f["powers"])
            sw = stats.shapiro(np.concatenate(f["all"])) if n <= 5000 else None  # the test is not defined for more
            varies = f["high"] > f["low"] and n >= 4
            rows.append([c, lv, n, f["mean"], f["sd"], *shape, float(sw.statistic) if sw else None, float(sw.pvalue) if sw else None,
                         f["D"] if varies else None, float(get_lilliefors_table(dist="norm").prob(f["D"], n)) if varies else None])
            z = stats.norm.ppf((picks[i] + 1 - 0.375) / (n + 0.25)) * f["sd"] + f["mean"]
            qq += [[c, lv, float(a), float(b)] for a, b in zip(z, points[i])]
    tests = result([("column", STRING), ("group", STRING), ("n", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("skewness", NUMBER), ("se_skewness", NUMBER),
                    ("kurtosis", NUMBER), ("se_kurtosis", NUMBER), ("shapiro_W", NUMBER), ("shapiro_p", NUMBER), ("ks_D", NUMBER), ("ks_p", NUMBER)], rows)
    return {"tests": tests, "qq": result([("column", STRING), ("group", STRING), ("expected_normal", NUMBER), ("observed", NUMBER)], qq)}
