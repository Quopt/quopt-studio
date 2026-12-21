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
"""stats.heckman — Heckman's (1979) two-step correction for sample selection.

The outcome (a wage) is seen only for rows where selected = 1 (people who
work). Step 1: a probit for being selected on Z, with statsmodels (BSD-3).
Step 2: OLS of the outcome on X plus the inverse Mills ratio
λ = φ(Zγ) / Φ(Zγ) among the selected rows. The coefficient of λ is ρσ; a
clearly non-zero one means selection biases ordinary regression. Standard
errors are corrected for the estimated λ (Heckman 1979; Greene 2018, §19.5):
V = σ² (X*'X*)⁻¹ [X*'(I − ρ²Δ)X* + ρ² (X*'ΔZ) V_γ (Z'ΔX*)] (X*'X*)⁻¹ with
δ = λ(λ + Zγ), Δ = diag(δ), σ² = e'e/n + δ̄ β_λ².
The selection equation should contain at least one variable that is not in
the outcome equation (an exclusion restriction); without it the correction
rests on the shape of the normal curve alone."""
import math

import numpy as np

from econ_common import COEF_COLS, classical, coef_rows, ols, se_of
from qstudio.table import NUMBER, STRING
from stats_common import column, columns, design, numbers, result, table


def combine(params, ctx, inputs=None):
    import statsmodels.api as sm
    from scipy import stats

    T = table(inputs, "Correct for selection")
    yc = column(T, params.get("outcome"), "outcome", numeric=True)
    xs = columns(T, params.get("predictors"), "predictors")
    sc = column(T, params.get("selected"), "selected", numeric=True)
    zs = list(params.get("selection_predictors") or [])
    if not zs:
        zs = list(xs)
    columns(T, zs, "selection_predictors")
    X, xn, kx = design(T, xs)
    Z, zn, kz = design(T, zs)
    s = numbers(T, sc)
    y = numbers(T, yc)
    keep = kz & ~np.isnan(s)
    if set(np.unique(s[keep])) - {0.0, 1.0}:
        raise ValueError("selected must be 1 (outcome observed) or 0 (not observed)")
    Zk, sk = Z[keep], s[keep]
    pr = sm.Probit(sk, Zk).fit(disp=0, maxiter=200)
    g, Vg = pr.params, pr.cov_params()
    zg_all = Z @ g
    sel = keep & (s == 1) & kx & ~np.isnan(y)
    if sel.sum() <= X.shape[1] + 2:
        raise ValueError("too few selected rows with an outcome")
    zg = zg_all[sel]
    lam = stats.norm.pdf(zg) / np.clip(stats.norm.cdf(zg), 1e-300, None)
    Xs = np.column_stack([X[sel], lam])
    ys = y[sel]
    b, e, inv, _ = ols(Xs, ys)
    n = len(ys)
    delta = lam * (lam + zg)
    bl = b[-1]
    s2 = float(e @ e) / n + float(delta.mean()) * bl ** 2
    sigma = math.sqrt(s2)
    rho = max(min(bl / sigma, 1.0), -1.0)
    Zs = Z[sel]
    XtDX = (Xs * (1 - rho ** 2 * delta)[:, None]).T @ Xs
    XtDZ = (Xs * delta[:, None]).T @ Zs
    Q = rho ** 2 * XtDZ @ Vg @ XtDZ.T
    V = s2 * inv @ (XtDX + Q) @ inv
    names = xn + ["inverse Mills ratio (lambda)"]
    coef = coef_rows(names, b, se_of(V))
    bo, eo, invo, _ = ols(X[sel], ys)
    naive = coef_rows(xn, bo, se_of(classical(eo, invo, n, X.shape[1])), df=n - X.shape[1])
    selc = coef_rows(zn, g, se_of(np.asarray(Vg)))
    excl = sorted(set(zs) - set(xs))
    if hasattr(ctx, "note"):
        ctx.note(selected=n, rows=int(keep.sum()), exclusion=len(excl))
    lam_se = float(se_of(V)[-1])
    return {
        "outcome": result(COEF_COLS, coef),
        "selection": result(COEF_COLS, selc),
        "naive_ols": result(COEF_COLS, naive),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["rows", int(keep.sum())], ["selected", n], ["rho", rho], ["sigma", sigma], ["lambda", float(bl)],
                                                                        ["lambda_p", float(2 * stats.norm.sf(abs(bl / lam_se))) if lam_se > 0 else None], ["exclusion_restrictions", len(excl)],
                                                                        ["probit_pseudo_r2", float(pr.prsquared)]]),
    }
