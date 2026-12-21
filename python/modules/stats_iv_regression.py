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
"""stats.iv_regression — two-stage least squares (2SLS) with instrumental
variables, and its diagnostics.

y = X β + u, where some columns of X (endogenous) are correlated with u.
Instruments Z (the exogenous predictors plus the excluded instruments) are
correlated with X but not with u. 2SLS: X̂ = Z (Z'Z)⁻¹ Z'X, β = (X̂'X)⁻¹ X̂'y;
residuals use X, not X̂. Diagnostics:
  - first stage per endogenous variable: the F-test of the excluded
    instruments and their partial R²; F below 10 signals weak instruments
    (Staiger & Stock 1997; Stock & Yogo 2005);
  - Sargan's test of overidentifying restrictions: n R² of the 2SLS
    residuals on Z, χ² with (instruments − endogenous) degrees of freedom;
  - Wu–Hausman test of endogeneity: the first-stage residuals added to the
    OLS regression (control function), F-test of their coefficients.
Errors: classical or robust (HC1)."""
import numpy as np

from econ_common import COEF_COLS, classical, coef_rows, hc1, ols, se_of
from qstudio.table import NUMBER, STRING
from stats_common import column, columns, design, numbers, result, table


def combine(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "Use instrumental variables")
    dep = column(T, params.get("dependent"), "dependent", numeric=True)
    endo = columns(T, params.get("endogenous"), "endogenous")
    inst = columns(T, params.get("instruments"), "instruments")
    exo = list(params.get("exogenous") or [])
    if set(endo) & set(inst) or set(endo) & set(exo) or set(inst) & set(exo):
        raise ValueError("a column can be only one of endogenous, instruments and exogenous")
    if len(inst) < len(endo):
        raise ValueError(f"{len(inst)} instruments for {len(endo)} endogenous variables: give at least as many instruments (the model is not identified)")
    errors = params.get("errors", "robust")
    if errors not in ("classical", "robust"):
        raise ValueError("errors must be classical or robust")
    W, wn, keep_w = design(T, exo) if exo else (np.ones((T.num_rows, 1)), ["(constant)"], np.ones(T.num_rows, dtype=bool))
    E, en, keep_e = design(T, endo, constant=False)
    Zx, zn, keep_z = design(T, inst, constant=False)
    y = numbers(T, dep)
    keep = keep_w & keep_e & keep_z & ~np.isnan(y)
    W, E, Zx, y = W[keep], E[keep], Zx[keep], y[keep]
    X = np.column_stack([W, E])
    Z = np.column_stack([W, Zx])
    names = wn + en
    n, k = X.shape
    if n <= Z.shape[1] + 1:
        raise ValueError(f"{n} complete rows: too few")
    PZ_inv = np.linalg.pinv(Z.T @ Z)
    Xh = Z @ (PZ_inv @ (Z.T @ X))
    inv = np.linalg.pinv(Xh.T @ X)
    b = inv @ Xh.T @ y
    e = y - X @ b
    if errors == "classical":
        V = inv * float(e @ e) / (n - k)
    else:
        A = np.linalg.pinv(Xh.T @ Xh)
        meat = (Xh * e[:, None]).T @ (Xh * e[:, None])
        V = A @ meat @ A * n / (n - k)
    coef = coef_rows(names, b, se_of(V), df=n - k)
    bo, eo, invo, _ = ols(X, y)
    Vo = classical(eo, invo, n, k) if errors == "classical" else hc1(X, eo, invo)
    coef_ols = coef_rows(names, bo, se_of(Vo), df=n - k)
    first, resid_fs = [], []
    for j, nm in enumerate(en):
        xj = E[:, j]
        bf, ef, invf, _ = ols(Z, xj)
        br, er, _, _ = ols(W, xj)
        q = Zx.shape[1]
        rss_u, rss_r = float(ef @ ef), float(er @ er)
        F = ((rss_r - rss_u) / q) / (rss_u / (n - Z.shape[1]))
        p = float(stats.f.sf(F, q, n - Z.shape[1]))
        first.append([nm, float(F), q, n - Z.shape[1], p, 1 - rss_u / rss_r if rss_r > 0 else None, "yes" if F < 10 else "no"])
        resid_fs.append(ef)
    tests = []
    over = Z.shape[1] - X.shape[1]
    if over > 0:
        bs, es, _, _ = ols(Z, e)
        r2 = 1 - float(es @ es) / float(((e - e.mean()) ** 2).sum())
        S = n * r2
        tests.append(["Sargan overidentification", float(S), over, None, float(stats.chi2.sf(S, over))])
    Xc = np.column_stack([X, np.column_stack(resid_fs)])
    bc, ec, _, _ = ols(Xc, y)
    rss_u, rss_r = float(ec @ ec), float(eo @ eo)
    m = len(en)
    F = ((rss_r - rss_u) / m) / (rss_u / (n - Xc.shape[1]))
    tests.append(["Wu-Hausman endogeneity", float(F), m, n - Xc.shape[1], float(stats.f.sf(F, m, n - Xc.shape[1]))])
    if hasattr(ctx, "note"):
        ctx.note(rows=n, endogenous=len(en), instruments=len(zn))
    return {
        "coefficients": result(COEF_COLS, coef),
        "ols": result(COEF_COLS, coef_ols),
        "first_stage": result([("endogenous", STRING), ("F", NUMBER), ("df1", NUMBER), ("df2", NUMBER), ("p", NUMBER), ("partial_r2", NUMBER), ("weak", STRING)], first),
        "tests": result([("test", STRING), ("statistic", NUMBER), ("df1", NUMBER), ("df2", NUMBER), ("p", NUMBER)], tests),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["n", n], ["coefficients", k], ["instruments_excluded", len(zn)], ["overidentifying_restrictions", over]]),
    }
