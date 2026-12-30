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
"""stats.count_regression — Poisson, negative binomial and zero-inflated Poisson.

Kind `blocks` (A23, E3). Poisson is a generalised linear model (log link,
frequency weights, deviance and Pearson chi-square); the negative binomial
(NB2) and zero-inflated Poisson are fitted by maximum likelihood with
statsmodels, the negative binomial estimating its dispersion alpha. An
exposure column enters as log(exposure), so exp(coefficient) is a rate
ratio. Pearson chi-square / df well above 1 means overdispersion: use the
negative binomial.
"""
import numpy as np

from fit_common import Estimates, Glm, climb, prepare, robust
from qstudio.table import NUMBER, STRING
from stats_common import column, numbers, result, stat_table, table
from stats_models import coef_rows

FAMILIES = ("poisson", "negative_binomial", "zero_inflated_poisson")


def nb2(m, offset):
    """fit(theta) for climb(): the negative binomial (NB2), theta = coefficients and alpha; and scores(theta) per row."""
    from scipy.special import digamma, gammaln, polygamma

    k = m.k

    def per_count(f, y):
        """f(y), worked out once per different count when the counts are small."""
        top = int(y.max(initial=0))
        return f(np.arange(top + 1.0))[y.astype(np.intp)] if top < 4 * len(y) else f(y)

    def parts(theta):
        a = theta[-1]
        for b, X in m:
            y, mu = b["y"], np.exp(X @ theta[:k] + (b[offset] if offset else 0.0))
            yield b, X, y, mu, 1 / a

    def by_alpha(y, mu, r):
        return per_count(lambda v: digamma(r + v), y) - digamma(r) + np.log(r / (r + mu)) + (mu - y) / (r + mu)

    def fit(theta):
        a = theta[-1]
        if not a > 0:
            return -np.inf, None, None
        ll, g, H = 0.0, np.zeros(k + 1), np.zeros((k + 1, k + 1))
        for _, X, y, mu, r in parts(theta):
            ll += float((per_count(lambda v: gammaln(v + r) - gammaln(v + 1), y) - gammaln(r) + r * np.log(r / (r + mu)) + y * np.log(mu / (r + mu))).sum())
            u = by_alpha(y, mu, r)
            g[:k] += X.T @ (r * (y - mu) / (r + mu))
            g[k] += float(-u.sum() / a ** 2)
            H[:k, :k] -= X.T @ (X * (r * mu * (r + y) / (r + mu) ** 2)[:, None])
            H[:k, k] -= X.T @ ((y - mu) * mu / (r + mu) ** 2) / a ** 2
            uu = per_count(lambda v: polygamma(1, r + v), y) - polygamma(1, r) + 1 / r - 1 / (r + mu) - (mu - y) / (r + mu) ** 2
            H[k, k] += float(uu.sum() / a ** 4 + 2 * u.sum() / a ** 3)
        H[k, :k] = H[:k, k]
        return ll, g, H

    def scores(theta):
        for b, X, y, mu, r in parts(theta):
            yield np.column_stack([X * (r * (y - mu) / (r + mu))[:, None], -by_alpha(y, mu, r) / theta[-1] ** 2]), [b[c] for c in m.clusters]

    return fit, scores


def zip_(m, offset):
    """The same for the zero-inflated Poisson: theta = the constant of the zero inflation (a logit), then the coefficients."""
    from scipy.special import gammaln

    k = m.k

    def parts(theta):
        w = 1 / (1 + np.exp(-theta[0]))
        for b, X in m:
            y, eta = b["y"], X @ theta[1:] + (b[offset] if offset else 0.0)
            mu, none = np.exp(eta), y == 0
            e = np.exp(-mu)
            P = w + (1 - w) * e
            A, B = w * (1 - w) * (1 - e) / P, -mu * (1 - w) * e / P  # the scores of a row with a zero
            yield b, X, y, eta, mu, none, w, e, P, A, B

    def fit(theta):
        ll, g, H = 0.0, np.zeros(k + 1), np.zeros((k + 1, k + 1))
        for _, X, y, eta, mu, none, w, e, P, A, B in parts(theta):
            ll += float(np.where(none, np.log(P), np.log1p(-w) + y * eta - mu - gammaln(y + 1)).sum())
            g[0] += float(np.where(none, A, -w).sum())
            g[1:] += X.T @ np.where(none, B, y - mu)
            H[0, 0] += float(np.where(none, w * (1 - w) * (1 - 2 * w) * (1 - e) / P - A ** 2, -w * (1 - w)).sum())
            H[0, 1:] += X.T @ np.where(none, w * (1 - w) * mu * e / P - A * B, 0.0)
            H[1:, 1:] += X.T @ (X * np.where(none, -(1 - w) * e * (mu - mu ** 2) / P - B ** 2, -mu)[:, None])
        H[1:, 0] = H[0, 1:]
        return ll, g, H

    def scores(theta):
        for b, X, y, eta, mu, none, w, e, P, A, B in parts(theta):
            yield np.column_stack([np.where(none, A, -w), X * np.where(none, B, y - mu)[:, None]]), [b[c] for c in m.clusters]

    return fit, scores


async def run(params, ctx, inputs=None):
    data = table(inputs, "stats.count_regression")
    out = column(data, params.get("outcome"), "outcome", numeric=True)
    fam = params.get("family", "poisson")
    if fam not in FAMILIES:
        raise ValueError(f"family must be one of {', '.join(FAMILIES)}")
    ex = params.get("exposure") or ""
    if ex:
        column(data, ex, "exposure", numeric=True)

    def outcome(b):
        y = numbers(b, out)
        ok = y[~np.isnan(y)]
        if (ok < 0).any() or not np.allclose(ok, np.round(ok)):
            raise ValueError(f"outcome: '{out}' must hold counts: whole numbers of 0 or more")
        if ex:
            e = numbers(b, ex)
            if (e[~np.isnan(e)] <= 0).any():
                raise ValueError("exposure: every value must be above 0")
        return y

    m = await prepare(data, params, ctx, "stats.count_regression", outcome, extra={"offset": lambda b: np.log(numbers(b, ex))} if ex else {})
    offset = "offset" if ex else None
    conf = float(params.get("confidence", 0.95))
    names, n, k = m.names, m.n, m.k
    if fam != "poisson" and any((np.abs(b["w"] - 1) > 1e-8 + 1e-5).any() for b in m.rows):
        raise ValueError("weight: the negative binomial and zero-inflated models take no weights here; use poisson, or repeat the rows")
    glm = Glm(m, "log", offset)
    converged = True
    if fam == "poisson":
        est, llf, pearson = Estimates(glm.b, glm.covariance(ctx.store)), 0.0, 0.0
        for b, _, _, mu in glm.fitted():
            llf += glm.ll(b["y"], mu, b["w"])
            pearson += float(b["w"] @ ((b["y"] - mu) ** 2 / mu))
        df = glm.N - k
        extra = [("deviance", glm.dev), ("Pearson chi-square", pearson), ("df residual", float(df)), ("Pearson chi-square / df", pearson / df if df else None)]
        aic, bic = -2 * llf + 2 * k, glm.dev - df * np.log(glm.N)
    else:
        if fam == "negative_binomial":
            fit, scores = nb2(m, offset)
            spread = more = llf = 0.0
            for b, _, _, mu in glm.fitted():
                over = (b["y"] - mu) ** 2 - b["y"]
                spread, more, llf = spread + float((over / mu).sum()) / n, more + float(over.sum()), llf + glm.ll(b["y"], mu, b["w"])
            if more > 0:
                theta, llf, H, converged = climb(fit, np.r_[glm.b, max(spread, 0.1)])
            else:  # the counts vary no more than Poisson counts do: the best alpha is 0, which is the Poisson model
                theta, H = np.r_[glm.b, 0.0], None
            names = names + ["alpha (dispersion)"]
            extra = [("alpha", float(theta[-1]))]
        else:
            fit, scores = zip_(m, offset)
            none = sum(int((b["y"] == 0).sum()) for b in m.rows) / n
            expected = sum(float(np.exp(-mu).sum()) for *_, mu in glm.fitted()) / n
            more = min(max((none - expected) / max(1 - expected, 1e-9), 0.05), 0.9)
            theta, llf, H, converged = climb(fit, np.r_[np.log(more / (1 - more)), glm.b])
            names = ["zero inflation (constant)"] + names
            extra = [("share of zeros observed", none)]
        if H is None:
            V = np.full((k + 1, k + 1), np.nan)
            V[:k, :k] = glm.covariance(ctx.store)
        else:
            bread = np.linalg.inv(-H)
            V = bread if m.errors == "ordinary" else robust(ctx.store, lambda: scores(theta), bread, n, m.errors, len(m.clusters), m.lags)[0]
        est = Estimates(theta, V)
        aic, bic = -2 * llf + 2 * len(theta), -2 * llf + np.log(n) * len(theta)
    rows = coef_rows(est, names, conf, transform=True)
    for r in rows:
        if r[0].startswith(("alpha", "zero inflation")):
            r[7:] = [None, None, None]
    coefs = result([("term", STRING), ("coefficient", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER),
                    ("rate_ratio", NUMBER), ("rr_ci_low", NUMBER), ("rr_ci_high", NUMBER)], rows)
    fit = stat_table([("n", glm.N), ("converged (1 = yes)", 1.0 if converged else 0.0), ("log likelihood", llf), *extra, ("AIC", float(aic)), ("BIC", float(bic)),
                      ("family: " + fam, None), ("exposure: " + (ex or "none"), None), ("standard errors: " + m.errors, None)])
    return {"coefficients": coefs, "fit": fit}
