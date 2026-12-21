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

Kind `combine` (A24, P1). Ordinal: statsmodels OrderedModel, with
P(Y <= j) = F(threshold_j - x'b), the same sign convention as SPSS PLUM, so
a positive coefficient means higher answers. The thresholds come with
standard errors by the delta method. Multinomial: statsmodels MNLogit, each
answer against the reference. Whole-number weights repeat rows. The
likelihood-ratio test compares with the model without predictors.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, design, is_missing, label, result, stat_table, table, weights


def combine(params, ctx, inputs=None):
    import statsmodels.api as sm
    from scipy import stats
    from statsmodels.miscmodels.ordinal_model import OrderedModel

    T = table(inputs, "stats.choice_regression")
    out = column(T, params.get("outcome"), "outcome")
    kind = params.get("type", "ordinal")
    if kind not in ("ordinal", "multinomial"):
        raise ValueError("type must be ordinal or multinomial")
    labs = [None if is_missing(v) else label(v) for v in T[out].tolist()]
    seen = sorted({l for l in labs if l is not None}, key=lambda s: (0, float(s)) if s.replace(".", "", 1).lstrip("-").isdigit() else (1, s))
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
    y = np.array([np.nan if l is None else code[l] for l in labs], dtype=float)
    preds = list(params.get("predictors") or [])
    if out in preds:
        raise ValueError("predictors: the outcome cannot also be a predictor")
    X, names, keep = design(T, preds, params.get("categorical"), {}, constant=(kind == "multinomial"))
    w = weights(T, params.get("weight"))
    keep &= ~np.isnan(y) & (w > 0)
    if not np.allclose(w[keep], np.round(w[keep])):
        raise ValueError("weight: these models take whole-number weights only (each row is repeated that many times)")
    rep = np.round(w[keep]).astype(int)
    y, X = np.repeat(y[keep], rep).astype(int), np.repeat(X[keep], rep, axis=0)
    n = len(y)
    counts = np.bincount(y, minlength=len(order))
    if (counts == 0).any():
        raise ValueError(f"outcome: no rows with {', '.join(o for o, c in zip(order, counts) if c == 0)}")
    ll0 = float(np.sum(counts * np.log(counts / n)))
    rows = []
    if kind == "ordinal":
        link = params.get("link", "logit")
        res = OrderedModel(y, X, distr=link).fit(method="bfgs", disp=False, maxiter=2000)
        k = X.shape[1]
        b, cov = np.asarray(res.params), np.asarray(res.cov_params())
        for j, nm in enumerate(names):
            se = float(np.sqrt(cov[j, j]))
            z = b[j] / se
            rows.append([nm, "", float(b[j]), se, z, float(2 * stats.norm.sf(abs(z))), float(np.exp(b[j])) if link == "logit" else None])
        raw = b[k:]
        cuts = np.cumsum(np.r_[raw[0], np.exp(raw[1:])])
        J = np.zeros((len(raw), len(raw)))
        for i in range(len(raw)):
            J[i, 0] = 1
            for m in range(1, i + 1):
                J[i, m] = np.exp(raw[m])
        cc = J @ cov[k:, k:] @ J.T
        for i, c in enumerate(cuts):
            se = float(np.sqrt(cc[i, i]))
            rows.append([f"threshold {order[i]} | {order[i + 1]}", "", float(c), se, c / se, float(2 * stats.norm.sf(abs(c / se))), None])
        xm = X.mean(axis=0, keepdims=True)
        probs = np.asarray(res.model.predict(res.params, exog=xm))[0]
        df_m = k
    else:
        res = sm.MNLogit(y, X).fit(disp=False, maxiter=500)
        b, se, p = np.asarray(res.params), np.asarray(res.bse), np.asarray(res.pvalues)
        for a in range(b.shape[1]):
            for j, nm in enumerate(names):
                rows.append([nm, f"{order[a + 1]} vs {order[0]}", float(b[j, a]), float(se[j, a]), float(b[j, a] / se[j, a]), float(p[j, a]), float(np.exp(b[j, a]))])
        probs = np.asarray(res.predict(X.mean(axis=0, keepdims=True)))[0]
        df_m = b.size - (len(order) - 1)
    llf = float(res.llf)
    chi = 2 * (llf - ll0)
    coefs = result([("term", STRING), ("answer", STRING), ("coefficient", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("odds_ratio", NUMBER)], rows)
    fit = stat_table([("n", float(n)), ("log likelihood", llf), ("log likelihood without predictors", ll0), ("likelihood ratio chi-square", chi),
                      ("df", float(df_m)), ("p", float(stats.chi2.sf(chi, df_m))), ("McFadden R²", 1 - llf / ll0),
                      ("AIC", -2 * llf + 2 * len(np.ravel(res.params))), ("type: " + kind, None)])
    pred = result([("answer", STRING), ("observed_share", NUMBER), ("predicted_at_means", NUMBER)], [[o, counts[i] / n, float(probs[i])] for i, o in enumerate(order)])
    return {"coefficients": coefs, "fit": fit, "predicted": pred}
