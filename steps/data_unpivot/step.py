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
"""data.unpivot — wide to long: many columns become key–value rows.

Kind `transform`: batch in, batch out (each row gives one row per
unpivoted column), so it streams through any size.

`keep` columns stay as they are; the `columns` (empty: every column not
kept) become two columns: `key_name` holds the old column name and
`value_name` its value. When the unpivoted columns mix numbers and text, the
value column is text. `drop_missing` leaves out rows whose value is missing.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import per_value


def init(params, schema):
    keep = params.get("keep") or []
    for c in keep:
        if c not in schema:
            raise ValueError(f"keep: column '{c}' does not exist. Columns: {schema.names}")
    cols = params.get("columns") or [c for c in schema.names if c not in keep]
    for c in cols:
        if c not in schema:
            raise ValueError(f"columns: column '{c}' does not exist. Columns: {schema.names}")
        if c in keep:
            raise ValueError(f"'{c}' is both kept and unpivoted")
    if not cols:
        raise ValueError("no columns to unpivot: every column is kept")
    kn = (params.get("key_name") or "key").strip()
    vn = (params.get("value_name") or "value").strip()
    if kn == vn:
        raise ValueError("key_name and value_name must differ")
    for n in (kn, vn):
        if n in keep:
            raise ValueError(f"'{n}' is a kept column already; choose another name")
    typ = NUMBER if all(schema[c].type == NUMBER for c in cols) else STRING
    fields = [schema[c] for c in keep] + [Field(kn, STRING), Field(vn, typ)]
    return {"keep": keep, "cols": cols, "kn": kn, "vn": vn, "typ": typ, "in": schema,
            "drop": bool(params.get("drop_missing", False)), "schema": Schema(fields)}


def output_schema(state):
    return state["schema"]


def _text(v, typ):
    if typ == STRING or v is None:
        return v
    if isinstance(v, float) and math.isnan(v):
        return None
    return str(int(v)) if float(v).is_integer() and abs(v) < 2**53 else repr(float(v))


def apply(state, batch):
    n, k = batch.num_rows, len(state["cols"])
    idx = np.repeat(np.arange(n), k)
    keys = np.array(state["cols"] * n, dtype=object)
    if state["typ"] == NUMBER:
        vals = np.column_stack([batch[c] for c in state["cols"]]).reshape(-1) if n else np.array([], dtype=float)
        miss = np.isnan(vals)
    else:
        vals = np.empty((n, k), dtype=object)
        for j, c in enumerate(state["cols"]):
            vals[:, j] = batch[c] if state["in"][c].type == STRING else per_value(lambda v: _text(v, NUMBER), batch[c])
        vals = vals.reshape(-1)
        miss = np.equal(vals, None)
    cols = {c: batch[c][idx] for c in state["keep"]}
    cols[state["kn"]] = keys
    cols[state["vn"]] = vals
    out = Batch(state["schema"], cols)
    return out.filter(~miss) if state["drop"] else out
