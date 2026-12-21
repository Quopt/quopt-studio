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
"""stats.event_history — discrete-time event history analysis (Allison 1982;
Box-Steffensmeier & Jones 2004).

Input: one row per unit with its id, the period in which the event happened
or the unit was last seen, whether the event happened (or which kind of
event, for competing risks) and predictors. The step expands this to
person-period data (one row per unit and period at risk) and fits
  - one event type: a logit of the event in a period on the baseline (period
    dummies, a linear or a quadratic time trend) and the predictors;
  - competing risks: a multinomial logit with "no event" as the reference.
Units with the event leave the risk set after it; censored units after
their last period. Also: the life table (at risk, events and the hazard per
period and type).
"""
import math

import numpy as np

from econ_common import COEF_COLS, coef_rows
from qstudio.table import NUMBER, STRING
from stats_common import column, columns, design, is_missing, label, numbers, result, table

BASE = ("dummies", "linear", "quadratic")


def combine(params, ctx, inputs=None):
    import statsmodels.api as sm

    T = table(inputs, "Model event histories")
    tc = column(T, params.get("time"), "time", numeric=True)
    ec = column(T, params.get("event"), "event")
    preds = list(params.get("predictors") or [])
    base = params.get("baseline", "dummies")
    if base not in BASE:
        raise ValueError(f"baseline must be one of {', '.join(BASE)}")
    t = numbers(T, tc)
    ev = T[ec].tolist()
    X0, names, keep = design(T, preds, categorical=params.get("categorical") or [], constant=False) if preds else (np.empty((T.num_rows, 0)), [], np.ones(T.num_rows, dtype=bool))
    keep &= ~np.isnan(t) & np.array([not is_missing(v) for v in ev])
    if (t[keep] < 1).any() or not np.allclose(t[keep], np.round(t[keep])):
        raise ValueError("time must be whole periods from 1 (the period of the event or the last period seen)")
    none_vals = {"0", "0.0", "no", "none", "censored", "false", ""}
    kinds = [None if label(v).strip().lower() in none_vals else label(v) for v in ev]
    types = sorted({k for k, kp in zip(kinds, keep) if kp and k is not None})
    if not types:
        raise ValueError("event: no events (all rows are censored)")
    competing = len(types) > 1
    idx = np.where(keep)[0]
    P = int(t[keep].max())
    rows_t, rows_y, rows_x = [], [], []
    for i in idx:
        ti = int(t[i])
        for p in range(1, ti + 1):
            rows_t.append(p)
            rows_y.append(types.index(kinds[i]) + 1 if (p == ti and kinds[i] is not None) else 0)
            rows_x.append(X0[i])
    pt, py = np.array(rows_t), np.array(rows_y)
    PX = np.array(rows_x).reshape(len(rows_t), -1)
    if base == "dummies":
        periods = sorted(set(pt.tolist()))
        B = np.column_stack([(pt == p).astype(float) for p in periods])
        bnames = [f"period {p}" for p in periods]
        X = np.column_stack([B, PX]) if PX.size else B
        allnames = bnames + names
    else:
        cols_ = [np.ones(len(pt)), pt.astype(float)] + ([pt.astype(float) ** 2] if base == "quadratic" else [])
        bnames = ["(constant)", "time"] + (["time squared"] if base == "quadratic" else [])
        X = np.column_stack(cols_ + ([PX] if PX.size else []))
        allnames = bnames + names
    life = []
    for p in range(1, P + 1):
        m = pt == p
        at = int(m.sum())
        for k, ty in enumerate(types, 1):
            e = int((py[m] == k).sum())
            life.append([p, ty, at, e, e / at if at else None])
    coef = []
    if not competing:
        fit = sm.Logit((py > 0).astype(float), X).fit(disp=0, maxiter=200, method="newton")
        for r in coef_rows(allnames, fit.params, fit.bse, prefix=(types[0],)):
            coef.append(r + [math.exp(r[2]) if r[2] is not None and abs(r[2]) < 700 else None])
        ll = float(fit.llf)
    else:
        fit = sm.MNLogit(py, X).fit(disp=0, maxiter=300, method="newton")
        prm, bse = np.asarray(fit.params), np.asarray(fit.bse)
        for k, ty in enumerate(types):
            for r in coef_rows(allnames, prm[:, k], bse[:, k], prefix=(ty,)):
                coef.append(r + [math.exp(r[2]) if r[2] is not None and abs(r[2]) < 700 else None])
        ll = float(fit.llf)
    if hasattr(ctx, "note"):
        ctx.note(units=len(idx), person_periods=len(pt), types=len(types))
    return {
        "coefficients": result([("event_type", STRING)] + COEF_COLS + [("odds_ratio", NUMBER)], coef),
        "life_table": result([("period", NUMBER), ("event_type", STRING), ("at_risk", NUMBER), ("events", NUMBER), ("hazard", NUMBER)], life),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["units", len(idx)], ["person_periods", len(pt)], ["events", int((py > 0).sum())], ["event_types", len(types)], ["log_likelihood", ll]]),
    }
