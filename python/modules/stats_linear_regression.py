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
"""stats.linear_regression — ordinary (or weighted) least squares.

Kind `combine`. Fitted with statsmodels OLS, or WLS with a weight. The
coefficients table is SPSS's Coefficients table: B, standard error, t, p,
the confidence interval, the standardised beta (B x sd(x) / sd(y)) and the
VIF. Robust errors (HC0-HC3), clustered errors (one or two ways) or HAC
(Newey-West) change the standard errors, not the coefficients. The F test
and R² are always the ordinary ones. Text predictors and those in
categorical become dummy variables against a reference group.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, result, stat_table, table
from stats_models import COEF_COLS, coef_rows, outcome_numbers, prepare


def combine(params, ctx, inputs=None):
    import statsmodels.api as sm
    from statsmodels.stats.outliers_influence import variance_inflation_factor
    from statsmodels.stats.stattools import durbin_watson

    T = table(inputs, "stats.linear_regression")
    dep = column(T, params.get("dependent"), "dependent", numeric=True)
    if dep in (params.get("predictors") or []):
        raise ValueError("predictors: the dependent column cannot also be a predictor")
    d = prepare(T, params, "stats.linear_regression", outcome_numbers(T, dep, "dependent"))
    y, X, w = d["y"], d["X"], d["w"]
    weighted = not np.allclose(w, 1)
    model = sm.WLS(y, X, weights=w) if weighted else sm.OLS(y, X)
    res = model.fit(**d["fit_kw"])
    plain = model.fit() if d["fit_kw"] else res
    conf = float(params.get("confidence", 0.95))
    rows = coef_rows(res, d["names"], conf)
    sy = np.sqrt(np.cov(y, aweights=w)) if weighted else y.std(ddof=1)
    for i, r in enumerate(rows):
        if r[0] == "(constant)":
            r += [None, None]
            continue
        sx = np.sqrt(np.cov(X[:, i], aweights=w)) if weighted else X[:, i].std(ddof=1)
        vif = float(variance_inflation_factor(X, i)) if X.shape[1] > 2 else 1.0
        r += [r[1] * sx / sy, vif]
    coefs = result(COEF_COLS[:3] + [("t", NUMBER)] + COEF_COLS[4:] + [("beta", NUMBER), ("vif", NUMBER)], rows)
    fit = stat_table([
        ("R", float(np.sqrt(max(plain.rsquared, 0)))), ("R²", plain.rsquared), ("adjusted R²", plain.rsquared_adj),
        ("standard error of the estimate", float(np.sqrt(plain.mse_resid))),
        ("F", plain.fvalue), ("df model", plain.df_model), ("df residual", plain.df_resid), ("p (F)", plain.f_pvalue),
        ("n", float(len(y))), ("rows left out", float(T.num_rows - len(y))), ("AIC", plain.aic), ("BIC", plain.bic),
        ("Durbin-Watson", float(durbin_watson(plain.resid))), ("standard errors: " + d["errors"], None)])
    idx = np.nonzero(d["keep"])[0]
    fitted = plain.fittedvalues
    resid = y - fitted
    zres = resid / np.sqrt(plain.mse_resid)
    resids = result([("row", NUMBER), ("observed", NUMBER), ("fitted", NUMBER), ("residual", NUMBER), ("standardised_residual", NUMBER)],
                    [[int(i) + 1, float(a), float(b), float(c), float(e)] for i, a, b, c, e in zip(idx, y, fitted, resid, zres)])
    return {"coefficients": coefs, "fit": fit, "residuals": resids}
