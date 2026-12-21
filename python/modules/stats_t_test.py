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
"""stats.t_test — difference in means: one-sample, independent or paired.

Kind `combine`. As SPSS: independent samples give two rows, equal variances
assumed (pooled) and not assumed (Welch), with Levene's test (centred on the
mean) on both. Cohen's d uses the pooled standard deviation (independent),
the standard deviation of the differences (paired) or of the values
(one-sample). Rows with a missing value are left out per test.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, label, numbers, result, table

TYPES = ("one_sample", "independent", "paired")
R_COLS = [("test", STRING), ("assumption", STRING), ("mean_difference", NUMBER), ("t", NUMBER), ("df", NUMBER), ("p", NUMBER),
          ("ci_low", NUMBER), ("ci_high", NUMBER), ("cohens_d", NUMBER), ("levene_F", NUMBER), ("levene_p", NUMBER)]
G_COLS = [("group", STRING), ("n", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("se", NUMBER)]


def _desc(name, x):
    n = len(x)
    sd = float(np.std(x, ddof=1)) if n > 1 else float("nan")
    return [name, n, float(np.mean(x)) if n else None, sd, sd / np.sqrt(n) if n > 1 else None]


def combine(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.t_test")
    kind = params.get("type", "independent")
    if kind not in TYPES:
        raise ValueError(f"type must be one of {', '.join(TYPES)}")
    v = column(T, params.get("value"), "value", numeric=True)
    conf = float(params.get("confidence", 0.95))
    q = lambda df: stats.t.ppf(0.5 + conf / 2, df)
    x = numbers(T, v)
    if kind == "one_sample":
        x = x[~np.isnan(x)]
        if len(x) < 2:
            raise ValueError("value: at least two rows with a number are needed")
        mu = float(params.get("test_value", 0))
        r = stats.ttest_1samp(x, mu)
        se = np.std(x, ddof=1) / np.sqrt(len(x))
        d = float(np.mean(x) - mu)
        rows = [[f"{v} against {label(mu)}", "", d, r.statistic, len(x) - 1, r.pvalue, d - q(len(x) - 1) * se, d + q(len(x) - 1) * se, d / np.std(x, ddof=1), None, None]]
        return {"result": result(R_COLS, rows), "groups": result(G_COLS, [_desc(v, x)])}
    if kind == "paired":
        s = column(T, params.get("second"), "second", numeric=True)
        y = numbers(T, s)
        ok = ~np.isnan(x) & ~np.isnan(y)
        x, y = x[ok], y[ok]
        if len(x) < 2:
            raise ValueError("value and second: at least two rows with both numbers are needed")
        r = stats.ttest_rel(x, y)
        dd = x - y
        se = np.std(dd, ddof=1) / np.sqrt(len(dd))
        m = float(np.mean(dd))
        rows = [[f"{v} - {s}", "paired", m, r.statistic, len(dd) - 1, r.pvalue, m - q(len(dd) - 1) * se, m + q(len(dd) - 1) * se, m / np.std(dd, ddof=1), None, None]]
        return {"result": result(R_COLS, rows), "groups": result(G_COLS, [_desc(v, x), _desc(s, y), _desc(f"{v} - {s}", dd)])}
    g = column(T, params.get("group"), "group")
    gl = [None if (gv is None or (isinstance(gv, float) and gv != gv)) else label(gv) for gv in T[g].tolist()]
    want = [label(a) for a in params.get("groups") or []]
    present = sorted({a for a in gl if a is not None})
    if not want:
        if len(present) != 2:
            raise ValueError(f"group: '{g}' has {len(present)} values ({', '.join(present[:8])}); choose the two to compare in groups")
        want = present
    if len(want) != 2:
        raise ValueError("groups: name exactly two values")
    for a in want:
        if a not in present:
            raise ValueError(f"groups: '{a}' is not a value of '{g}'. Values: {', '.join(present[:12])}")
    a = np.array([xi for xi, gi in zip(x, gl) if gi == want[0] and not np.isnan(xi)])
    b = np.array([xi for xi, gi in zip(x, gl) if gi == want[1] and not np.isnan(xi)])
    if len(a) < 2 or len(b) < 2:
        raise ValueError("each group needs at least two rows with a number")
    lev = stats.levene(a, b, center="mean")
    na, nb = len(a), len(b)
    va, vb = np.var(a, ddof=1), np.var(b, ddof=1)
    diff = float(np.mean(a) - np.mean(b))
    sp = np.sqrt(((na - 1) * va + (nb - 1) * vb) / (na + nb - 2))
    d = diff / sp
    pooled = stats.ttest_ind(a, b, equal_var=True)
    se_p = sp * np.sqrt(1 / na + 1 / nb)
    welch = stats.ttest_ind(a, b, equal_var=False)
    se_w = np.sqrt(va / na + vb / nb)
    df_w = (va / na + vb / nb) ** 2 / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1))
    name = f"{v}: {want[0]} - {want[1]}"
    rows = [[name, "equal variances assumed", diff, pooled.statistic, na + nb - 2, pooled.pvalue, diff - q(na + nb - 2) * se_p, diff + q(na + nb - 2) * se_p, d, lev.statistic, lev.pvalue],
            [name, "equal variances not assumed", diff, welch.statistic, df_w, welch.pvalue, diff - q(df_w) * se_w, diff + q(df_w) * se_w, d, None, None]]
    return {"result": result(R_COLS, rows), "groups": result(G_COLS, [_desc(want[0], a), _desc(want[1], b)])}
