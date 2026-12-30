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
"""data.distinct — keep one row per combination of key columns.

Kind `blocks`: the rows are read in blocks (qstudio/rows.py).

`keys` are the columns that make a row unique (empty: all columns, so only
exact duplicates go). `keep` "first" keeps the first row of each
combination, "last" the last; the kept rows stay in their original order.
Missing values count as equal to each other, as in SQL DISTINCT.
"""
import numpy as np

from block_common import ROW, fields, in_order, pick_rows
from qstudio.table import NUMBER, Batch


async def run(params, ctx, inputs):
    if "data" not in inputs:
        raise ValueError("data.distinct needs an input table")
    data = inputs["data"]
    keys = params.get("keys") or data.schema.names
    for c in keys:
        if c not in data.schema:
            raise ValueError(f"keys: column '{c}' does not exist. Columns: {data.schema.names}")
    keep = params.get("keep", "first")
    if keep not in ("first", "last"):
        raise ValueError("keep must be 'first' or 'last'")
    seen = ctx.store.key_table([data.schema[c].type for c in keys], ["min" if keep == "first" else "max"])
    at = 0
    async for b in data:
        seen.add([b[c] for c in keys], [np.arange(at, at + b.num_rows, dtype=float)])
        at += b.num_rows
    rows = ctx.store.sorter(fields((ROW, NUMBER)), [ROW])
    for (r,) in seen.unordered():
        rows.add(Batch(rows.schema, {ROW: r}))
    return {"data": pick_rows(data, in_order(ctx.store, rows, rows.schema))}
