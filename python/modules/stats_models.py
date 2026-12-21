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
"""Shared parts of the regression steps (A17, A23): the rows used, the design
matrix and the kind of standard errors. Not a step itself (no JSON).
statsmodels is imported by the steps, inside their combine.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, design, is_missing, label, numbers, result, weights

ERRORS = ("ordinary", "HC0", "HC1", "HC2", "HC3", "clustered", "HAC")
COEF_COLS = [("term", STRING), ("coefficient", NUMBER), ("se", NUMBER), ("statistic", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)]


def prepare(T, params, step, y=None, extra=()):
    """y: the outcome array (float, NaN for missing). Returns a dict with y, X,
    names, w (weights), keep (the rows used), groups (cluster codes) and the
    statsmodels fit keywords for the chosen standard errors."""
    preds = list(params.get("predictors") or [])
    if not preds:
        raise ValueError("predictors: choose at least one column")
    X, names, keep = design(T, preds, params.get("categorical"), params.get("reference"), constant=params.get("_constant", True))
    keep &= ~np.isnan(y)
    w = weights(T, params.get("weight"))
    keep &= w > 0
    for e in extra:
        keep &= ~np.isnan(e)
    errors = params.get("errors", "ordinary")
    if errors not in ERRORS:
        raise ValueError(f"errors must be one of {', '.join(ERRORS)}")
    groups = None
    if errors == "clustered":
        cl = list(params.get("cluster") or [])
        if not cl or len(cl) > 2:
            raise ValueError("cluster: choose one or two columns that form the clusters")
        codes = []
        for c in cl:
            column(T, c, "cluster")
            vals = [None if is_missing(v) else label(v) for v in T[c].tolist()]
            keep &= np.array([v is not None for v in vals])
            lv = {v: i for i, v in enumerate(sorted({v for v in vals if v is not None}))}
            codes.append(np.array([lv.get(v, -1) for v in vals]))
        groups = np.column_stack(codes) if len(codes) == 2 else codes[0]
    if keep.sum() <= X.shape[1]:
        raise ValueError(f"{step}: {int(keep.sum())} rows with every value, too few for {X.shape[1]} terms")
    X = X[keep]
    for j, n in enumerate(names):
        if n != "(constant)" and np.ptp(X[:, j]) == 0:
            raise ValueError(f"predictors: '{n}' has the same value in every row used, so it explains nothing")
    if np.linalg.matrix_rank(X) < X.shape[1]:
        raise ValueError("predictors: some predictors are exact combinations of others (perfect collinearity); leave one out")
    fit_kw = {}
    if errors in ("HC0", "HC1", "HC2", "HC3"):
        fit_kw = {"cov_type": errors}
    elif errors == "clustered":
        fit_kw = {"cov_type": "cluster", "cov_kwds": {"groups": groups[keep]}}
    elif errors == "HAC":
        fit_kw = {"cov_type": "HAC", "cov_kwds": {"maxlags": int(params.get("lags", 1))}}
    return {"y": y[keep], "X": X, "names": names, "w": w[keep], "keep": keep, "fit_kw": fit_kw, "errors": errors}


def coef_rows(res, names, conf, transform=None):
    """One row per term from a statsmodels result; transform adds exp(coef) and its interval."""
    alpha = 1 - conf
    ci = np.asarray(res.conf_int(alpha))
    params, bse = np.asarray(res.params), np.asarray(res.bse)
    stat, p = np.asarray(res.tvalues), np.asarray(res.pvalues)
    rows = []
    for i, n in enumerate(names):
        r = [n, params[i], bse[i], stat[i], p[i], ci[i, 0], ci[i, 1]]
        if transform:
            r += [float(np.exp(params[i])), float(np.exp(ci[i, 0])), float(np.exp(ci[i, 1]))]
        rows.append(r)
    return rows


def outcome_numbers(T, name, what="outcome"):
    column(T, name, what, numeric=True)
    return numbers(T, name)
