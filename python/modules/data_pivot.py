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
"""data.pivot — long to wide: one column per value of a key.

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows).

Rows are grouped by the `rows` columns; every value of the `key` column
becomes a column holding the `values` of that group and key, combined by
`fn` when a group has the key more than once (sum by default; count counts
rows). A combination that does not occur is missing. New columns are
sorted by key value; at most `max_columns` (default 200) are made, to stop a
column explosion when the key has many values.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

FNS = ("sum", "mean", "count", "min", "max", "first")


def _key(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    return v


def _label(v):
    if v is None:
        return "(missing)"
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 2**53 else repr(v)
    return str(v)


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("data.pivot needs an input table")
    T = inputs["data"]
    rows = params.get("rows") or []
    key, val = params.get("key"), params.get("values")
    fn = params.get("fn", "sum")
    if fn not in FNS:
        raise ValueError(f"fn must be one of {', '.join(FNS)}")
    for c in rows + [key]:
        if c not in T.schema:
            raise ValueError(f"column '{c}' does not exist. Columns: {T.schema.names}")
    if fn != "count":
        if val not in T.schema:
            raise ValueError(f"values: column '{val}' does not exist. Columns: {T.schema.names}")
        if fn not in ("first",) and T.schema[val].type != NUMBER:
            raise ValueError(f"a {fn} needs numbers; '{val}' holds text. Use first or count")
    if key in rows:
        raise ValueError(f"'{key}' cannot be both a row column and the key")
    keys = sorted({_key(v) for v in T[key].tolist()}, key=lambda v: (v is None, isinstance(v, str), v if v is not None else 0))
    limit = int(params.get("max_columns", 200))
    if len(keys) > limit:
        raise ValueError(f"'{key}' has {len(keys)} values, more than max_columns ({limit}): pivoting would make that many columns. Filter or recode the key first, or raise max_columns")
    labels = [_label(k) for k in keys]
    clash = [l for l in labels if l in rows]
    if clash:
        raise ValueError(f"a new column would be called '{clash[0]}', like a row column; rename that column first")
    groups, order = {}, []
    rv = list(zip(*[T[c].tolist() for c in rows])) if rows else [()] * T.num_rows
    kv = T[key].tolist()
    vv = T[val].tolist() if fn != "count" else [1.0] * T.num_rows
    for g, k, v in zip(rv, kv, vv):
        g = tuple(_key(x) for x in g)
        if g not in groups:
            groups[g] = {}
            order.append(g)
        cell = groups[g].setdefault(_key(k), [])
        if fn == "count" or not (v is None or (isinstance(v, float) and math.isnan(v))):
            cell.append(v)
    out_num = fn != "first" or T.schema[val].type == NUMBER

    def agg(vals):
        if fn == "count":
            return float(len(vals))
        if not vals:
            return np.nan if out_num else None
        if fn == "first":
            return vals[0]
        a = np.array(vals, dtype=float)
        return float({"sum": np.sum, "mean": np.mean, "min": np.min, "max": np.max}[fn](a))

    fields = [T.schema[c] for c in rows] + [Field(l, NUMBER if out_num else STRING) for l in labels]
    data = {c: np.array([g[i] for g in order], dtype=float if T.schema[c].type == NUMBER else object) for i, c in enumerate(rows)}
    for k, l in zip(keys, labels):
        vals = [agg(groups[g][k]) if k in groups[g] else (np.nan if out_num and fn != "count" else (0.0 if fn == "count" else None)) for g in order]
        data[l] = np.array([np.nan if v is None and out_num else v for v in vals], dtype=float if out_num else object)
    return {"data": Batch(Schema(fields), data)}
