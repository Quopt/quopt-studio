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
"""data.top_n — the n rows with the largest or smallest value per group.

Kind `combine`. Rows with a missing order value are never kept. Within a
group the rows come out from first to last place, with a column place;
groups come in the order they first appear.
"""
import numpy as np

from qstudio.table import NUMBER
from stats_common import column, group_index, keep_rows, numbers, table, with_columns


def combine(params, ctx, inputs=None):
    T = table(inputs, "data.top_n")
    c = column(T, params.get("order_by"), "order by", numeric=True)
    n = int(params.get("n", 5))
    if n < 1:
        raise ValueError("n: keep at least 1 row")
    x = numbers(T, c)
    big = params.get("largest", True)
    keep, place = [], []
    for idx in group_index(T, params.get("group_by")).values():
        ok = idx[~np.isnan(x[idx])]
        key = -x[ok] if big else x[ok]
        o = ok[np.argsort(key, kind="stable")]
        if not len(o):  # a group without a value has no rows to keep
            continue
        cut = o[:n]
        if params.get("ties", "first") == "keep_all" and len(o) > n:
            last = x[o[n - 1]]
            cut = o[: n + int(np.sum(x[o[n:]] == last))]
        vals = x[cut]
        pl = [1]
        for i in range(1, len(cut)):
            pl.append(pl[-1] if vals[i] == vals[i - 1] else i + 1)
        keep += list(cut)
        place += pl
    out = keep_rows(T, np.array(keep, dtype=int))
    return {"data": with_columns(out, [("place", NUMBER, np.array(place, dtype=float))])}
