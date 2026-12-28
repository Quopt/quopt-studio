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

Kind `blocks`: the inputs are read whole (at most 1,000,000 rows each).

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

from qstudio.rows import Chain
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import per_value

INPUTS = ("data", "data2", "data3", "data4", "data5")


def _text(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 2**53 else repr(v)
    return str(v)


async def run(params, ctx, inputs):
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
        place = [dict(zip(cols, t.schema.names)) for t in tables]  # column of the result -> column of the table
    else:
        cols = []
        for t in tables:
            cols += [c for c in t.schema.names if c not in cols]
        place = [{c: c for c in t.schema.names} for t in tables]
    fields = [Field(c, NUMBER if {t.schema[p[c]].type for t, p in zip(tables, place) if c in p} == {NUMBER} else STRING) for c in cols]
    src = (params.get("source_column") or "").strip()
    if src:
        if src in cols:
            raise ValueError(f"source_column '{src}' is a column already; choose another name")
        fields.append(Field(src, STRING))
    schema = Schema(fields)

    def lined_up(t, p, name):
        def line_up(b):
            n, data = b.num_rows, {}
            for f in schema.fields[:len(cols)]:
                if f.name not in p:
                    data[f.name] = np.full(n, np.nan) if f.type == NUMBER else np.full(n, None, dtype=object)
                elif t.schema[p[f.name]].type == f.type:
                    data[f.name] = b[p[f.name]]
                else:
                    data[f.name] = np.array(per_value(_text, b[p[f.name]]), dtype=object)
            if src:
                data[src] = np.full(n, str(name), dtype=object)
            return Batch(schema, data)

        return t.map(schema, lambda: line_up)

    return {"data": Chain(schema, [lined_up(t, p, name) for t, p, name in zip(tables, place, labels)])}
