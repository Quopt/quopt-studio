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

Kind `blocks`. Fitted as a generalised linear model (binomial family) with
statsmodels, so frequency weights work. As SPSS Logistic Regression: B,
standard error, Wald (= (B/SE)², df 1), p, Exp(B) with its interval; -2 log
likelihood, the model chi-square against the empty model, Cox & Snell and
Nagelkerke R²; the classification table at a cut-off of 0.5. Probit (A23,
E2) uses the normal curve; then read the marginal effects.
"""
import numpy as np

from fit_common import Estimates, Glm, prepare
from qstudio.table import NUMBER, STRING
from stats_common import column, label, labels, result, stat_table, table
from stats_models import coef_rows


class Outcome:
    """The outcome per row as 0 or 1 (NaN: missing), and whether the event exists at all."""

    def __init__(self, data, name, event):
        column(data, name, "outcome")
        self.name, self.event, self.seen = name, None if event is None or event == "" else label(event), set()

    def __call__(self, b):
        a = b[self.name]
        if self.event is None:
            y = np.full(len(a), np.nan) if a.dtype == object else a.astype(float)
            if not np.isin(y[~np.isnan(y)], (0.0, 1.0)).all():
                raise ValueError(f"event: '{self.name}' is not 0/1; name the value that counts as the event")
            return y
        labs = labels(b, self.name)
        self.seen.update(labs)
        return np.array([np.nan if l is None else float(l == self.event) for l in labs])

    def check(self):
        if self.event is not None and self.event not in self.seen:
            raise ValueError(f"event: '{self.event}' is not a value of '{self.name}'. Values: {', '.join(sorted(l for l in self.seen if l)[:12])}")


async def run(params, ctx, inputs=None):
    from scipy import stats

    data = table(inputs, "stats.logistic_regression")
    out = params.get("outcome")
    if out in (params.get("predictors") or []):
        raise ValueError("predictors: the outcome cannot also be a predictor")
    y = Outcome(data, out, params.get("event"))
    m = await prepare(data, params, ctx, "stats.logistic_regression", y, before=y.check)
    kinds = {v for b in m.rows for v in np.unique(b["y"]).tolist()}
    if len(kinds) < 2:
        raise ValueError("outcome: every row used has the same outcome, so there is nothing to explain")
    link = params.get("link", "logit")
    try:
        res = Glm(m, link)
        V = res.covariance(ctx.store)
    except np.linalg.LinAlgError as e:
        raise ValueError(f"the model does not converge ({e}); a predictor may separate the outcome perfectly") from e
    conf = float(params.get("confidence", 0.95))
    rows = coef_rows(Estimates(res.b, V), m.names, conf, transform=(link == "logit"))
    for r in rows:
        r.insert(4, (r[1] / r[2]) ** 2 if r[2] else None)  # Wald
        if link != "logit":
            r += [None, None, None]
    coefs = result([("term", STRING), ("B", NUMBER), ("se", NUMBER), ("z", NUMBER), ("wald", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER),
                    ("odds_ratio", NUMBER), ("or_ci_low", NUMBER), ("or_ci_high", NUMBER)], rows)
    me, b = params.get("marginal_effects", "none"), res.b
    dens = (lambda t: np.exp(-t) / (1 + np.exp(-t)) ** 2) if link == "logit" else stats.norm.pdf
    N, llf, events, seen, slope, at = res.N, 0.0, 0.0, np.zeros((2, 2)), 0.0, np.zeros(m.k)
    for t, X, eta, mu in res.fitted():
        yy, w = t["y"], t["w"]
        llf += res.ll(yy, mu, w)
        events += float(w @ yy)
        seen += np.bincount((2 * yy + (mu >= 0.5)).astype(np.intp), weights=w, minlength=4).reshape(2, 2)
        if me != "none":
            slope += float(w @ dens(eta))
            at += w @ X
    p0 = events / N
    ll0 = events * np.log(p0) + (N - events) * np.log(1 - p0)
    chi, df = 2 * (llf - ll0), m.k - 1
    cs = 1 - np.exp(2 * (ll0 - llf) / N)
    nk = cs / (1 - np.exp(2 * ll0 / N))
    fit = stat_table([("n", N), ("-2 log likelihood", -2 * llf), ("model chi-square", chi), ("df", float(df)),
                      ("p", float(stats.chi2.sf(chi, df))), ("Cox & Snell R²", cs), ("Nagelkerke R²", nk),
                      ("McFadden R²", 1 - llf / ll0), ("AIC", -2 * llf + 2 * m.k), ("link: " + link, None), ("standard errors: " + m.errors, None)])
    crow = []
    for obs, nm in enumerate(("no event", "event")):
        no, yes = seen[obs].tolist()
        crow.append([nm, no, yes, 100 * seen[obs, obs] / (no + yes) if no + yes else None])
    crow.append(["overall", None, None, 100 * float(np.trace(seen)) / N])
    classification = result([("observed", STRING), ("predicted_no_event", NUMBER), ("predicted_event", NUMBER), ("percent_correct", NUMBER)], crow)
    mrows = []
    if me != "none":
        fac = slope / N if me == "average" else float(dens(at / N @ b))
        mrows = [[n, me, fac * b[j]] for j, n in enumerate(m.names) if n != "(constant)"]
    margins = result([("term", STRING), ("at", STRING), ("effect_on_probability", NUMBER)], mrows)
    return {"coefficients": coefs, "fit": fit, "classification": classification, "marginal_effects": margins}
