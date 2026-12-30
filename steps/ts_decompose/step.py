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
"""ts.decompose — trend, season and remainder of a series (STL, Cleveland et al. 1990).

Kind combine, per group. Output components: per period the value, trend,
seasonal and remainder (value = trend + seasonal + remainder); output
strength: the strength of trend and of season, 0 to 1 (Wang, Smith &
Hyndman 2006): F = max(0, 1 - Var(R) / Var(component + R)).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, numbers, result, table
from ts_common import season_guess, times


def combine(params, ctx, inputs=None):
    from statsmodels.tsa.seasonal import STL

    T = table(inputs, "ts.decompose")
    tcol = column(T, params.get("time"), "time")
    vcol = column(T, params.get("value"), "value", numeric=True)
    groups = list(params.get("group_by") or [])
    kind, ords = times(T[tcol].tolist())
    period = int(params.get("season") or 0) or season_guess(kind)
    if period < 2:
        raise ValueError("season: give the season length (12 for months, 4 for quarters, 7 for days in a week)")
    robust = bool(params.get("robust", False))
    y_all, tval = numbers(T, vcol), T[tcol].tolist()
    rows, strength = [], []
    for key, idx in group_index(T, groups).items():
        order = idx[np.argsort(ords[idx], kind="stable")]
        y = y_all[order]
        if np.isnan(y).any():
            raise ValueError(f"value: '{vcol}' has gaps; fill them first (ts.resample with fill)")
        if len(y) < 2 * period + 1:
            raise ValueError(f"group {', '.join(map(str, key)) or 'all'}: STL needs more than two seasons ({2 * period + 1} values), not {len(y)}")
        r = STL(y, period=period, robust=robust).fit()
        tr, se, re_ = np.asarray(r.trend), np.asarray(r.seasonal), np.asarray(r.resid)
        for i, j in enumerate(order):
            rows.append([*map(str, key), tval[j] if kind != "number" else float(ords[j]), float(y[i]), float(tr[i]), float(se[i]), float(re_[i])])
        ft = max(0.0, 1 - np.var(re_) / np.var(tr + re_))
        fs = max(0.0, 1 - np.var(re_) / np.var(se + re_))
        strength.append([*map(str, key), ft, fs, period, len(y)])
    tt = NUMBER if kind == "number" else STRING
    g = [(c, STRING) for c in groups]
    return {"components": result([*g, (tcol, tt), (vcol, NUMBER), ("trend", NUMBER), ("seasonal", NUMBER), ("remainder", NUMBER)], rows),
            "strength": result([*g, ("trend_strength", NUMBER), ("seasonal_strength", NUMBER), ("season", NUMBER), ("n", NUMBER)], strength)}
