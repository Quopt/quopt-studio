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
"""stats.logistic_regression — binary logistic (or probit) regression.

Kind `combine`. Fitted as a generalised linear model (binomial family) with
statsmodels, so frequency weights work. As SPSS Logistic Regression: B,
standard error, Wald (= (B/SE)², df 1), p, Exp(B) with its interval; -2 log
likelihood, the model chi-square against the empty model, Cox & Snell and
Nagelkerke R²; the classification table at a cut-off of 0.5. Probit (A23,
E2) uses the normal curve; then read the marginal effects.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, result, stat_table, table
from stats_models import coef_rows, prepare


def outcome01(T, name, event):
    column(T, name, "outcome")
    vals = T[name].tolist()
    if event is None or event == "":
        y = np.array([np.nan if is_missing(v) else float(v) if not isinstance(v, str) else np.nan for v in vals])
        seen = set(y[~np.isnan(y)].tolist())
        if not seen <= {0.0, 1.0}:
            raise ValueError(f"event: '{name}' is not 0/1; name the value that counts as the event")
        return y
    ev = label(event)
    labs = [None if is_missing(v) else label(v) for v in vals]
    if ev not in set(labs):
        raise ValueError(f"event: '{ev}' is not a value of '{name}'. Values: {', '.join(sorted({l for l in labs if l})[:12])}")
    return np.array([np.nan if l is None else float(l == ev) for l in labs])


def combine(params, ctx, inputs=None):
    import statsmodels.api as sm
    from scipy import stats

    T = table(inputs, "stats.logistic_regression")
    out = params.get("outcome")
    if out in (params.get("predictors") or []):
        raise ValueError("predictors: the outcome cannot also be a predictor")
    y = outcome01(T, out, params.get("event"))
    d = prepare(T, params, "stats.logistic_regression", y)
    y, X, w = d["y"], d["X"], d["w"]
    if y.min() == y.max():
        raise ValueError("outcome: every row used has the same outcome, so there is nothing to explain")
    link = params.get("link", "logit")
    lk = sm.families.links.Logit() if link == "logit" else sm.families.links.Probit()
    model = sm.GLM(y, X, family=sm.families.Binomial(link=lk), freq_weights=w)
    try:
        res = model.fit(**d["fit_kw"])
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"the model does not converge ({e}); a predictor may separate the outcome perfectly") from e
    conf = float(params.get("confidence", 0.95))
    rows = coef_rows(res, d["names"], conf, transform=(link == "logit"))
    for r in rows:
        r.insert(4, (r[1] / r[2]) ** 2 if r[2] else None)  # Wald
        if link != "logit":
            r += [None, None, None]
    coefs = result([("term", STRING), ("B", NUMBER), ("se", NUMBER), ("z", NUMBER), ("wald", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER),
                    ("odds_ratio", NUMBER), ("or_ci_low", NUMBER), ("or_ci_high", NUMBER)], rows)
    N = float(w.sum())
    llf, ll0 = float(res.llf), float(res.llnull)
    chi = 2 * (llf - ll0)
    cs = 1 - np.exp(2 * (ll0 - llf) / N)
    nk = cs / (1 - np.exp(2 * ll0 / N))
    fit = stat_table([("n", N), ("-2 log likelihood", -2 * llf), ("model chi-square", chi), ("df", res.df_model),
                      ("p", float(stats.chi2.sf(chi, res.df_model))), ("Cox & Snell R²", cs), ("Nagelkerke R²", nk),
                      ("McFadden R²", 1 - llf / ll0), ("AIC", float(res.aic)), ("link: " + link, None), ("standard errors: " + d["errors"], None)])
    p = res.fittedvalues if hasattr(res, "fittedvalues") else res.predict(X)
    pred = (np.asarray(p) >= 0.5).astype(float)
    crow = []
    for obs, nm in ((0.0, "no event"), (1.0, "event")):
        m = y == obs
        a, b = float(w[m & (pred == 0)].sum()), float(w[m & (pred == 1)].sum())
        crow.append([nm, a, b, 100 * (a if obs == 0 else b) / (a + b) if a + b else None])
    crow.append(["overall", None, None, 100 * float(w[pred == y].sum()) / N])
    classification = result([("observed", STRING), ("predicted_no_event", NUMBER), ("predicted_event", NUMBER), ("percent_correct", NUMBER)], crow)
    me = params.get("marginal_effects", "none")
    mrows = []
    if me != "none":
        b = np.asarray(res.params)
        dens = (lambda t: np.exp(-t) / (1 + np.exp(-t)) ** 2) if link == "logit" else stats.norm.pdf
        xb = X @ b if me == "average" else np.average(X, axis=0, weights=w) @ b
        fac = float(np.average(dens(xb), weights=w)) if me == "average" else float(dens(xb))
        for j, n in enumerate(d["names"]):
            if n != "(constant)":
                mrows.append([n, me, fac * b[j]])
    margins = result([("term", STRING), ("at", STRING), ("effect_on_probability", NUMBER)], mrows)
    return {"coefficients": coefs, "fit": fit, "classification": classification, "marginal_effects": margins}
