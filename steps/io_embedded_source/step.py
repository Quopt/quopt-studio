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
"""io.embedded_source: a small table stored in the model file (kind `source`).

SPEC-004 lets a model carry its own data (`data.<name>.embedded`), for example
the World3 constants and lookup tables. The page replaces the data name by the
table itself before the run, so this module only turns rows into batches.
Columns are given as names (types inferred: a column is a number when every
non-empty value is a number) or as {name, type}. A number in a column of texts
is a text there, as in every other source.
"""
from qstudio.table import NUMBER, STRING, TYPES, Batch, Field, Schema
from source_common import as_text


def _schema(table):
    cols = table.get("columns")
    rows = table.get("rows")
    if not isinstance(cols, list) or not cols or not isinstance(rows, list):
        raise ValueError("an embedded table needs 'columns' (a list) and 'rows' (a list of lists)")
    fields = []
    for i, c in enumerate(cols):
        if isinstance(c, dict):
            if c.get("type", NUMBER) not in TYPES:
                raise ValueError(f"column {c.get('name')!r}: type must be one of {TYPES}")
            fields.append(Field(str(c["name"]), c.get("type", NUMBER)))
            continue
        vals = [r[i] for r in rows if r[i] is not None and r[i] != ""]
        num = all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in vals)
        fields.append(Field(str(c), NUMBER if num else STRING))
    for j, r in enumerate(rows):
        if not isinstance(r, list) or len(r) != len(fields):
            raise ValueError(f"row {j} has {len(r) if isinstance(r, list) else 'no'} values, the table has {len(fields)} columns")
    return Schema(fields)


def scan(params, ctx):
    table = params["table"]
    schema = _schema(table)
    rows, n = table["rows"], int(params.get("batch_rows", 65536))

    def value(v, kind):
        if kind == NUMBER:
            return None if v == "" else v
        return v if v is None or isinstance(v, str) else as_text(v)

    def batches():
        for i in range(0, len(rows), n):
            yield Batch.from_rows(schema, [[value(v, f.type) for v, f in zip(r, schema.fields)] for r in rows[i:i + n]])

    return schema, batches()
