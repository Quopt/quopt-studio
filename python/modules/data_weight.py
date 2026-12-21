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

Kind `combine`. The weight column is copied into `case_weight` (rescaled if
asked). The statistics steps read `case_weight` when their own weight is
empty (stats_common.weights, stats_frequencies.weights). Missing or negative
weights count 0. The summary gives Kish's effective sample size,
(sum w)² / sum w², and the design effect n / n_eff.
"""
import numpy as np

from qstudio.table import NUMBER
from stats_common import CASE_WEIGHT, column, numbers, stat_table, table, with_columns


def combine(params, ctx, inputs=None):
    T = table(inputs, "data.weight")
    wname = column(T, params.get("weight"), "weight", numeric=True)
    w = numbers(T, wname)
    w = np.where(np.isnan(w) | (w < 0), 0.0, w)
    if w.sum() <= 0:
        raise ValueError(f"weight: '{wname}' has no positive weights")
    how = params.get("normalise", "none")
    if how == "to_n":
        w = w * (len(w) / w.sum())
    elif how == "to_population":
        pop = params.get("population")
        if not pop or pop <= 0:
            raise ValueError("population: give the population total the weights should add up to")
        w = w * (float(pop) / w.sum())
    elif how != "none":
        raise ValueError("normalise must be none, to_n or to_population")
    pos = w[w > 0]
    neff = w.sum() ** 2 / (w ** 2).sum()
    summary = stat_table([("rows", float(len(w))), ("rows with weight 0", float((w == 0).sum())), ("sum of weights", float(w.sum())),
                          ("effective sample size (Kish)", float(neff)), ("design effect", float(len(pos) / neff)),
                          ("smallest weight", float(pos.min())), ("largest weight", float(pos.max())), ("mean weight", float(pos.mean()))])
    return {"data": with_columns(T, [(CASE_WEIGHT, NUMBER, w)]), "summary": summary}
