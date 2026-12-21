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

Kind `combine`. As SPSS Explore: skewness and kurtosis are the bias-adjusted
G1 and G2 (excess kurtosis) with their standard errors; Shapiro-Wilk from
SciPy; Kolmogorov-Smirnov with the Lilliefors correction (mean and sd taken
from the data) from statsmodels. The Q-Q points use Blom's plotting
positions, (i - 3/8) / (n + 1/4).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, is_missing, label, numbers, result, table


def _moments(x):
    n = len(x)
    m = x.mean()
    s2 = ((x - m) ** 2).sum() / n
    g1 = ((x - m) ** 3).sum() / n / s2 ** 1.5
    g2 = ((x - m) ** 4).sum() / n / s2 ** 2 - 3
    G1 = np.sqrt(n * (n - 1)) / (n - 2) * g1 if n > 2 else None
    G2 = (n - 1) / ((n - 2) * (n - 3)) * ((n + 1) * g2 + 6) if n > 3 else None
    ses = np.sqrt(6 * n * (n - 1) / ((n - 2) * (n + 1) * (n + 3))) if n > 2 else None
    sek = 2 * ses * np.sqrt((n * n - 1) / ((n - 3) * (n + 5))) if n > 3 else None
    return G1, ses, G2, sek


def combine(params, ctx, inputs=None):
    from scipy import stats
    from statsmodels.stats.diagnostic import lilliefors

    T = table(inputs, "stats.normality")
    names = columns(T, params.get("columns"), "columns", numeric=True)
    g = params.get("group") or ""
    if g:
        column(T, g, "group")
        gl = [None if is_missing(a) else label(a) for a in T[g].tolist()]
        groups = [(lv, np.array([a == lv for a in gl])) for lv in sorted({a for a in gl if a is not None})]
    else:
        groups = [("", np.ones(T.num_rows, dtype=bool))]
    rows, qq = [], []
    for c in names:
        x_all = numbers(T, c)
        for lv, mask in groups:
            x = x_all[mask & ~np.isnan(x_all)]
            n = len(x)
            if n < 3:
                rows.append([c, lv, n] + [None] * 10)
                continue
            G1, ses, G2, sek = _moments(x)
            sw = stats.shapiro(x) if n <= 5000 else None
            if np.std(x) > 0 and n >= 4:
                D, pks = lilliefors(x, dist="norm", pvalmethod="table")
            else:
                D, pks = None, None
            rows.append([c, lv, n, float(x.mean()), float(x.std(ddof=1)), G1, ses, G2, sek,
                         float(sw.statistic) if sw else None, float(sw.pvalue) if sw else None, D, pks])
            xs = np.sort(x)
            pos = (np.arange(1, n + 1) - 0.375) / (n + 0.25)
            z = stats.norm.ppf(pos) * xs.std(ddof=1) + xs.mean()
            step = max(1, n // 400)
            for i in range(0, n, step):
                qq.append([c, lv, float(z[i]), float(xs[i])])
    tests = result([("column", STRING), ("group", STRING), ("n", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("skewness", NUMBER), ("se_skewness", NUMBER),
                    ("kurtosis", NUMBER), ("se_kurtosis", NUMBER), ("shapiro_W", NUMBER), ("shapiro_p", NUMBER), ("ks_D", NUMBER), ("ks_p", NUMBER)], rows)
    return {"tests": tests, "qq": result([("column", STRING), ("group", STRING), ("expected_normal", NUMBER), ("observed", NUMBER)], qq)}
