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
"""stats.quantile_regression — effects on the median or other quantiles of the
outcome instead of its mean (Koenker & Bassett 1978), with statsmodels'
QuantReg (BSD-3): the check function ρ_τ(u) = u(τ − 1{u < 0}) is minimised
by iteratively reweighted least squares; standard errors from the sandwich
with a kernel estimate of the density at the quantile (Powell 1991). The
OLS fit is given alongside, and a test of equal slopes across quantiles."""
import math

import numpy as np

from econ_common import COEF_COLS, coef_rows
from qstudio.table import NUMBER, STRING
from stats_common import column, columns, design, numbers, result, table


def combine(params, ctx, inputs=None):
    import statsmodels.api as sm

    T = table(inputs, "Run quantile regression")
    dep = column(T, params.get("dependent"), "dependent", numeric=True)
    preds = columns(T, params.get("predictors"), "predictors")
    qs = params.get("quantiles") or [0.1, 0.25, 0.5, 0.75, 0.9]
    if isinstance(qs, str):
        qs = [float(x) for x in qs.replace(";", ",").split(",") if x.strip()]
    qs = sorted({float(q) for q in qs})
    if not qs or any(not 0 < q < 1 for q in qs):
        raise ValueError("quantiles: give numbers between 0 and 1, such as 0.1, 0.5, 0.9")
    X, names, keep = design(T, preds, categorical=params.get("categorical") or [])
    y = numbers(T, dep)
    keep &= ~np.isnan(y)
    X, y = X[keep], y[keep]
    n, k = X.shape
    if n <= k + 1:
        raise ValueError(f"{n} complete rows for {k} coefficients: too few")
    rows, summ = [], []
    fits = {}
    for q in qs:
        r = sm.QuantReg(y, X).fit(q=q, max_iter=5000)
        fits[q] = r
        rows += coef_rows(names, r.params, r.bse, df=n - k, prefix=(q,))
        summ.append([q, float(r.prsquared), n])
    o = sm.OLS(y, X).fit()
    ols_rows = coef_rows(names, o.params, o.bse, df=n - k)
    # Equal slopes across the lowest and highest quantile (bootstrap-free Wald with independent fits: conservative).
    tests = []
    if len(qs) > 1:
        from scipy import stats

        lo, hi = fits[qs[0]], fits[qs[-1]]
        for j, nm in enumerate(names):
            if nm == "(constant)":
                continue
            d = hi.params[j] - lo.params[j]
            s = math.sqrt(hi.bse[j] ** 2 + lo.bse[j] ** 2)
            z = d / s if s > 0 else math.nan
            tests.append([nm, qs[0], qs[-1], float(d), float(z), float(2 * stats.norm.sf(abs(z))) if s > 0 else None])
    if hasattr(ctx, "note"):
        ctx.note(quantiles=len(qs), rows=n)
    return {
        "coefficients": result([("quantile", NUMBER)] + COEF_COLS, rows),
        "ols": result(COEF_COLS, ols_rows),
        "slopes_differ": result([("term", STRING), ("quantile_low", NUMBER), ("quantile_high", NUMBER), ("difference", NUMBER), ("z", NUMBER), ("p", NUMBER)], tests),
        "summary": result([("quantile", NUMBER), ("pseudo_r2", NUMBER), ("n", NUMBER)], summ),
    }
