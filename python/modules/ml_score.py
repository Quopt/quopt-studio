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
from stats_common import table, with_columns
from ml_common import load, pred_columns, predict_table


def combine(params, ctx, inputs=None):
    meta = load(table(inputs, "ml.score", "model"))
    T = table(inputs, "ml.score", "data")
    pred, P, unknown = predict_table(meta, T)
    into = (params.get("into") or "prediction").strip()
    if unknown:
        ctx.note(unknown_values=unknown, warning="some text values were not seen in training; they count as none of the known values")
    return {"data": with_columns(T, pred_columns(meta, pred, P, into))}
