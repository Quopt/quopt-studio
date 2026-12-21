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
"""data.rank — rank, dense rank, percent rank, percentile rank and n-tiles.

Kind `combine`, per group. Missing values get no rank. rank: ties as chosen
(average, as SPSS RANK's default MEAN). percent_rank: (rank - 1) / (n - 1)
with the lowest rank of ties. percentile: the mid-point definition,
100 × (number below + half the number equal) / n. ntile: floor(n_tiles ×
(rank - 1) / n) + 1 in row order of the sorted values, as SQL NTILE.
"""
import numpy as np

from qstudio.table import NUMBER
from stats_common import column, group_index, numbers, table, with_columns

METHODS = ("rank", "dense", "percent_rank", "percentile", "ntile")


def combine(params, ctx, inputs=None):
    from scipy.stats import rankdata

    T = table(inputs, "data.rank")
    c = column(T, params.get("column"), "column", numeric=True)
    m = params.get("method", "rank")
    if m not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    ties = params.get("ties", "average")
    if ties not in ("average", "min", "max", "first"):
        raise ValueError("ties must be average, min, max or first")
    x = numbers(T, c)
    if params.get("descending"):
        x = -x
    out = np.full(T.num_rows, np.nan)
    for idx in group_index(T, params.get("group_by")).values():
        ok = idx[~np.isnan(x[idx])]
        v = x[ok]
        n = len(v)
        if not n:
            continue
        if m == "rank":
            r = rankdata(v, method="ordinal" if ties == "first" else ties)
        elif m == "dense":
            r = rankdata(v, method="dense")
        elif m == "percent_rank":
            r = (rankdata(v, method="min") - 1) / (n - 1) if n > 1 else np.zeros(1)
        elif m == "percentile":
            below = rankdata(v, method="min") - 1
            equal = rankdata(v, method="max") - below
            r = 100 * (below + equal / 2) / n
        else:
            k = int(params.get("n", 4))
            r = np.floor(k * (rankdata(v, method="ordinal") - 1) / n) + 1
        out[ok] = r
    into = params.get("into") or f"{m}_{c}"
    return {"data": with_columns(T, [(into, NUMBER, out)])}
