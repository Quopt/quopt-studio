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
"""ml.score — apply a trained model (the model output of ml.train) to new
rows: adds the prediction and, for classification, the probability of each
class. Needs only NumPy: the model table holds everything.
"""
from block_common import rowwise
from stats_common import table, with_columns
from ml_common import encode, load, pred_columns, predict_table


async def run(params, ctx, inputs=None):
    meta = load(await table(inputs, "ml.score", "model").table())
    data = table(inputs, "ml.score", "data")
    into = (params.get("into") or "prediction").strip()
    unknown = 0
    if any(s["kind"] != "number" for s in meta["features"]):  # only a text can be one the training did not have
        async for b in data:
            unknown += encode(b, meta["features"])[1]
    if unknown:
        ctx.note(unknown_values=unknown, warning="some text values were not seen in training; they count as none of the known values")

    def predictions(b):
        pred, P, _ = predict_table(meta, b)
        return with_columns(b, pred_columns(meta, pred, P, into))

    return {"data": rowwise(data, predictions)}
