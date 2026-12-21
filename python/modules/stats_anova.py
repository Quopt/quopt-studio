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
"""stats.anova — one-way and two-way analysis of variance with post-hoc tests.

Kind `combine`. The model is fitted with statsmodels (OLS on the factors).
Two factors use sum-to-zero coding and Type III sums of squares, as SPSS
GLM Univariate does, so unequal group sizes give the same table as SPSS.
Post-hoc comparisons use the error mean square of the model: Tukey (the
Tukey-Kramer form for unequal sizes, from the studentized range) or
Bonferroni (t-tests, p times the number of pairs). Rows with a missing
value or a missing group are left out.
"""
import itertools

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, is_missing, label, numbers, result, table


def combine(params, ctx, inputs=None):
    import pandas as pd
    import statsmodels.api as sm
    import statsmodels.formula.api as smf
    from scipy import stats

    T = table(inputs, "stats.anova")
    v = column(T, params.get("value"), "value", numeric=True)
    fac = columns(T, params.get("factors"), "factors")
    if len(fac) > 2:
        raise ValueError("factors: one or two columns (more factors come with the general linear model)")
    if v in fac:
        raise ValueError("value cannot also be a factor")
    y = numbers(T, v)
    labs = {f: [None if is_missing(x) else label(x) for x in T[f].tolist()] for f in fac}
    ok = ~np.isnan(y) & np.all([[l is not None for l in labs[f]] for f in fac], axis=0)
    df = pd.DataFrame({"y": y[ok], **{f"f{i}": np.array(labs[f], dtype=object)[ok] for i, f in enumerate(fac)}})
    for i, f in enumerate(fac):
        if df[f"f{i}"].nunique() < 2:
            raise ValueError(f"factors: '{f}' has fewer than two groups with a value")
    terms = [f"C(f{i}, Sum)" for i in range(len(fac))]
    formula = "y ~ " + (" * ".join(terms) if len(fac) == 2 and params.get("interaction", True) else " + ".join(terms))
    fit = smf.ols(formula, data=df).fit()
    tab = sm.stats.anova_lm(fit, typ=3 if len(fac) == 2 else 1)
    names = {f"C(f{i}, Sum)": f for i, f in enumerate(fac)}
    names[f"{terms[0]}:{terms[1]}" if len(fac) == 2 else ""] = " × ".join(fac)
    ss_err = float(tab.loc["Residual", "sum_sq"])
    rows = []
    for src, r in tab.iterrows():
        if src == "Intercept":
            continue
        ss, dfe = float(r["sum_sq"]), float(r["df"])
        name = "Error" if src == "Residual" else names.get(src, src)
        if src == "Residual":
            rows.append([name, ss, dfe, ss / dfe, None, None, None])
        else:
            rows.append([name, ss, dfe, ss / dfe, float(r["F"]), float(r["PR(>F)"]), ss / (ss + ss_err)])
    rows.append(["Total (corrected)", float(((df.y - df.y.mean()) ** 2).sum()), len(df) - 1, None, None, None, None])
    anova = result([("source", STRING), ("sum_sq", NUMBER), ("df", NUMBER), ("mean_sq", NUMBER), ("F", NUMBER), ("p", NUMBER), ("partial_eta_sq", NUMBER)], rows)

    mrows = []
    keys = [[f"f{i}"] for i in range(len(fac))] + ([[f"f0", f"f1"]] if len(fac) == 2 else [])
    for k in keys:
        for g, s in df.groupby(k, sort=True):
            g = g if isinstance(g, tuple) else (g,)
            mrows.append([" × ".join(fac[int(c[1])] for c in k), " × ".join(map(str, g)), len(s), float(s.y.mean()), float(s.y.std(ddof=1)) if len(s) > 1 else None])
    means = result([("factor", STRING), ("group", STRING), ("n", NUMBER), ("mean", NUMBER), ("sd", NUMBER)], mrows)

    how = params.get("posthoc", "tukey")
    prow = []
    if how != "none":
        mse, dfe = fit.mse_resid, fit.df_resid
        for i, f in enumerate(fac):
            grp = df.groupby(f"f{i}").y
            m, n = grp.mean(), grp.count()
            lv = list(m.index)
            pairs = list(itertools.combinations(lv, 2))
            for a, b in pairs:
                diff = float(m[a] - m[b])
                se = float(np.sqrt(mse * (1 / n[a] + 1 / n[b])))
                if how == "tukey":
                    qv = abs(diff) / se * np.sqrt(2)
                    p = float(stats.studentized_range.sf(qv, len(lv), dfe))
                    half = float(stats.studentized_range.ppf(0.95, len(lv), dfe)) / np.sqrt(2) * se
                else:
                    p = min(1.0, float(2 * stats.t.sf(abs(diff) / se, dfe)) * len(pairs))
                    half = float(stats.t.ppf(1 - 0.025 / len(pairs), dfe)) * se
                prow.append([f, how, a, b, diff, se, p, diff - half, diff + half])
    post = result([("factor", STRING), ("method", STRING), ("group_a", STRING), ("group_b", STRING), ("difference", NUMBER), ("se", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], prow)
    return {"anova": anova, "means": means, "posthoc": post}
