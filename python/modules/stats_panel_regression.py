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
"""stats.panel_regression — regression on panel data (entities × periods):
pooled OLS, fixed effects (entity, time or both), or random effects.

Kind combine. Fixed effects use the within transformation (each variable
minus its entity mean; for two-way effects the entity and period means are
removed alternately until stable, which also works for unbalanced panels);
the coefficients equal those of OLS with a dummy per entity (and period).
Random effects: Swamy–Arora feasible GLS, quasi-demeaning with
θ_i = 1 − √(σ²_e / (T_i σ²_u + σ²_e)). Standard errors: classical, or
clustered by entity (Liang & Zeger 1986, with the small-sample factor
G/(G−1)·(n−1)/(n−k)). With effects = random the Hausman test against fixed
effects is reported (both covariances with the within estimate of σ²_e).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, design, is_missing, label, numbers, result, table

EFFECTS = ("pooled", "entity", "time", "twoway", "random")


def demean(M, groups, iters=1000, tol=1e-10):
    """M minus its group means, for one or more groupings (alternating projections)."""
    M = M.copy()
    for _ in range(iters if len(groups) > 1 else 1):
        before = M.copy()
        for g, ng in groups:
            sums = np.zeros((ng, M.shape[1]))
            np.add.at(sums, g, M)
            cnt = np.bincount(g, minlength=ng)[:, None]
            M -= (sums / cnt)[g]
        if len(groups) == 1 or np.max(np.abs(M - before)) < tol:
            break
    return M


def ols(X, y):
    XtX_inv = np.linalg.pinv(X.T @ X)
    b = XtX_inv @ X.T @ y
    return b, y - X @ b, XtX_inv


def cluster_cov(X, e, XtX_inv, g, n_params):
    G = int(g.max()) + 1
    S = np.zeros((G, X.shape[1]))
    np.add.at(S, g, X * e[:, None])
    n = len(e)
    c = G / (G - 1) * (n - 1) / (n - n_params)
    return c * XtX_inv @ (S.T @ S) @ XtX_inv, G


def combine(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.panel_regression")
    dep = column(T, params.get("dependent"), "dependent", numeric=True)
    preds = columns(T, params.get("predictors"), "predictors")
    ent = column(T, params.get("entity"), "entity")
    tim = column(T, params.get("time"), "time")
    eff = params.get("effects", "entity")
    if eff not in EFFECTS:
        raise ValueError(f"effects must be one of {', '.join(EFFECTS)}")
    errors = params.get("errors", "clustered")
    if errors not in ("classical", "clustered"):
        raise ValueError("errors must be classical or clustered")
    X, names, keep = design(T, preds, constant=False)
    y = numbers(T, dep)
    ev = [None if is_missing(v) else label(v) for v in T[ent].tolist()]
    tv = [None if is_missing(v) else label(v) for v in T[tim].tolist()]
    keep &= ~np.isnan(y) & np.array([a is not None and b is not None for a, b in zip(ev, tv)])
    X, y = X[keep], y[keep]
    ev = [v for v, k in zip(ev, keep) if k]
    tv = [v for v, k in zip(tv, keep) if k]
    elev, g = np.unique(ev, return_inverse=True)
    tlev, h = np.unique(tv, return_inverse=True)
    n, k = X.shape
    N, P = len(elev), len(tlev)
    if len(set(zip(ev, tv))) < n:
        raise ValueError("entity and time: some entity has two rows for one period; aggregate first")
    if N < 2:
        raise ValueError("entity: at least two entities are needed")
    info = []
    if eff == "pooled" or eff == "random":
        Xc = np.column_stack([np.ones(n), X])
        b_p, e_p, inv_p = ols(Xc, y)
    if eff == "pooled":
        Xf, yf, b, e, inv, absorbed = np.column_stack([np.ones(n), X]), y, b_p, e_p, inv_p, 0
        names_out = ["(constant)", *names]
    elif eff in ("entity", "time", "twoway"):
        groups = ([(g, N)] if eff in ("entity", "twoway") else []) + ([(h, P)] if eff in ("time", "twoway") else [])
        Z = demean(np.column_stack([y, X]), groups)
        yf, Xf = Z[:, 0], Z[:, 1:]
        if np.any(np.abs(Xf).max(axis=0) < 1e-10):
            bad = [nm for nm, c in zip(names, np.abs(Xf).max(axis=0)) if c < 1e-10]
            raise ValueError(f"predictors: {', '.join(bad)} do not vary within an entity (or period), so fixed effects absorb them; use random effects or leave them out")
        b, e, inv = ols(Xf, yf)
        absorbed = (N if eff in ("entity", "twoway") else 0) + (P if eff in ("time", "twoway") else 0) - (1 if eff == "twoway" else 0)
        names_out = list(names)
    else:  # random effects, Swamy-Arora
        Zw = demean(np.column_stack([y, X]), [(g, N)])
        bw, ew, _ = ols(Zw[:, 1:], Zw[:, 0])
        s2e = float(ew @ ew) / (n - N - k)
        Ti = np.bincount(g, minlength=N).astype(float)
        ybar = np.bincount(g, weights=y, minlength=N) / Ti
        Xbar = np.column_stack([np.bincount(g, weights=X[:, j], minlength=N) for j in range(k)]) / Ti[:, None]
        Xb = np.column_stack([np.ones(N), Xbar])
        bb, eb, _ = ols(Xb, ybar)
        Tbar = N / np.sum(1 / Ti)  # harmonic mean of the periods per entity
        s2u = max(0.0, float(eb @ eb) / (N - k - 1) - s2e / Tbar)
        theta = 1 - np.sqrt(s2e / (Ti * s2u + s2e))
        th = theta[g]
        yf = y - th * ybar[g]
        Xf = np.column_stack([1 - th, X - th[:, None] * Xbar[g]])
        b, e, inv = ols(Xf, yf)
        absorbed = 0
        names_out = ["(constant)", *names]
        info += [("sigma_u", np.sqrt(s2u)), ("sigma_e", np.sqrt(s2e)), ("theta_mean", float(theta.mean())), ("rho", s2u / (s2u + s2e) if s2u + s2e else 0.0)]
    p = len(b)
    df = n - p - absorbed
    if errors == "clustered":
        V, G = cluster_cov(Xf, e, inv, g, p + absorbed if eff != "random" else p)
        dfr = G - 1
    else:
        V = inv * float(e @ e) / df
        dfr = df
    se = np.sqrt(np.diag(V))
    tval = b / se
    pval = 2 * stats.t.sf(np.abs(tval), dfr)
    q = stats.t.ppf(0.975, dfr)
    coef = [[nm, float(bi), float(s), float(t), float(pv), float(bi - q * s), float(bi + q * s)] for nm, bi, s, t, pv in zip(names_out, b, se, tval, pval)]
    ss_w = float(np.sum((yf - yf.mean()) ** 2)) if eff != "pooled" else float(np.sum((y - y.mean()) ** 2))
    r2 = 1 - float(e @ e) / ss_w if ss_w else float("nan")
    summary = [("observations", n), ("entities", N), ("periods", P), ("r_squared" + ("_within" if eff in ("entity", "time", "twoway") else ""), r2), ("residual_df", df)] + info
    if eff == "random":  # Hausman: fixed against random effects, on the slopes
        Zw = demean(np.column_stack([y, X]), [(g, N)])
        bf, efe, invf = ols(Zw[:, 1:], Zw[:, 0])
        s2 = float(efe @ efe) / (n - k - N)  # one sigma for both, so the difference stays positive definite
        Vf = invf * s2
        Vr = inv[1:, 1:] * s2
        d = bf - b[1:]
        Dv = Vf - Vr
        H = float(d @ np.linalg.pinv(Dv) @ d)
        summary += [("hausman_chi2", H), ("hausman_df", k), ("hausman_p", float(stats.chi2.sf(H, k)))]
    ctx.note(effects=eff, errors=errors)
    return {"coefficients": result([("term", STRING), ("B", NUMBER), ("se", NUMBER), ("t", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], coef),
            "summary": result([("statistic", STRING), ("value", NUMBER)], [[a, float(v)] for a, v in summary])}
