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
"""stats.choice_regression — ordinal logit/probit and multinomial logit.

Kind `blocks` (A24, P1). Ordinal: statsmodels OrderedModel, with
P(Y <= j) = F(threshold_j - x'b), the same sign convention as SPSS PLUM, so
a positive coefficient means higher answers. The thresholds come with
standard errors by the delta method. Multinomial: statsmodels MNLogit, each
answer against the reference. Whole-number weights repeat rows. The
likelihood-ratio test compares with the model without predictors.
"""
import numpy as np

from fit_common import Levels, Terms, climb, logit_parts, newton
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, label, result, stat_table, table, weights


def ordered(blocks, answers, k, link):
    """fit(theta) for climb(): the ordered logit or probit; theta = the coefficients and the thresholds."""
    from scipy import special, stats

    cdf = special.expit if link == "logit" else special.ndtr
    pdf = (lambda z: special.expit(z) * special.expit(-z)) if link == "logit" else stats.norm.pdf
    slope = (lambda z, f: f * (1 - 2 * special.expit(z))) if link == "logit" else (lambda z, f: -z * f)
    m = answers - 1

    def fit(theta):
        b, cuts = theta[:k], theta[k:]
        if (np.diff(cuts) <= 0).any():
            return -np.inf, None, None
        edge = np.r_[-np.inf, cuts, np.inf]
        ll, g, H = 0.0, np.zeros(k + m), np.zeros((k + m, k + m))
        for X, y, w in blocks():
            y = y.astype(np.intp)
            xb = X @ b
            hi, lo = edge[y + 1] - xb, edge[y] - xb
            # the chance between two thresholds, from the side where it keeps its digits
            P = np.maximum(np.where(lo > 0, cdf(-lo) - cdf(-hi), cdf(hi) - cdf(lo)), 1e-300)
            ends = [(np.isfinite(z), np.where(np.isfinite(z), z, 0.0)) for z in (hi, lo)]
            fh, fl = (np.where(ok, pdf(z), 0.0) for ok, z in ends)
            sh, sl = (np.where(ok, slope(z, pdf(z)), 0.0) for ok, z in ends)
            ll += float(w @ np.log(P))
            u, v = fh / P, -fl / P  # the derivatives of log P to the upper and the lower threshold
            uu, vv, uv = sh / P - u ** 2, -sl / P - v ** 2, -u * v
            D = np.zeros((len(X), m + 1))
            r = np.arange(len(X))
            up, down = y < m, y > 0
            D[r[up], y[up]] += (w * u)[up]
            D[r[down], y[down] - 1] += (w * v)[down]
            g[k:] += D[:, :m].sum(axis=0)
            g[:k] -= X.T @ (w * (u + v))
            H[:k, :k] += X.T @ (X * (w * (uu + vv + 2 * uv))[:, None])
            E = np.zeros((len(X), m + 1))  # to a threshold and a coefficient
            E[r[up], y[up]] += (w * (uu + uv))[up]
            E[r[down], y[down] - 1] += (w * (vv + uv))[down]
            H[:k, k:] -= X.T @ E[:, :m]
            H[range(k, k + m), range(k, k + m)] += np.bincount(y[up], weights=(w * uu)[up], minlength=m) + np.bincount(y[down] - 1, weights=(w * vv)[down], minlength=m)
            both = up & down
            side = np.bincount(y[both], weights=(w * uv)[both], minlength=m)
            for i in range(1, m):
                H[k + i, k + i - 1] += side[i]
                H[k + i - 1, k + i] += side[i]
        H[k:, :k] = H[:k, k:].T
        return ll, g, H

    return fit, cdf


async def run(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.choice_regression")
    out = column(T, params.get("outcome"), "outcome")
    kind = params.get("type", "ordinal")
    if kind not in ("ordinal", "multinomial"):
        raise ValueError("type must be ordinal or multinomial")
    preds = list(params.get("predictors") or [])
    if out in preds:
        raise ValueError("predictors: the outcome cannot also be a predictor")
    if params.get("weight"):
        column(T, params["weight"], "weight", numeric=True)
    # One pass: the answers get their numbers in the order they appear, which are put in the right order later.
    terms, answers = Terms(T, preds, params.get("categorical"), {}, constant=(kind == "multinomial")), Levels()
    kept = ctx.store.keep(Schema([Field("y", NUMBER), Field("w", NUMBER), *terms.fields]))
    whole = True
    async for b in T:
        cols, keep = terms.read(b)
        y, w = answers.codes(b[out]).astype(float), weights(b, params.get("weight"))
        keep &= (y >= 0) & (w > 0)
        whole = whole and np.allclose(w[keep], np.round(w[keep]))
        kept.add(Batch(kept.schema, {"y": y, "w": np.round(w), **cols}).filter(keep & (np.round(w) > 0)))
    seen = sorted(answers.place, key=lambda s: (0, float(s)) if s.replace(".", "", 1).lstrip("-").isdigit() else (1, s))
    order = [label(o) for o in params.get("order") or []] or seen
    if kind == "multinomial":
        ref = label(params["reference"]) if params.get("reference") not in (None, "") else order[0]
        if ref not in order:
            raise ValueError(f"reference: '{ref}' is not a value of '{out}'")
        order = [ref] + [o for o in order if o != ref]
    missing = [s for s in seen if s not in order]
    if missing:
        raise ValueError(f"order: values of '{out}' not in the order: {', '.join(missing[:8])}")
    if len(order) < 3:
        raise ValueError(f"outcome: '{out}' has {len(order)} answers; with two, use stats.logistic_regression")
    code = {o: i for i, o in enumerate(order)}
    number = np.array([code[a] for a in answers.place] or [0])
    names = terms.close().names
    if not whole:
        raise ValueError("weight: these models take whole-number weights only (each row is repeated that many times)")
    k = terms.width

    def blocks():
        for b, X in terms.over(kept):
            yield X, number[b["y"].astype(np.intp)], b["w"]

    counts, xm = np.zeros(len(order), dtype=int), np.zeros(k)
    for X, y, w in blocks():
        counts += np.bincount(y, weights=w, minlength=len(order)).astype(int)
        xm += w @ X
    n = int(counts.sum())
    xm = xm / max(n, 1)
    if (counts == 0).any():
        raise ValueError(f"outcome: no rows with {', '.join(o for o, c in zip(order, counts) if c == 0)}")
    ll0 = float(np.sum(counts * np.log(counts / n)))
    rows = []
    if kind == "ordinal":
        link = params.get("link", "logit")
        fit, cdf = ordered(blocks, len(order), k, link)
        share = np.cumsum(counts)[:-1] / n
        b, llf, H, _ = climb(fit, np.r_[np.zeros(k), np.log(share / (1 - share)) if link == "logit" else stats.norm.ppf(share)])
        cov = np.linalg.inv(-H)
        for j, nm in enumerate(names):
            se = float(np.sqrt(cov[j, j]))
            z = b[j] / se
            rows.append([nm, "", float(b[j]), se, z, float(2 * stats.norm.sf(abs(z))), float(np.exp(b[j])) if link == "logit" else None])
        cuts, cc = b[k:], cov[k:, k:]
        for i, c in enumerate(cuts):
            se = float(np.sqrt(cc[i, i]))
            rows.append([f"threshold {order[i]} | {order[i + 1]}", "", float(c), se, c / se, float(2 * stats.norm.sf(abs(c / se))), None])
        probs = np.diff(np.r_[0.0, cdf(cuts - xm @ b[:k]), 1.0])
        df_m = k
    else:
        b, llf, H = newton(logit_parts(blocks, len(order), k), np.zeros(k * (len(order) - 1)), n, 500)
        se = np.sqrt(np.diag(np.linalg.inv(-H))).reshape(-1, k).T
        b = b.reshape(-1, k).T
        p = 2 * stats.norm.sf(np.abs(b / se))
        for a in range(b.shape[1]):
            for j, nm in enumerate(names):
                rows.append([nm, f"{order[a + 1]} vs {order[0]}", float(b[j, a]), float(se[j, a]), float(b[j, a] / se[j, a]), float(p[j, a]), float(np.exp(b[j, a]))])
        e = np.r_[0.0, xm @ b]
        probs = np.exp(e - e.max()) / np.exp(e - e.max()).sum()
        df_m = b.size - (len(order) - 1)
    chi = 2 * (llf - ll0)
    coefs = result([("term", STRING), ("answer", STRING), ("coefficient", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("odds_ratio", NUMBER)], rows)
    fit = stat_table([("n", float(n)), ("log likelihood", llf), ("log likelihood without predictors", ll0), ("likelihood ratio chi-square", chi),
                      ("df", float(df_m)), ("p", float(stats.chi2.sf(chi, df_m))), ("McFadden R²", 1 - llf / ll0),
                      ("AIC", -2 * llf + 2 * b.size), ("type: " + kind, None)])
    pred = result([("answer", STRING), ("observed_share", NUMBER), ("predicted_at_means", NUMBER)], [[o, counts[i] / n, float(probs[i])] for i, o in enumerate(order)])
    return {"coefficients": coefs, "fit": fit, "predicted": pred}
