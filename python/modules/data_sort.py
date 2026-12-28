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
"""data.sort — order rows by one or more columns.

Kind `blocks` with one input: the table is read whole (at most 1,000,000
rows, pipeline.SIM_INPUT_ROWS), because a sort needs every row before it can
give the first one.

The sort is stable: rows that tie on every sort column keep their original
order. Text is ordered by Unicode code point, so upper case comes before
lower case and accented letters after z, unless `ignore_case` is set (then
"apple" and "Apple" tie). Missing values go last (default) or first,
whatever the direction.
"""
from block_common import in_order

async def run(params, ctx, inputs):
    if "data" not in inputs:
        raise ValueError("data.sort needs an input table")
    data = inputs["data"]
    by = params.get("by") or []
    if not by:
        raise ValueError(f"name at least one column to sort by. Columns: {data.schema.names}")
    missing = params.get("missing", "last")
    if missing not in ("first", "last"):
        raise ValueError("missing must be 'first' or 'last'")
    keys = []
    for i, b in enumerate(by):
        col = b.get("column")
        if col not in data.schema:
            raise ValueError(f"by[{i}]: column '{col}' does not exist. Columns: {data.schema.names}")
        keys.append((col, {"descending": bool(b.get("descending", False)), "missing": missing, "fold": bool(params.get("ignore_case", False))}))
    rows = ctx.store.sorter(data.schema, keys)  # stable
    async for b in data:
        rows.add(b)
    return {"data": in_order(ctx.store, rows, data.schema)}
