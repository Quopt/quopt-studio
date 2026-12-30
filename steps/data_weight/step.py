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
"""data.weight — mark a case weight that every later statistics step uses.

Kind `blocks`. The weight column is copied into `case_weight` (rescaled if
asked). The statistics steps read `case_weight` when their own weight is
empty (stats_common.weights, stats_frequencies.weights). Missing or negative
weights count 0. The summary gives Kish's effective sample size,
(sum w)² / sum w², and the design effect n / n_eff.
"""
import numpy as np

from block_common import rowwise
from qstudio.table import NUMBER
from stats_common import CASE_WEIGHT, column, numbers, stat_table, table, with_columns


async def run(params, ctx, inputs):
    data = table(inputs, "data.weight")
    wname = column(data, params.get("weight"), "weight", numeric=True)
    how = params.get("normalise", "none")
    n = pos = 0
    total = squares = 0.0
    low, high = np.inf, -np.inf

    def weight(b):
        w = numbers(b, wname)
        return np.where(np.isnan(w) | (w < 0), 0.0, w)

    async for b in data:
        w = weight(b)
        some = w[w > 0]
        n, pos = n + len(w), pos + len(some)
        total, squares = total + float(w.sum()), squares + float((w ** 2).sum())
        if len(some):
            low, high = min(low, float(some.min())), max(high, float(some.max()))
    if total <= 0:
        raise ValueError(f"weight: '{wname}' has no positive weights")
    k = 1.0
    if how == "to_n":
        k = n / total
    elif how == "to_population":
        pop = params.get("population")
        if not pop or pop <= 0:
            raise ValueError("population: give the population total the weights should add up to")
        k = float(pop) / total
    elif how != "none":
        raise ValueError("normalise must be none, to_n or to_population")
    neff = total ** 2 / squares
    summary = stat_table([("rows", float(n)), ("rows with weight 0", float(n - pos)), ("sum of weights", total * k),
                          ("effective sample size (Kish)", neff), ("design effect", pos / neff),
                          ("smallest weight", low * k), ("largest weight", high * k), ("mean weight", total * k / pos)])
    return {"data": rowwise(data, lambda b: with_columns(b, [(CASE_WEIGHT, NUMBER, weight(b) * k)])), "summary": summary}
