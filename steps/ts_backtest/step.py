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
"""ts.backtest — compare forecast methods by rolling-origin evaluation
(Tashman 2000; Hyndman & Athanasopoulos §5.10).

Kind combine. For each of the last `folds` origins the methods are fitted on
the data up to that origin and forecast `horizon` periods, which are compared
with what happened. Output accuracy: per method MAE, RMSE, MAPE, MASE (scaled
by the in-sample naive or seasonal-naive error of the first training set) and
the share of actual values inside the prediction interval; output errors: each
forecast against the actual value.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, numbers, result, table
from ts_common import METHODS, label_of, season_guess, times


def combine(params, ctx, inputs=None):
    T = table(inputs, "ts.backtest")
    tcol = column(T, params.get("time"), "time")
    vcol = column(T, params.get("value"), "value", numeric=True)
    methods = list(params.get("methods") or ["naive", "seasonal_naive", "drift", "auto"])
    for m in methods:
        if m not in METHODS:
            raise ValueError(f"methods: '{m}' is not one of {', '.join(METHODS)}")
    h = int(params.get("horizon", 1))
    folds = int(params.get("folds", 8))
    conf = float(params.get("confidence", 0.95))
    kind, ords = times(T[tcol].tolist())
    season = int(params.get("season") or 0) or season_guess(kind)
    order = np.argsort(ords, kind="stable")
    y, o = numbers(T, vcol)[order], ords[order]
    if np.isnan(y).any():
        raise ValueError(f"value: '{vcol}' has gaps; fill them first")
    n = len(y)
    first = n - h - folds + 1
    if first < max(4, 2 * season if "seasonal_naive" in methods else 4):
        raise ValueError(f"too few values: {folds} folds of {h} periods need more history than {n} values; lower folds or horizon")
    m_ = season if season > 1 else 1
    train0 = y[:first]
    scale = float(np.mean(np.abs(train0[m_:] - train0[:-m_]))) if len(train0) > m_ else float("nan")
    errs, acc = [], []
    for meth in methods:
        e, pe, inside = [], [], []
        for f in range(folds):
            cut = first + f
            try:
                mean, lo, hi, _ = METHODS[meth](y[:cut], h, conf, season)
            except Exception as ex:  # a method that cannot fit this history: say so in the table
                ctx.note(**{f"{meth}_fold{f}": str(ex)[:120]})
                continue
            for k in range(h):
                a = y[cut + k]
                e.append(mean[k] - a)
                if a != 0:
                    pe.append(abs((mean[k] - a) / a))
                inside.append(lo[k] <= a <= hi[k])
                errs.append([meth, label_of(kind, o[cut - 1]), k + 1, label_of(kind, o[cut + k]), float(a), float(mean[k]), float(lo[k]), float(hi[k])])
        if not e:
            acc.append([meth, None, None, None, None, None, 0])
            continue
        e = np.array(e)
        mae = float(np.mean(np.abs(e)))
        acc.append([meth, mae, float(np.sqrt(np.mean(e ** 2))), 100 * float(np.mean(pe)) if pe else None,
                    mae / scale if scale and math.isfinite(scale) else None, float(np.mean(inside)), len(e)])
    ranked = sorted([a for a in acc if a[4] is not None or a[1] is not None], key=lambda a: a[4] if a[4] is not None else a[1])
    for i, a in enumerate(ranked):
        a.append(i + 1)
    for a in acc:
        if len(a) == 7:
            a.append(None)
    tt = STRING
    return {"accuracy": result([("method", STRING), ("mae", NUMBER), ("rmse", NUMBER), ("mape", NUMBER), ("mase", NUMBER), ("coverage", NUMBER), ("n", NUMBER), ("rank", NUMBER)], acc),
            "errors": result([("method", STRING), ("origin", tt), ("step", NUMBER), (tcol, tt), ("actual", NUMBER), ("forecast", NUMBER), ("lower", NUMBER), ("upper", NUMBER)],
                             [[r[0], str(r[1]), r[2], str(r[3]), *r[4:]] for r in errs])}
