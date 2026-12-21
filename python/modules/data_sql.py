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
"""data.sql — a DuckDB SQL query over up to five upstream tables.

Kind `combine`. Each input is registered under its alias (a, b, c, d, e
unless named) as a table of NumPy columns; the query runs in an in-memory
DuckDB database that sees nothing else (no files, no network: external
access is switched off before the query runs). Number columns come back as
numbers, everything else as text.
"""
import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

NAMES = ["data", "data2", "data3", "data4", "data5"]


def combine(params, ctx, inputs=None):
    import duckdb

    inputs = inputs or {}
    q = (params.get("query") or "").strip()
    if not q:
        raise ValueError("query: write a SQL query, like SELECT * FROM a")
    given = [a for a in (params.get("aliases") or []) if a]
    aliases = given + [x for x in "abcde" if x not in given]
    con = duckdb.connect(":memory:")
    try:
        con.execute("SET enable_external_access = false")
    except Exception:  # noqa: BLE001 (older DuckDB: no such setting)
        pass
    used = 0
    for i, name in enumerate(NAMES):
        T = inputs.get(name)
        if T is None:
            continue
        used += 1
        cols = {f.name: (np.asarray(T[f.name], dtype=float) if f.type == NUMBER else np.array([None if v is None else str(v) for v in T[f.name].tolist()], dtype=object)) for f in T.schema.fields}
        con.register(aliases[i], cols)
    if not used:
        raise ValueError("data.sql needs at least one input table")
    try:
        res = con.execute(q)
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"query: {str(e).splitlines()[0]}") from None
    names = [d[0] for d in res.description]
    data = res.fetchnumpy()
    fields, cols = [], {}
    for n in names:
        a = data[n]
        mask = np.ma.getmaskarray(a) if np.ma.isMaskedArray(a) else np.zeros(len(a), dtype=bool)
        raw = np.ma.getdata(a) if np.ma.isMaskedArray(a) else np.asarray(a)
        if raw.dtype.kind in "biuf":
            v = raw.astype(float)
            v[mask] = np.nan
            fields.append(Field(n, NUMBER))
            cols[n] = v
        else:
            fields.append(Field(n, STRING))
            cols[n] = np.array([None if m else (str(x) if not isinstance(x, str) else x) for x, m in zip(raw.tolist(), mask)], dtype=object)
    if len(set(names)) != len(names):
        raise ValueError("query: two result columns have the same name; give them names with AS")
    return {"data": Batch(Schema(fields), cols)}
