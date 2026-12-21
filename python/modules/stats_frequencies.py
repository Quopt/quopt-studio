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

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows).

One row per value: count, percent (of all rows), valid percent (of the
rows with a value) and cumulative percent (of the valid percent, in table
order). Missing values form the last row, "(missing)", when
`include_missing` is on; they have a percent but no valid percent. With a
`weight` column every row counts its weight (rows with a missing or
negative weight are left out). `sort`: by value (default), or by count,
largest first.
"""
import math

import numpy as np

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


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("stats.frequencies needs an input table")
    T = inputs["data"]
    col = params.get("column")
    if col not in T.schema:
        raise ValueError(f"column '{col}' does not exist. Columns: {T.schema.names}")
    sort = params.get("sort", "value")
    if sort not in ("value", "count"):
        raise ValueError("sort must be 'value' or 'count'")
    w = weights(T, params.get("weight"))
    num = T.schema[col].type == NUMBER
    counts, miss = {}, 0.0
    for v, wi in zip(T[col].tolist(), w):
        if v is None or (isinstance(v, float) and math.isnan(v)):
            miss += wi
        else:
            counts[v] = counts.get(v, 0.0) + wi
    total = sum(counts.values()) + miss
    valid = sum(counts.values())
    items = sorted(counts.items(), key=(lambda kv: (-kv[1], str(kv[0]))) if sort == "count" else (lambda kv: kv[0]))
    out, cum = [], 0.0
    for v, c in items:
        vp = 100 * c / valid if valid else None
        cum += vp or 0.0
        out.append([_label(v), c, 100 * c / total if total else None, vp, cum])
    if params.get("include_missing", True) and miss:
        out.append([MISSING, miss, 100 * miss / total, None, None])
    out.append(["Total", total, 100.0 if total else None, 100.0 if valid else None, None])
    schema = Schema([Field(col, STRING), Field("count", NUMBER), Field("percent", NUMBER), Field("valid_percent", NUMBER), Field("cumulative_percent", NUMBER)])
    return {"table": Batch.from_rows(schema, out)}
