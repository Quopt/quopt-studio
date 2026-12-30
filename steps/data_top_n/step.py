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

Kind `blocks`. Rows with a missing order value are never kept. Within a
group the rows come out from first to last place, with a column place;
groups come in the order they first appear.
"""
import numpy as np

from block_common import ROW, Segments, fields, group_keys, in_order, schema_with
from qstudio.keytable import Numbering
from qstudio.table import NUMBER, Batch
from stats_common import column, numbers, table


async def run(params, ctx, inputs):
    data = table(inputs, "data.top_n")
    c = column(data, params.get("order_by"), "order by", numeric=True)
    n = int(params.get("n", 5))
    if n < 1:
        raise ValueError("n: keep at least 1 row")
    big = params.get("largest", True)
    all_ties = params.get("ties", "first") == "keep_all"
    group = list(params.get("group_by") or [])
    for g in group:
        column(data, g, "group by")
    store, groups = ctx.store, Numbering()  # groups come in the order they first appear
    cols = [(f"c{i}", f.type) for i, f in enumerate(data.schema.fields)]
    best = store.sorter(fields(("g", NUMBER), ("key", NUMBER), (ROW, NUMBER), *cols), ["g", "key", ROW])
    at = 0
    async for b in data:
        x = numbers(b, c)
        g = groups.codes(group_keys(b, group)) if group else np.zeros(b.num_rows, dtype=np.int64)
        i = np.flatnonzero(~np.isnan(x))
        key = -x if big else x
        o = i[np.lexsort((key[i], g[i]))]
        # a row that is not among the first n of its group in this block is not among them in the table
        first = np.r_[True, g[o][1:] != g[o][:-1]] if len(o) else np.zeros(0, dtype=bool)
        start = np.maximum.accumulate(np.where(first, np.arange(len(o)), 0))
        nth = np.minimum(start + n - 1, len(o) - 1)
        may = (np.arange(len(o)) - start < n) | (all_ties & (g[o][nth] == g[o]) & (key[o][nth] == key[o]))
        o = o[may]
        best.add(Batch(best.schema, {"g": g[o].astype(float), "key": key[o], ROW: o + float(at), **{k: b[f.name][o] for (k, _), f in zip(cols, data.schema.fields)}}))
        at += b.num_rows
    schema = schema_with(data.schema, [("place", NUMBER)])
    out, nth, tie = store.keep(schema), {}, {}
    ordered = in_order(store, best, best.schema)
    for b, ((place, _, _), (same, _, _)) in Segments(store, ordered, [["g"], ["g", "key"]]):
        rank = place - same + 1.0
        keep = place < n if not all_ties else rank <= n
        d = b.filter(keep)
        cols_ = {f.name: d[k] for (k, _), f in zip(cols, data.schema.fields)}
        out.add(Batch(schema, {**cols_, "place": rank[keep]}))
    return {"data": out}
