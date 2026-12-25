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
"""ml.evaluate — measure a trained model on rows that hold the true target.

Kind combine; inputs model (from ml.train) and data. Outputs: metrics
(regression: R², MAE, RMSE, MAPE; classification: accuracy, balanced
accuracy, precision, recall, F1, AUC, log loss), confusion (actual × predicted
counts), curve (binary: the ROC curve per threshold; regression: actual,
predicted and residual per row) and calibration (binary: predicted against
observed share in ten bins).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import categories, numbers, result, table
from ml_common import load, metrics, predict_table


def combine(params, ctx, inputs=None):
    meta = load(table(inputs, "ml.evaluate", "model"))
    T = table(inputs, "ml.evaluate", "data")
    tg = meta["target"]
    if tg not in T.schema:
        raise ValueError(f"data: the rows need the true target '{tg}' to evaluate against")
    pred, P, _ = predict_table(meta, T)
    if meta["task"] == "regression":
        y = numbers(T, tg)
        ok = ~np.isnan(y)
        res = [[float(a), float(p), float(p - a)] for a, p in zip(y[ok], pred[ok])]
        return {"metrics": result([("metric", STRING), ("value", NUMBER)], [list(r) for r in metrics(meta, y, pred, None)]),
                "confusion": result([("actual", STRING), ("predicted", STRING), ("count", NUMBER)], []),
                "curve": result([("actual", NUMBER), ("predicted", NUMBER), ("residual", NUMBER)], res),
                "calibration": result([("bin", NUMBER), ("mean_predicted", NUMBER), ("observed", NUMBER), ("n", NUMBER)], [])}
    cl = meta["classes"]
    idx = {c: i for i, c in enumerate(cl)}
    levels, codes = categories(T, tg)
    place = np.array([idx.get(lv, np.nan) for lv in levels] + [np.nan], dtype=float)  # last: a missing value (code -1)
    y = place[codes]
    unknown = int((np.isnan(y) & (codes >= 0)).sum())
    if unknown:
        ctx.note(unknown_classes=unknown)
    ok = ~np.isnan(y)
    conf = [[cl[a], cl[p], int(np.sum((y[ok] == a) & (pred[ok] == p)))] for a in range(len(cl)) for p in range(len(cl))]
    curve, calib = [], []
    if len(cl) == 2:
        s, yy = P[ok, 1], y[ok].astype(int)
        n1, n0 = max(1, yy.sum()), max(1, (1 - yy).sum())
        ths = np.r_[np.inf, np.unique(s)[::-1]]
        s0, s1 = (np.sort(s[(yy == k) & ~np.isnan(s)]) for k in (0, 1))
        hit0, hit1 = (len(x) - np.searchsorted(x, ths, side="left") for x in (s0, s1))  # rows at or above each threshold
        curve = [[float(th) if np.isfinite(th) else None, float(a / n0), float(b / n1)] for th, a, b in zip(ths, hit0, hit1)]
        bins = np.minimum((s * 10).astype(int), 9)
        for b in range(10):
            m = bins == b
            if m.any():
                calib.append([b + 1, float(s[m].mean()), float(yy[m].mean()), int(m.sum())])
    return {"metrics": result([("metric", STRING), ("value", NUMBER)], [list(r) for r in metrics(meta, y, pred, P)]),
            "confusion": result([("actual", STRING), ("predicted", STRING), ("count", NUMBER)], conf),
            "curve": result([("threshold", NUMBER), ("false_positive_rate", NUMBER), ("true_positive_rate", NUMBER)], curve),
            "calibration": result([("bin", NUMBER), ("mean_predicted", NUMBER), ("observed", NUMBER), ("n", NUMBER)], calib)}
