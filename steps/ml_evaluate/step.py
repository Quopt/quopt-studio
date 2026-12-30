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

Kind `blocks`; inputs model (from ml.train) and data. Outputs: metrics
(regression: R², MAE, RMSE, MAPE; classification: accuracy, balanced
accuracy, precision, recall, F1, AUC, log loss), confusion (actual × predicted
counts), curve (binary: the ROC curve per threshold; regression: actual,
predicted and residual per row) and calibration (binary: predicted against
observed share in ten bins).
"""
import numpy as np

from block_common import fields
from qstudio.store import empty
from qstudio.table import NUMBER, STRING, Batch
from stats_common import categories, numbers, result, table
from ml_common import Scores, load, predict_table


async def run(params, ctx, inputs=None):
    meta = load(await table(inputs, "ml.evaluate", "model").table())
    T = table(inputs, "ml.evaluate", "data")
    tg = meta["target"]
    if tg not in T.schema:
        raise ValueError(f"data: the rows need the true target '{tg}' to evaluate against")
    predict_table(meta, empty(T.schema))  # says which column is not there
    cl, S = meta["classes"], Scores(ctx.store, meta)
    if meta["task"] == "regression":
        schema = fields(("actual", NUMBER), ("predicted", NUMBER), ("residual", NUMBER))

        def pairs(b):
            y, pred = numbers(b, tg), predict_table(meta, b)[0]
            return Batch(schema, {"actual": y, "predicted": pred, "residual": pred - y}).filter(~np.isnan(y))

        async for b in T:
            got = pairs(b)
            S.add(got["actual"], got["predicted"], None)
        return {"metrics": result([("metric", STRING), ("value", NUMBER)], [list(r) for r in S.rows()]),
                "confusion": result([("actual", STRING), ("predicted", STRING), ("count", NUMBER)], []),
                "curve": T.map(schema, lambda: pairs),
                "calibration": result([("bin", NUMBER), ("mean_predicted", NUMBER), ("observed", NUMBER), ("n", NUMBER)], [])}
    idx, unknown = {c: i for i, c in enumerate(cl)}, 0
    async for b in T:
        levels, codes = categories(b, tg)
        y = np.array([idx.get(lv, np.nan) for lv in levels] + [np.nan], dtype=float)[codes]  # last: a missing value (code -1)
        unknown += int((np.isnan(y) & (codes >= 0)).sum())
        pred, P, _ = predict_table(meta, b)
        S.add(y, pred, P)
    if unknown:
        ctx.note(unknown_classes=unknown)
    conf = [[cl[a], cl[p], int(S.seen[a, p])] for a in range(len(cl)) for p in range(len(cl))]
    curve, calib = ctx.store.keep(fields(("threshold", NUMBER), ("false_positive_rate", NUMBER), ("true_positive_rate", NUMBER))), []
    if len(cl) == 2:
        n = np.maximum(1, S.seen.sum(axis=1))
        hits, bins = S.seen.sum(axis=1), np.zeros((3, 10))  # rows at or above each threshold
        for (s,), sides in S.by_score.blocks():  # from the lowest score to the highest; the curve goes the other way
            at = [h - np.cumsum(c) + c for h, c in zip(hits, sides)]
            hits = np.array([a[-1] - c[-1] for a, c in zip(at, sides)])
            curve.add(Batch(curve.schema, dict(zip(curve.schema.names, (s[::-1], at[0][::-1] / n[0], at[1][::-1] / n[1])))))
            where, rows = np.minimum((s * 10).astype(int), 9), sides[0] + sides[1]
            bins += [np.bincount(where, weights=v, minlength=10) for v in (rows, rows * s, sides[1])]
        curve.add(Batch(curve.schema, dict(zip(curve.schema.names, (np.array([np.nan]), np.zeros(1), np.zeros(1))))))
        curve.flip()
        calib = [[b + 1, float(s / k), float(y / k), int(k)] for b, (k, s, y) in enumerate(bins.T) if k]
    return {"metrics": result([("metric", STRING), ("value", NUMBER)], [list(r) for r in S.rows()]),
            "confusion": result([("actual", STRING), ("predicted", STRING), ("count", NUMBER)], conf),
            "curve": curve,
            "calibration": result([("bin", NUMBER), ("mean_predicted", NUMBER), ("observed", NUMBER), ("n", NUMBER)], calib)}
