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

Kind `blocks`. Each input is registered under its alias (a, b, c, d, e
unless named) as a table of NumPy columns; the query runs in an in-memory
DuckDB database that sees nothing else (no files, no network: external
access is switched off before the query runs). Number columns come back as
numbers, everything else as text.
"""
import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

NAMES = ["data", "data2", "data3", "data4", "data5"]
TYPES = {NUMBER: "DOUBLE", STRING: "VARCHAR"}
PIECE = 122_880  # rows of the result read at once: a row group of DuckDB


async def run(params, ctx, inputs=None):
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
    con.execute("SET GLOBAL pandas_analyze_sample = 0")  # our texts are texts: looking at them first took a second per block in the browser
    used = 0
    for i, name in enumerate(NAMES):
        T = inputs.get(name)
        if T is None:
            continue
        used += 1
        con.execute(f"CREATE TABLE {_name(aliases[i])} ({', '.join(f'{_name(f.name)} {TYPES[f.type]}' for f in T.schema.fields)})")

        def insert(parts):
            b = Batch.concat(parts)
            con.register("quopt block", {f.name: b[f.name] for f in b.schema.fields})
            con.execute(f'INSERT INTO {_name(aliases[i])} SELECT * FROM "quopt block"')
            con.unregister("quopt block")

        con.execute("BEGIN")
        parts, n = [], 0
        async for b in T:
            parts.append(b)
            n += b.num_rows
            if n >= 2 * PIECE:  # every insert has a fixed cost, so a few blocks go together
                insert(parts)
                parts, n = [], 0
        if parts:
            insert(parts)
        con.execute("COMMIT")
    if not used:
        raise ValueError("data.sql needs at least one input table")
    try:
        *before, last = con.extract_statements(q)
        for s in before:
            con.execute(s)
        rows = last.type == duckdb.StatementType.SELECT
        if rows:  # the result as a table of its own, to read back in blocks
            names = [d[0] for d in con.execute(f"DESCRIBE ({last.query.strip().rstrip(';')})").fetchall()]
            if len(set(names)) == len(names):
                text = last.query.strip().rstrip(";")
                try:
                    con.execute(f'CREATE TEMP TABLE "quopt result" AS ({text})')
                except duckdb.ParserException:  # DESCRIBE and SHOW give rows too, but only as a part of a SELECT
                    con.execute(f'CREATE TEMP TABLE "quopt result" AS SELECT * FROM ({text})')
        else:
            res = con.execute(last)
            names = [d[0] for d in res.description]
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"query: {str(e).splitlines()[0]}") from None
    if len(set(names)) != len(names):
        raise ValueError("query: two result columns have the same name; give them names with AS")
    if not rows:
        return {"data": _batch(names, res.fetchnumpy())}
    for a in con.execute("SELECT table_name FROM duckdb_tables() WHERE NOT temporary").fetchall():
        con.execute(f"DROP TABLE IF EXISTS {_name(a[0])} CASCADE")
    n, out = con.execute('SELECT count(*) FROM "quopt result"').fetchone()[0], None
    for lo in range(0, max(n, 1), PIECE):
        b = _batch(names, con.execute(f'SELECT * FROM "quopt result" WHERE rowid >= {lo} AND rowid < {lo + PIECE}').fetchnumpy())
        out = out or ctx.store.keep(b.schema)
        out.add(b)
    con.close()
    return {"data": out}


def _name(n):
    return '"' + n.replace('"', '""') + '"'


def _batch(names, data):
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
    return Batch(Schema(fields), cols)
