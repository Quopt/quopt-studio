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
"""ts.forecast — forecast a time series with prediction intervals, per group.

Kind combine. Methods: auto (the ETS model with the lowest AICc), simple
exponential smoothing, Holt (damped trend), Holt-Winters (damped trend and an
additive season), ARIMA, and the benchmarks naive, seasonal naive, drift and
mean. Output forecast: the past values and the forecast with its interval, one
row per period; output fit: the model chosen per group.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, numbers, result, table
from ts_common import METHODS, future, label_of, season_guess, times


def combine(params, ctx, inputs=None):
    T = table(inputs, "ts.forecast")
    tcol = column(T, params.get("time"), "time")
    vcol = column(T, params.get("value"), "value", numeric=True)
    method = params.get("method", "auto")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    h = int(params.get("horizon", 12))
    if not 1 <= h <= 1000:
        raise ValueError("horizon: between 1 and 1000 periods")
    conf = float(params.get("confidence", 0.95))
    groups = list(params.get("group_by") or [])
    kind, ords = times(T[tcol].tolist())
    season = int(params.get("season") or 0) or season_guess(kind)
    y_all = numbers(T, vcol)
    tval = T[tcol].tolist()
    rows, fits = [], []
    for key, idx in group_index(T, groups).items():
        order = idx[np.argsort(ords[idx], kind="stable")]
        o, y = ords[order], y_all[order]
        ok = ~np.isnan(y)
        if ok.sum() < 3:
            raise ValueError(f"group {', '.join(map(str, key)) or 'all'}: fewer than three values to forecast from")
        if not ok.all():
            raise ValueError(f"value: '{vcol}' has gaps in group {', '.join(map(str, key)) or 'all'}; fill them first (ts.resample with fill)")
        if len(np.unique(o)) < len(o):
            raise ValueError(f"time: a period occurs twice in group {', '.join(map(str, key)) or 'all'}; aggregate per period first")
        mean, lo, hi, info = METHODS[method](y, h, conf, season)
        for i, j in enumerate(order):
            rows.append([*key, tval[j] if kind != "number" else float(o[i]), "actual", float(y[i]), None, None])
        for lab, m, a, b in zip(future(kind, o, h), mean, lo, hi):
            rows.append([*key, lab, "forecast", float(m), float(a), float(b)])
        fits.append([*key, info["method"], len(y), info.get("aicc"), info.get("sigma"), season or None])
    tt = NUMBER if kind == "number" else STRING
    forecast = result([*[(g, STRING) for g in groups], (tcol, tt), ("kind", STRING), (vcol, NUMBER), ("lower", NUMBER), ("upper", NUMBER)],
                      [[*(str(x) for x in r[:len(groups)]), *r[len(groups):]] for r in rows])
    fit = result([*[(g, STRING) for g in groups], ("method", STRING), ("n", NUMBER), ("aicc", NUMBER), ("sigma", NUMBER), ("season", NUMBER)],
                 [[*(str(x) for x in r[:len(groups)]), *r[len(groups):]] for r in fits])
    ctx.note(method=method, horizon=h, groups=len(fits))
    return {"forecast": forecast, "fit": fit}
