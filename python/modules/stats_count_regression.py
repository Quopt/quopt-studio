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

Kind `combine` (A23, E3). Poisson is a generalised linear model (log link,
frequency weights, deviance and Pearson chi-square); the negative binomial
(NB2) and zero-inflated Poisson are fitted by maximum likelihood with
statsmodels, the negative binomial estimating its dispersion alpha. An
exposure column enters as log(exposure), so exp(coefficient) is a rate
ratio. Pearson chi-square / df well above 1 means overdispersion: use the
negative binomial.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, numbers, result, stat_table, table
from stats_models import coef_rows, outcome_numbers, prepare

FAMILIES = ("poisson", "negative_binomial", "zero_inflated_poisson")


def combine(params, ctx, inputs=None):
    import statsmodels.api as sm
    from statsmodels.discrete.count_model import ZeroInflatedPoisson
    from statsmodels.discrete.discrete_model import NegativeBinomial

    T = table(inputs, "stats.count_regression")
    out = params.get("outcome")
    y = outcome_numbers(T, out)
    ok = ~np.isnan(y)
    if (y[ok] < 0).any() or not np.allclose(y[ok], np.round(y[ok])):
        raise ValueError(f"outcome: '{out}' must hold counts: whole numbers of 0 or more")
    fam = params.get("family", "poisson")
    if fam not in FAMILIES:
        raise ValueError(f"family must be one of {', '.join(FAMILIES)}")
    ex = params.get("exposure") or ""
    expo = None
    if ex:
        column(T, ex, "exposure", numeric=True)
        expo = numbers(T, ex)
        if (expo[~np.isnan(expo)] <= 0).any():
            raise ValueError("exposure: every value must be above 0")
    d = prepare(T, params, "stats.count_regression", y, extra=[expo] if expo is not None else [])
    y, X, w = d["y"], d["X"], d["w"]
    off = np.log(expo[d["keep"]]) if expo is not None else None
    conf = float(params.get("confidence", 0.95))
    names = d["names"]
    if fam == "poisson":
        res = sm.GLM(y, X, family=sm.families.Poisson(), freq_weights=w, offset=off).fit(**d["fit_kw"])
        pearson = float(res.pearson_chi2)
        extra = [("deviance", float(res.deviance)), ("Pearson chi-square", pearson), ("df residual", float(res.df_resid)),
                 ("Pearson chi-square / df", pearson / res.df_resid if res.df_resid else None)]
    else:
        if not np.allclose(w, 1):
            raise ValueError("weight: the negative binomial and zero-inflated models take no weights here; use poisson, or repeat the rows")
        if fam == "negative_binomial":
            res = NegativeBinomial(y, X, loglike_method="nb2", offset=off).fit(disp=False, maxiter=200, **d["fit_kw"])
            names = names + ["alpha (dispersion)"]
            extra = [("alpha", float(res.params[-1]))]
        else:
            res = ZeroInflatedPoisson(y, X, exog_infl=np.ones((len(y), 1)), offset=off, inflation="logit").fit(disp=False, maxiter=200, **d["fit_kw"])
            names = ["zero inflation (constant)"] + names
            extra = [("share of zeros observed", float((y == 0).mean()))]
    rows = coef_rows(res, names, conf, transform=True)
    for r in rows:
        if r[0].startswith(("alpha", "zero inflation")):
            r[7:] = [None, None, None]
    coefs = result([("term", STRING), ("coefficient", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER),
                    ("rate_ratio", NUMBER), ("rr_ci_low", NUMBER), ("rr_ci_high", NUMBER)], rows)
    conv = getattr(res, "mle_retvals", None) or {}
    fit = stat_table([("n", float(w.sum())), ("converged (1 = yes)", 1.0 if conv.get("converged", True) else 0.0), ("log likelihood", float(res.llf)), *extra, ("AIC", float(res.aic)), ("BIC", float(res.bic)),
                      ("family: " + fam, None), ("exposure: " + (ex or "none"), None), ("standard errors: " + d["errors"], None)])
    return {"coefficients": coefs, "fit": fit}
