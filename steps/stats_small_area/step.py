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
"""stats.small_area — model-based estimates for regions with few
observations: the Fay–Herriot area-level model (Fay & Herriot 1979).

Kind combine. Each row is a region with a direct survey estimate y_i, its
sampling variance ψ_i (known, from the survey) and auxiliary figures x_i
(from a register or census). Model: y_i = x_i'β + u_i + e_i, u_i ~ N(0, σ²_u),
e_i ~ N(0, ψ_i). σ²_u by REML (Fisher scoring, Rao & Molina 2015 §6.1.2) or
the Prasad–Rao moment estimator; β by weighted least squares. The EBLUP
θ̃_i = γ_i y_i + (1 − γ_i) x_i'β, γ_i = σ²_u / (σ²_u + ψ_i): regions with a
precise direct estimate keep it, noisy ones borrow strength from the model.
MSE by Prasad & Rao (1990): g1 + g2 + 2 g3 (REML).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, design, label, numbers, result, table


def wls(X, y, w):
    XtW = X.T * w
    A = np.linalg.pinv(XtW @ X)
    return A @ XtW @ y, A


def reml(X, y, psi, iters=100):
    s2 = max(0.0, float(np.var(y, ddof=1) - psi.mean()))
    for _ in range(iters):
        V = s2 + psi
        Vi = 1 / V
        XtVi = X.T * Vi
        A = np.linalg.pinv(XtVi @ X)
        P = np.diag(Vi) - (XtVi.T @ A @ XtVi)
        Py = P @ y
        score = -0.5 * np.trace(P) + 0.5 * float(Py @ Py)
        info = 0.5 * np.trace(P @ P)
        new = max(0.0, s2 + score / info)
        if abs(new - s2) < 1e-10 * max(1.0, s2):
            s2 = new
            break
        s2 = new
    return s2


def prasad_rao(X, y, psi):
    m, p = X.shape
    b = np.linalg.lstsq(X, y, rcond=None)[0]
    e = y - X @ b
    H = X @ np.linalg.pinv(X.T @ X) @ X.T
    return max(0.0, float((e @ e - np.sum(psi * (1 - np.diag(H)))) / (m - p)))


def combine(params, ctx, inputs=None):
    T = table(inputs, "stats.small_area")
    yc = column(T, params.get("direct"), "direct estimates", numeric=True)
    vc = column(T, params.get("variance"), "variances", numeric=True)
    rc = column(T, params.get("region"), "region")
    aux = list(params.get("auxiliary") or [])
    X, names, keep = design(T, aux, constant=True)
    y, psi = numbers(T, yc), numbers(T, vc)
    keep &= ~np.isnan(y) & ~np.isnan(psi)
    if np.any(psi[keep] <= 0):
        raise ValueError("variances: the sampling variance of every direct estimate must be above 0")
    X, y, psi = X[keep], y[keep], psi[keep]
    regions = [label(v) for v, k in zip(T[rc].tolist(), keep) if k]
    m, p = X.shape
    if m <= p + 2:
        raise ValueError(f"{m} regions is too few for {p - 1} auxiliary variables")
    method = params.get("method", "reml")
    if method not in ("reml", "prasad_rao"):
        raise ValueError("method must be reml or prasad_rao")
    s2 = reml(X, y, psi) if method == "reml" else prasad_rao(X, y, psi)
    V = s2 + psi
    beta, A = wls(X, y, 1 / V)
    gamma = s2 / V
    synth = X @ beta
    eblup = gamma * y + (1 - gamma) * synth
    # Prasad-Rao MSE
    g1 = gamma * psi
    g2 = np.array([(1 - gamma[i]) ** 2 * float(X[i] @ A @ X[i]) for i in range(m)])
    var_s2 = 2 / np.sum(1 / V ** 2) if method == "reml" else 2 / m ** 2 * np.sum(V ** 2)
    g3 = psi ** 2 / V ** 3 * var_s2
    mse = g1 + g2 + 2 * g3
    out = [[r, float(y[i]), float(math.sqrt(psi[i])), float(eblup[i]), float(math.sqrt(mse[i])), float(gamma[i]), float(synth[i]), float(math.sqrt(psi[i]) / abs(y[i])) if y[i] else None, float(math.sqrt(mse[i]) / abs(eblup[i])) if eblup[i] else None]
           for i, r in enumerate(regions)]
    from scipy import stats

    se_b = np.sqrt(np.diag(A))
    coef = [[nm, float(b), float(s), float(b / s), float(2 * stats.norm.sf(abs(b / s)))] for nm, b, s in zip(names, beta, se_b)]
    summ = [["regions", m], ["sigma2_u", s2], ["mean_gamma", float(gamma.mean())], ["mean_cv_direct", float(np.nanmean([r[7] for r in out if r[7] is not None]))],
            ["mean_cv_model", float(np.nanmean([r[8] for r in out if r[8] is not None]))]]
    ctx.note(regions=m, method=method)
    return {"estimates": result([("region", STRING), ("direct", NUMBER), ("direct_se", NUMBER), ("estimate", NUMBER), ("rmse", NUMBER), ("gamma", NUMBER), ("synthetic", NUMBER), ("cv_direct", NUMBER), ("cv_model", NUMBER)], out),
            "coefficients": result([("term", STRING), ("B", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER)], coef),
            "summary": result([("statistic", STRING), ("value", NUMBER)], summ)}
