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
"""stats.mixed_model — multilevel (mixed effects) linear regression: people
in schools, years in regions.

Kind combine. statsmodels MixedLM: y = Xβ + Z u + e with a random intercept
per group and optional random slopes, fitted by REML (default) or maximum
likelihood. Reports the fixed effects, the variance components, the
intraclass correlation ICC = σ²_u / (σ²_u + σ²_e) of the intercept-only
part, and each group's estimated deviation (the BLUPs). With a random
intercept only, the step also fits ordinary least squares and reports how
much it understates the standard errors (the design effect).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, design, is_missing, label, numbers, result, table


def combine(params, ctx, inputs=None):
    import statsmodels.api as sm
    from scipy import stats

    T = table(inputs, "stats.mixed_model")
    dep = column(T, params.get("dependent"), "dependent", numeric=True)
    fixed = list(params.get("fixed") or [])
    gc = column(T, params.get("group"), "group")
    slopes = list(params.get("random_slopes") or [])
    for s in slopes:
        if s not in fixed:
            raise ValueError(f"random slopes: '{s}' must also be a fixed predictor")
    reml = bool(params.get("reml", True))
    X, names, keep = design(T, fixed, constant=True)
    y = numbers(T, dep)
    gv = [None if is_missing(v) else label(v) for v in T[gc].tolist()]
    keep &= ~np.isnan(y) & np.array([v is not None for v in gv])
    X, y = X[keep], y[keep]
    g = np.array([v for v, k in zip(gv, keep) if k], dtype=object)
    levels = sorted(set(g))
    if len(levels) < 3:
        raise ValueError("group: at least three groups are needed for a random effect")
    Z = np.column_stack([np.ones(len(y))] + [X[:, names.index(s)] for s in slopes]) if slopes else np.ones((len(y), 1))
    model = sm.MixedLM(y, X, groups=g, exog_re=Z)
    m = None
    for method in ("bfgs", "lbfgs", "powell"):  # the first that converges without a numerical error
        try:
            m = model.fit(reml=reml, method=[method])
            if m.converged:
                break
        except (np.linalg.LinAlgError, ValueError):
            continue
    if m is None:
        raise ValueError("the mixed model did not converge; try fewer random slopes or check for groups with one row")
    q = stats.norm.ppf(0.975)
    fe = []
    for i, nm in enumerate(names):
        b, se = float(m.fe_params[i]), float(m.bse_fe[i])
        fe.append([nm, b, se, b / se, float(2 * stats.norm.sf(abs(b / se))), b - q * se, b + q * se])
    re_names = ["(intercept)"] + slopes
    cov = np.asarray(m.cov_re)
    s2e = float(m.scale)
    comps = [[f"group: {re_names[i]}", float(cov[i, i]), math.sqrt(max(0.0, float(cov[i, i])))] for i in range(len(re_names))]
    for i in range(len(re_names)):
        for j in range(i + 1, len(re_names)):
            d = math.sqrt(cov[i, i] * cov[j, j])
            comps.append([f"correlation {re_names[i]}, {re_names[j]}", float(cov[i, j] / d) if d > 0 else None, None])
    comps.append(["residual", s2e, math.sqrt(s2e)])
    icc = float(cov[0, 0] / (cov[0, 0] + s2e)) if cov[0, 0] + s2e > 0 else None
    blups = [[str(k), *[float(v) for v in np.atleast_1d(np.asarray(m.random_effects[k]))], int(np.sum(g == k))] for k in levels]
    summ = [["observations", len(y)], ["groups", len(levels)], ["icc", icc], ["log_likelihood", float(m.llf)], ["method", None]]
    summ[-1] = ["reml", 1.0 if reml else 0.0]
    if not slopes:
        ols = sm.OLS(y, X).fit()
        for i, nm in enumerate(names[1:], 1):
            summ.append([f"ols_se_ratio {nm}", float(ols.bse[i] / m.bse_fe[i])])
        sizes = np.array([np.sum(g == k) for k in levels])
        mbar = float(np.sum(sizes ** 2) / np.sum(sizes))
        summ.append(["design_effect", 1 + (mbar - 1) * icc if icc is not None else None])
    ctx.note(groups=len(levels), observations=int(len(y)))
    return {"fixed": result([("term", STRING), ("B", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], fe),
            "variance": result([("component", STRING), ("variance", NUMBER), ("sd", NUMBER)], comps),
            "groups": result([("group", STRING)] + [(f"u_{r.strip('()')}", NUMBER) for r in re_names] + [("n", NUMBER)], blups),
            "summary": result([("statistic", STRING), ("value", NUMBER)], summ)}
