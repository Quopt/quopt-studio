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
"""stats.frequencies — frequency table of one column, as SPSS shows it.

Kind `blocks`: the rows are read in blocks (qstudio/rows.py).

One row per value: count, percent (of all rows), valid percent (of the
rows with a value) and cumulative percent (of the valid percent, in table
order). Missing values form the last row, "(missing)", when
`include_missing` is on; they have a percent but no valid percent. With a
`weight` column every row counts its weight (rows with a missing or
negative weight are left out). `sort`: by value (default), or by count,
largest first.
"""

import numpy as np

from block_common import fields, tidy
from qstudio.table import NUMBER, STRING, Batch, Field, Schema

MISSING = "(missing)"


def _label(v):
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 2**53 else repr(v)
    return str(v)


def weights(T, weight):
    if not weight and "case_weight" in T.schema:  # set by data.weight (A17): every later step uses it
        weight = "case_weight"
    if not weight:
        return np.ones(T.num_rows)
    if weight not in T.schema:
        raise ValueError(f"weight: column '{weight}' does not exist. Columns: {T.schema.names}")
    if T.schema[weight].type != NUMBER:
        raise ValueError(f"weight: '{weight}' must be a number column")
    w = T[weight].astype(float)
    return np.where(np.isnan(w) | (w < 0), 0.0, w)


async def run(params, ctx, inputs):
    if "data" not in inputs:
        raise ValueError("stats.frequencies needs an input table")
    data = inputs["data"]
    col = params.get("column")
    if col not in data.schema:
        raise ValueError(f"column '{col}' does not exist. Columns: {data.schema.names}")
    sort = params.get("sort", "value")
    if sort not in ("value", "count"):
        raise ValueError("sort must be 'value' or 'count'")
    typ = data.schema[col].type
    counts = ctx.store.key_table([typ], ["sum"])
    valid = miss = 0.0
    async for b in data:
        w = weights(b, params.get("weight"))
        there = ~np.isnan(b[col]) if typ == NUMBER else np.not_equal(b[col], None).astype(bool)
        valid, miss = valid + float(w[there].sum()), miss + float(w[~there].sum())
        counts.add([b[col][there]], [w[there]])
    total = valid + miss

    def in_table_order():
        """(values, counts) in blocks."""
        if sort == "value":
            for (v,), (c,) in counts.blocks():
                yield v, c
            return
        by_count = ctx.store.sorter(fields(("v", typ), ("text", STRING), ("c", NUMBER), ("order", NUMBER)), [("order", {"descending": True}), "text"])
        for (v,), (c,) in counts.blocks():
            by_count.add(Batch(by_count.schema, {"v": v, "text": np.array([str(x) for x in v.tolist()], dtype=object), "c": c, "order": tidy(c)}))
        for b in by_count.blocks():
            yield b["v"], b["c"]

    schema = Schema([Field(col, STRING), Field("count", NUMBER), Field("percent", NUMBER), Field("valid_percent", NUMBER), Field("cumulative_percent", NUMBER)])
    out, before = ctx.store.keep(schema), 0.0
    for v, c in in_table_order():
        run_ = np.cumsum(c) + before
        before = run_[-1]
        out.add(Batch(schema, {col: np.array([_label(x) for x in v.tolist()], dtype=object), "count": c, "percent": 100 * c / total if total else np.full(len(c), np.nan),
                               "valid_percent": 100 * c / valid if valid else np.full(len(c), np.nan), "cumulative_percent": 100 * run_ / valid if valid else np.zeros(len(c))}))
    last = []
    if params.get("include_missing", True) and miss:
        last.append([MISSING, miss, 100 * miss / total, None, None])
    last.append(["Total", total, 100.0 if total else None, 100.0 if valid else None, None])
    out.add(Batch.from_rows(schema, last))
    return {"table": out}
