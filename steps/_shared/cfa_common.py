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
"""Shared by psy.cfa and psy.invariance: a multi-group confirmatory factor
analysis engine with maximum likelihood, built from the published model
(Jöreskog 1969, 1971; Bollen 1989). lavaan, the usual tool, is GPL.

Per group g: Σ_g = Λ_g Φ_g Λ_g' + Θ_g and, with a mean structure,
μ_g = τ_g + Λ_g α_g. Fit function (normal likelihood, S with divisor N):
F = Σ_g (N_g / N) [log|Σ_g| + tr(S_g Σ_g⁻¹) − log|S_g| − p + (m_g − μ_g)' Σ_g⁻¹ (m_g − μ_g)],
χ² = N F. Every matrix entry is either fixed or a parameter; equal entries
across groups share one parameter (that is how invariance levels are
built). Gradients are analytic; standard errors come from the inverse of
the information (N/2 times the numerical Hessian of F).
"""
import math

import numpy as np

FIX = -1


class Spec:
    """Index arrays per group: L[g] (p×k), P[g] (k×k), T[g] (p×p), tau[g] (p), al[g] (k);
    entry >= 0 is a parameter index, FIX means fixed to the value in the matching V array."""

    def __init__(self, G, p, k, means):
        self.G, self.p, self.k, self.means = G, p, k, means
        self.L = [np.full((p, k), FIX) for _ in range(G)]
        self.P = [np.full((k, k), FIX) for _ in range(G)]
        self.T = [np.full((p, p), FIX) for _ in range(G)]
        self.tau = [np.full(p, FIX) for _ in range(G)]
        self.al = [np.full(k, FIX) for _ in range(G)]
        self.Lv = [np.zeros((p, k)) for _ in range(G)]
        self.Pv = [np.eye(k) for _ in range(G)]
        self.Tv = [np.zeros((p, p)) for _ in range(G)]
        self.tauv = [np.zeros(p) for _ in range(G)]
        self.alv = [np.zeros(k) for _ in range(G)]
        self.n = 0
        self.names = []

    def new(self, name):
        self.names.append(name)
        self.n += 1
        return self.n - 1

    def mats(self, th, g):
        def fill(idx, val):
            M = val.copy()
            m = idx >= 0
            M[m] = th[idx[m]]
            return M

        L, P, T = fill(self.L[g], self.Lv[g]), fill(self.P[g], self.Pv[g]), fill(self.T[g], self.Tv[g])
        P = np.triu(P) + np.triu(P, 1).T
        T = np.triu(T) + np.triu(T, 1).T
        return L, P, T, fill(self.tau[g], self.tauv[g]), fill(self.al[g], self.alv[g])


def moments(X):
    m = X.mean(axis=0)
    D = X - m
    return D.T @ D / len(X), m


def objective(spec, th, S, M, N, want_grad=True):
    Ntot = float(sum(N))
    F = 0.0
    grad = np.zeros_like(th)
    for g in range(spec.G):
        L, P, T, tau, al = spec.mats(th, g)
        Sig = L @ P @ L.T + T
        try:
            C = np.linalg.cholesky(Sig)
        except np.linalg.LinAlgError:
            return 1e10, grad
        Si = np.linalg.inv(Sig)
        ld = 2 * np.sum(np.log(np.diag(C)))
        ldS = np.linalg.slogdet(S[g])[1]
        w = N[g] / Ntot
        f = ld + np.trace(S[g] @ Si) - ldS - spec.p
        d = np.zeros(spec.p)
        if spec.means:
            mu = tau + L @ al
            d = M[g] - mu
            f += d @ Si @ d
        F += w * f
        if not want_grad:
            continue
        Gm = Si - Si @ S[g] @ Si - (np.outer(Si @ d, Si @ d) if spec.means else 0)
        dL = 2 * Gm @ L @ P
        dP = L.T @ Gm @ L
        dT = Gm
        if spec.means:
            h = -2 * Si @ d
            dL = dL + np.outer(h, al)
            dtau, dal = h, L.T @ h
        for idx, D_, sym in ((spec.L[g], dL, False), (spec.P[g], dP, True), (spec.T[g], dT, True)):
            ii, jj = np.where(idx >= 0)
            for i, j in zip(ii, jj):
                if sym and i > j:
                    continue
                v = D_[i, j] * (2 if (sym and i != j) else 1)
                grad[idx[i, j]] += w * v
        if spec.means:
            for idx, D_ in ((spec.tau[g], dtau), (spec.al[g], dal)):
                for i in np.where(idx >= 0)[0]:
                    grad[idx[i]] += w * D_[i]
    return F, grad


def fit(spec, S, M, N, start):
    from scipy.optimize import minimize

    var = set()
    for g in range(spec.G):
        var |= {int(spec.T[g][i, i]) for i in range(spec.p) if spec.T[g][i, i] >= 0}
        var |= {int(spec.P[g][a, a]) for a in range(spec.k) if spec.P[g][a, a] >= 0}
    bounds = [(1e-6, None) if i in var else (None, None) for i in range(spec.n)]
    res = minimize(lambda t: objective(spec, t, S, M, N), start, jac=True, method="L-BFGS-B", bounds=bounds, options={"maxiter": 10000, "gtol": 1e-10, "ftol": 1e-15})
    # the search may stop on rounding, right at the best point: there the slope is flat
    slope = np.where([lo is not None and x <= lo for x, (lo, _) in zip(res.x, bounds)], np.minimum(res.jac, 0), res.jac)
    return res.x, float(res.fun), bool(res.success or np.abs(slope).max() < 1e-5)


def hessian(spec, th, S, M, N, eps=1e-5):
    n = len(th)
    H = np.zeros((n, n))
    for i in range(n):
        e = np.zeros(n)
        e[i] = eps
        H[:, i] = (objective(spec, th + e, S, M, N)[1] - objective(spec, th - e, S, M, N)[1]) / (2 * eps)
    return (H + H.T) / 2


def baseline_chi2(S, M, N, means):
    """Independence model per group: diagonal Σ, free means; closed form."""
    Ntot = float(sum(N))
    F = 0.0
    for g in range(len(S)):
        F += N[g] / Ntot * (np.sum(np.log(np.diag(S[g]))) - np.linalg.slogdet(S[g])[1])
    p = S[0].shape[0]
    df = len(S) * (p * (p - 1) // 2)
    return Ntot * F, df


def fit_indices(chi2, df, chi2_b, df_b, Ntot, G):
    from scipy.stats import chi2 as C2, ncx2

    p = float(C2.sf(chi2, df)) if df > 0 else None
    cfi = 1 - max(chi2 - df, 0) / max(chi2_b - df_b, chi2 - df, 1e-12) if df_b > 0 else None
    tli = ((chi2_b / df_b) - (chi2 / df)) / ((chi2_b / df_b) - 1) if df > 0 and df_b > 0 else None
    rmsea = math.sqrt(max(chi2 - df, 0) / (df * Ntot)) * math.sqrt(G) if df > 0 else None
    lo = hi = None
    if df > 0:
        def nc_for(q):  # noncentrality whose cdf at chi2 is q
            from scipy.optimize import brentq
            if C2.cdf(chi2, df) < q:
                return 0.0
            f = lambda lam: ncx2.cdf(chi2, df, lam) - q if lam > 0 else C2.cdf(chi2, df) - q
            top = max(chi2 * 4, 10.0)
            while f(top) > 0:
                top *= 2
            return brentq(f, 1e-9, top)
        lo = math.sqrt(nc_for(0.95) / (df * Ntot)) * math.sqrt(G)
        hi = math.sqrt(nc_for(0.05) / (df * Ntot)) * math.sqrt(G)
    return {"chi2": chi2, "df": df, "p": p, "cfi": cfi, "tli": tli, "rmsea": rmsea, "rmsea_low": lo, "rmsea_high": hi}


def srmr(spec, th, S, M, N):
    vals, Ntot = [], float(sum(N))
    out = 0.0
    for g in range(spec.G):
        L, P, T, tau, al = spec.mats(th, g)
        Sig = L @ P @ L.T + T
        s = np.sqrt(np.diag(S[g]))
        R = (S[g] - Sig) / np.outer(s, s)
        iu = np.triu_indices(spec.p)
        out += N[g] / Ntot * math.sqrt(float(np.mean(R[iu] ** 2)))
    return out


def parse_factors(mapping, items_available):
    """{factor: [items]} or a list of {item, factor} rows -> ordered items, factors and loading pattern."""
    if isinstance(mapping, dict):
        pairs = [(str(f), str(i)) for f, its in mapping.items() for i in (its if isinstance(its, list) else [its])]
    else:
        pairs = [(str(r.get("factor")), str(r.get("item"))) for r in (mapping or [])]
    if not pairs:
        raise ValueError("factors: say which items measure which factor")
    factors = list(dict.fromkeys(f for f, _ in pairs))
    items = list(dict.fromkeys(i for _, i in pairs))
    for i in items:
        if i not in items_available:
            raise ValueError(f"factors: '{i}' is no column. Columns: {', '.join(items_available[:30])}")
    pat = np.zeros((len(items), len(factors)), dtype=bool)
    for f, i in pairs:
        pat[items.index(i), factors.index(f)] = True
    for j, f in enumerate(factors):
        if pat[:, j].sum() < 2:
            raise ValueError(f"factor '{f}' needs at least two items")
    return items, factors, pat


def start_values(spec, S, M):
    """Loadings from the item standard deviations, residual variances half the item variance."""
    th = np.zeros(spec.n)
    for g in range(spec.G):
        sd = np.sqrt(np.diag(S[g]))
        for (i, j), v in np.ndenumerate(spec.L[g]):
            if v >= 0:
                th[v] = 0.7 * sd[i]
        for i in range(spec.p):
            v = spec.T[g][i, i]
            if v >= 0:
                th[v] = 0.5 * S[g][i, i]
            if spec.tau[g][i] >= 0:
                th[spec.tau[g][i]] = M[g][i]
        for a in range(spec.k):
            if spec.P[g][a, a] >= 0:
                th[spec.P[g][a, a]] = 1.0
    return th
