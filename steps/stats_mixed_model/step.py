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

Kind `blocks`. The model: y = Xβ + Z u + e with a random intercept
per group and optional random slopes, fitted by REML (default) or maximum
likelihood. Reports the fixed effects, the variance components, the
intraclass correlation ICC = σ²_u / (σ²_u + σ²_e) of the intercept-only
part, and each group's estimated deviation (the BLUPs). With a random
intercept only, the step also fits ordinary least squares and reports how
much it understates the standard errors (the design effect).
"""
import math

import numpy as np

from fit_common import Moments, Terms, Triangle, pieces
from qstudio.keytable import KeyTable
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, labels, numbers, result, table


class Mixed:
    """The linear mixed model y = X b + Z u + e, var(u) = scale G per group, from the products of [X y] per group:
    (restricted) maximum likelihood with the scale and b worked out for every G (Lindstrom and Bates 1988).
    products(): a new round of (.., M) with M[g] = [X y]'[X y] of group g; at: the columns of X that are in Z."""

    def __init__(self, products, at, n, p, reml):
        from scipy.optimize import minimize

        self.products, self.at, self.n, self.p, self.reml = products, at, n, p, reml
        self.free, q = n - p if reml else n, len(at)
        size = np.zeros(q)
        for _, M in products():
            size += np.array([M[:, a, a].sum() for a in at])
        size = 1 / np.sqrt(np.where(size > 0, size / n, 1.0))
        low = np.tril_indices(q)

        def factor(t):
            L = np.zeros((q, q))
            L[low] = t
            return L * size[:, None]

        def loss(t):
            L = factor(t)
            ll, g = self.likelihood(L @ L.T)
            return -ll / n, -(2 * g @ L * size[:, None])[low] / n

        self.G, best = None, np.inf
        for start in (0.5, 0.05):
            with np.errstate(all="ignore"):
                got = minimize(loss, (np.eye(q) * start)[low], jac=True, method="BFGS", options={"gtol": 1e-10, "maxiter": 500})
            if np.isfinite(got.fun) and got.fun < best - 1e-10:
                best, t = got.fun, got.x
                L = factor(t)
                self.G = L @ L.T
            if self.G is not None and (np.abs(t[[i for i, (a, b) in enumerate(zip(*low)) if a == b]]) > 1e-4).all():
                break
        if self.G is None:
            return
        self.llf = float(self.likelihood(self.G)[0])
        self.scale = self.qf / self.free
        self.V = self.covariance()

    def pieces_of(self, G):
        """Per block of groups: Z'Z, Z'V⁻¹[X y], (I + Z'Z G)⁻¹ and the log of the determinant of V."""
        eye = np.eye(len(self.at))
        for _, M in self.products():
            W = M[:, self.at, :]
            S = W[:, :, self.at]
            K = eye + S @ G
            A = np.linalg.inv(K)
            yield M, W, S, A, A @ W, float(np.linalg.slogdet(K)[1].sum())

    def likelihood(self, G, b=None):
        """(log-likelihood, its derivative to G) with the best scale, and the best b when none is given."""
        p, q = self.p, len(self.at)
        C, logdet, ZZ = np.zeros((p + 1, p + 1)), 0.0, np.zeros((q, q))
        O = np.zeros((q, q, p + 1, p + 1))
        for M, W, S, A, ZV, ld in self.pieces_of(G):
            C += M.sum(axis=0) - np.einsum("gai,ab,gbj->ij", W, G, ZV)
            logdet += ld
            ZZ += (A @ S).sum(axis=0)
            O += np.einsum("gai,gbj->abij", ZV, ZV)
        inv = np.linalg.inv(C[:p, :p])
        if b is None:
            b = inv @ C[:p, p]
            self.b = b
        r = np.r_[-b, 1.0]
        qf, f = float(r @ C @ r), self.free
        self.qf, self.C = qf, C
        ll = -logdet / 2 - f * np.log(qf) / 2 - f * np.log(2 * np.pi) / 2 + f * np.log(f) / 2 - f / 2
        g = -ZZ / 2 + f / (2 * qf) * np.einsum("abij,i,j->ab", O, r, r)
        if self.reml:
            ll -= np.linalg.slogdet(C[:p, :p])[1] / 2
            g += np.einsum("abij,ij->ab", O[:, :, :p, :p], inv) / 2
        self.gb = f / qf * (C[:p] @ r)
        return ll, (g + g.T) / 2

    def covariance(self):
        """Of b, from the second derivatives of the likelihood to b and G together, as statsmodels has it."""
        p, G, q = self.p, self.G, len(self.at)
        Hb = -self.free * self.C[:p, :p] / self.qf
        plain = np.linalg.inv(-Hb)
        b, dg = self.b, np.diag(G)
        size = np.where(dg > 0, dg, 0)
        if (size <= 1e-10).any():
            return plain
        pairs = [(i, j) for i in range(q) for j in range(i + 1)]
        H = np.zeros((p + len(pairs), p + len(pairs)))
        H[:p, :p] = Hb
        for c, (i, j) in enumerate(pairs):
            h = 1e-4 * np.sqrt(size[i] * size[j])
            E = np.zeros((q, q))
            E[i, j] = E[j, i] = h
            side = []
            for s in (1, -1, 2, -2):
                _, g = self.likelihood(G + s * E, b)
                side.append(np.r_[self.gb, [g[a, a_] * (1 if a == a_ else 2) for a, a_ in pairs]])
            col = (8 * (side[0] - side[1]) - (side[2] - side[3])) / (12 * h)
            H[:, p + c] = col
            H[p + c, :p] = col[:p]
        self.likelihood(G)
        try:
            V = np.linalg.inv(-(H + H.T) / 2)[:p, :p]
        except np.linalg.LinAlgError:
            return plain
        return V if (np.diag(V) > 0).all() else plain

    def deviations(self, M):
        """The deviation of every group (the best linear unbiased predictions)."""
        W = M[:, self.at, :]
        A = np.linalg.inv(np.eye(len(self.at)) + W[:, :, self.at] @ self.G)
        return (A @ W) @ np.r_[-self.b, 1.0] @ self.G


async def run(params, ctx, inputs=None):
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
    terms = Terms(T, fixed)
    rows = ctx.store.keep(Schema([Field("y", NUMBER), Field("g", STRING), *terms.fields]))
    async for b in T:
        y = numbers(b, dep)
        cols, keep = terms.read(b)
        g = np.empty(b.num_rows, dtype=object)
        g[:] = labels(b, gc)
        rows.add(Batch(rows.schema, {"y": y, "g": g, **cols}).filter(keep & ~np.isnan(y) & np.not_equal(g, None).astype(bool)))
    names, p, n = terms.close().names, terms.width, rows.num_rows
    centre = Moments(p + 1)  # the columns minus their mean: sums of products then keep their digits
    for b, X in terms.over(rows, extra=1):
        X[:, -1] = b["y"]
        centre.add(X)
    centre.mean[0] = 0
    d = p + 1
    up = np.triu_indices(d)
    sums = KeyTable(ctx.store, [STRING], ["sum"] * len(up[0]))
    ols = Triangle(d)
    for b, X in terms.over(rows, extra=1):
        X[:, -1] = b["y"]
        X -= centre.mean
        ols.add(X)
        sums.add([b["g"]], [X[:, i] * X[:, j] for i, j in zip(*up)])
    cells = [f"m{i}" for i in range(len(up[0]))]  # per group the products of [X y] with itself; the first is its number of rows
    groups = ctx.store.keep(Schema([Field("g", STRING), *[Field(c, NUMBER) for c in cells]]))
    for (g,), vals in sums.blocks():
        groups.add(Batch(groups.schema, {"g": g, **dict(zip(cells, vals))}))
    if groups.num_rows < 3:
        raise ValueError("group: at least three groups are needed for a random effect")

    def products():
        for b in groups:
            for s in pieces(b, (p + 1) ** 2):
                M = np.empty((s.num_rows, p + 1, p + 1))
                for c, i, j in zip(cells, *up):
                    M[:, i, j] = M[:, j, i] = s[c]
                yield s, M

    at = [0] + [names.index(s) for s in slopes]
    m = Mixed(products, at, n, p, reml)
    if m.G is None:
        raise ValueError("the mixed model did not converge; try fewer random slopes or check for groups with one row")
    # back from columns minus their mean to the columns as they are
    back = np.eye(p)
    back[0, 1:] = -centre.mean[1:p]
    params = back @ m.b
    params[0] += centre.mean[p]
    bse = np.sqrt(np.diag(back @ m.V @ back.T))
    turn = np.eye(len(at))
    turn[0, 1:] = -centre.mean[at[1:]]
    q = stats.norm.ppf(0.975)
    fe = []
    for i, nm in enumerate(names):
        b, se = float(params[i]), float(bse[i])
        fe.append([nm, b, se, b / se, float(2 * stats.norm.sf(abs(b / se))), b - q * se, b + q * se])
    re_names = ["(intercept)"] + slopes
    s2e = m.scale
    cov = turn @ m.G @ turn.T * s2e
    comps = [[f"group: {re_names[i]}", float(cov[i, i]), math.sqrt(max(0.0, float(cov[i, i])))] for i in range(len(re_names))]
    for i in range(len(re_names)):
        for j in range(i + 1, len(re_names)):
            d = math.sqrt(cov[i, i] * cov[j, j])
            comps.append([f"correlation {re_names[i]}, {re_names[j]}", float(cov[i, j] / d) if d > 0 else None, None])
    comps.append(["residual", s2e, math.sqrt(s2e)])
    icc = float(cov[0, 0] / (cov[0, 0] + s2e)) if cov[0, 0] + s2e > 0 else None
    blups = ctx.store.keep(Schema([Field("group", STRING)] + [Field(f"u_{r.strip('()')}", NUMBER) for r in re_names] + [Field("n", NUMBER)]))
    square = 0.0
    for s, M in products():
        u = m.deviations(M) @ turn.T
        square += float((M[:, 0, 0] ** 2).sum())
        blups.add(Batch(blups.schema, dict(zip(blups.schema.names, [s["g"], *u.T, M[:, 0, 0]]))))
    summ = [["observations", n], ["groups", groups.num_rows], ["icc", icc], ["log_likelihood", m.llf], ["method", None]]
    summ[-1] = ["reml", 1.0 if reml else 0.0]
    if not slopes:
        _, inv, rss = ols.solve(p)
        plain = np.sqrt(np.diag(back @ inv @ back.T) * rss / (n - p))
        for i, nm in enumerate(names[1:], 1):
            summ.append([f"ols_se_ratio {nm}", float(plain[i] / bse[i])])
        mbar = square / n
        summ.append(["design_effect", 1 + (mbar - 1) * icc if icc is not None else None])
    ctx.note(groups=groups.num_rows, observations=int(n))
    return {"fixed": result([("term", STRING), ("B", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], fe),
            "variance": result([("component", STRING), ("variance", NUMBER), ("sd", NUMBER)], comps),
            "groups": blups,
            "summary": result([("statistic", STRING), ("value", NUMBER)], summ)}
