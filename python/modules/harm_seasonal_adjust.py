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
"""harm.seasonal_adjust — a visible seasonal-adjustment correction (ADR-0036)
by STL (Cleveland, Cleveland, McRae & Terpenning 1990), per group.

Statistical offices adjust with X-13ARIMA-SEATS or TRAMO-SEATS, with
calendar and outlier corrections; those do not run in the browser. This
step's result is therefore an approximation of the office's own adjusted
series, and says so in its output. Multiplicative seasonality (season
proportional to the level) is handled on logarithms. When the office's own
adjusted series is given, the step reports how far the approximation is
from it.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, numbers, result, table, with_columns
from ts_common import season_guess, times

NOTE = "approximation by STL; the office adjusts with X-13ARIMA-SEATS or TRAMO-SEATS"


def combine(params, ctx, inputs=None):
    from statsmodels.tsa.seasonal import STL

    T = table(inputs, "Adjust for season")
    tc = column(T, params.get("time"), "time")
    vc = column(T, params.get("value"), "value", numeric=True)
    oc = params.get("official")
    if oc:
        column(T, oc, "official", numeric=True)
    kind, ords = times(T[tc].tolist())
    period = int(params.get("period") or season_guess(kind))
    if period < 2:
        raise ValueError("period: months (12) or quarters (4), or give the period")
    model = params.get("model", "additive")
    y = numbers(T, vc)
    if model == "multiplicative" and np.nanmin(y) <= 0:
        raise ValueError("model: multiplicative needs values above zero")
    sw = params.get("seasonal_window") or 7
    if sw % 2 == 0:
        sw += 1
    adj = np.full(T.num_rows, np.nan); tr = adj.copy(); se = adj.copy(); re = adj.copy()
    comp = []
    for key, idx in group_index(T, params.get("group_by")).items():
        order = idx[np.argsort(ords[idx])]
        o = ords[order]
        if np.any(np.diff(o) != 1):
            raise ValueError(f"group {', '.join(map(str, key)) or 'all'}: the periods must be consecutive without gaps")
        v = y[order]
        if np.isnan(v).any():
            raise ValueError(f"group {', '.join(map(str, key)) or 'all'}: empty values; fill them first")
        if len(v) < 2 * period + 1:
            raise ValueError(f"group {', '.join(map(str, key)) or 'all'}: STL needs at least {2 * period + 1} values, not {len(v)}")
        w = np.log(v) if model == "multiplicative" else v
        r = STL(w, period=period, seasonal=int(sw), robust=bool(params.get("robust", True))).fit()
        if model == "multiplicative":
            a, t_, s_, e_ = np.exp(w - r.seasonal), np.exp(r.trend), np.exp(r.seasonal), np.exp(r.resid)
        else:
            a, t_, s_, e_ = w - r.seasonal, r.trend, r.seasonal, r.resid
        adj[order], tr[order], se[order], re[order] = a, t_, s_, e_
        if oc:
            off = numbers(T, oc)[order]
            m = ~np.isnan(off)
            d = a[m] - off[m]
            comp.append([", ".join(map(str, key)) or "all", int(m.sum()), float(np.mean(np.abs(d))), float(np.max(np.abs(d))), float(np.mean(d)),
                         float(np.corrcoef(np.diff(a[m]), np.diff(off[m]))[0, 1]) if m.sum() > 2 else None])
    if hasattr(ctx, "note"):
        ctx.note(period=period, model=model, note=NOTE)
    out = {
        "data": with_columns(T, [(f"{vc}_sa", NUMBER, adj), (f"{vc}_trend", NUMBER, tr), (f"{vc}_seasonal", NUMBER, se), (f"{vc}_remainder", NUMBER, re)]),
        "summary": result([("statistic", STRING), ("value", NUMBER), ("text", STRING)], [["period", period, ""], ["seasonal_window", sw, ""], ["model", None, model], ["method", None, NOTE]]),
    }
    if oc:
        out["comparison"] = result([("group", STRING), ("periods", NUMBER), ("mean_abs_difference", NUMBER), ("max_abs_difference", NUMBER), ("mean_difference", NUMBER), ("correlation_of_changes", NUMBER)], comp)
    return out
