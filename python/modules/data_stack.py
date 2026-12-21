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
"""data.stack — append the rows of two to five tables.

Kind `combine`: the inputs are read whole (at most 1,000,000 rows each).

`match` "name" (default) lines up columns by name: the result has every
column of every table, in first-seen order, and a table without a column
gets missing values there. "position" lines them up by place: all tables
need the same number of columns, and the names of the first table are kept.
A column that is a number in one table and text in another becomes text.
`source_column` (empty: none) adds a column saying which table each row
came from, with the labels in `sources` (default: the input names).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

INPUTS = ("data", "data2", "data3", "data4", "data5")


def _as_text(a):
    out = []
    for v in a.tolist():
        if v is None or (isinstance(v, float) and math.isnan(v)):
            out.append(None)
        elif isinstance(v, float):
            out.append(str(int(v)) if v.is_integer() and abs(v) < 2**53 else repr(v))
        else:
            out.append(str(v))
    return np.array(out, dtype=object)


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    names = [n for n in INPUTS if n in inputs]
    if len(names) < 2:
        raise ValueError("connect at least two tables (data and data2)")
    tables = [inputs[n] for n in names]
    match = params.get("match", "name")
    if match not in ("name", "position"):
        raise ValueError("match must be 'name' or 'position'")
    labels = params.get("sources") or names
    if len(labels) < len(names):
        raise ValueError(f"sources: give a label for each of the {len(names)} tables")
    if match == "position":
        widths = {len(t.schema) for t in tables}
        if len(widths) > 1:
            raise ValueError(f"match by position needs the same number of columns in every table; they have {sorted(widths)}")
        cols = tables[0].schema.names
        aligned = [{cols[i]: (t.schema.fields[i].type, t[t.schema.fields[i].name]) for i in range(len(cols))} for t in tables]
    else:
        cols = []
        for t in tables:
            cols += [c for c in t.schema.names if c not in cols]
        aligned = [{c: (t.schema[c].type, t[c]) for c in t.schema.names} for t in tables]
    fields, data = [], {}
    for c in cols:
        types = {a[c][0] for a in aligned if c in a}
        typ = NUMBER if types == {NUMBER} else STRING
        parts = []
        for t, a in zip(tables, aligned):
            if c not in a:
                parts.append(np.full(t.num_rows, np.nan) if typ == NUMBER else np.array([None] * t.num_rows, dtype=object))
            else:
                parts.append(a[c][1] if a[c][0] == typ else _as_text(a[c][1]))
        fields.append(Field(c, typ))
        data[c] = np.concatenate(parts) if parts else np.array([])
    src = (params.get("source_column") or "").strip()
    if src:
        if src in cols:
            raise ValueError(f"source_column '{src}' is a column already; choose another name")
        fields.append(Field(src, STRING))
        data[src] = np.array([str(labels[i]) for i, t in enumerate(tables) for _ in range(t.num_rows)], dtype=object)
    return {"data": Batch(Schema(fields), data)}
