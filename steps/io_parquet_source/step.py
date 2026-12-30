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
"""io.parquet_source — read a Parquet dataset in batches through DuckDB (kind `source`, step 4).

DuckDB (ADR-0002) does the reading: it reads only the columns asked for,
applies the `where` conditions itself and skips row groups whose min/max
statistics rule them out. In the browser Worker DuckDB is the Pyodide
build of the `duckdb` Python package, inside the same Worker as the
modules, so batches reach Python without a copy between Workers. The file is
opened through `ctx.local_path`: in the Worker each read becomes an HTTP
Range request with a small block cache (app/compute/remote-file.js), so the
file is never loaded whole (ADR-0003).

Batches follow the row groups: one query per group of consecutive row groups
(`file_row_number` range, which DuckDB turns into a row-group skip), each
fetched as NumPy arrays. Memory is about one batch, whatever the file size.

Types: integer, decimal and floating-point columns become "number"
(float64), boolean too (1/0); text, dates and times become "string". Null
is missing. A NaN stored in the Parquet file is also missing for the
modules, but DuckDB's own comparisons in `where` treat NaN as a value;
csv_to_parquet.py never writes NaN.

`where` has the same form and meaning as in data.filter (a missing value
never satisfies a comparison, also not `!=`), so a condition can move from
a data.filter step into the source without changing the result. Values are
passed to DuckDB as query parameters, never pasted into the SQL.
"""
import numpy as np

import data_filter  # only for its checks of `where`, so both modules accept the same conditions
from qstudio.table import NUMBER, STRING, Batch, Field, Schema

_NUMBER_TYPES = ("TINYINT", "SMALLINT", "INTEGER", "BIGINT", "HUGEINT", "UTINYINT", "USMALLINT", "UINTEGER",
                 "UBIGINT", "UHUGEINT", "FLOAT", "DOUBLE", "DECIMAL", "BOOLEAN")
_SQL_OPS = {"==": "=", "!=": "<>", "<": "<", "<=": "<=", ">": ">", ">=": ">="}


def _q(name):
    return '"' + name.replace('"', '""') + '"'


def _connect():
    import duckdb

    con = duckdb.connect(":memory:")
    for setting in ("SET threads = 1", "SET memory_limit = '512MB'", "SET enable_progress_bar = false",
                    "SET autoinstall_known_extensions = false"):
        try:
            con.execute(setting)
        except Exception:  # noqa: BLE001  (a setting the build does not know is not fatal)
            pass
    return con


def _where_sql(conds, schema):
    parts, args = [], []
    for col, op, value, t in conds:
        c = _q(col)
        if op == "is_missing":
            parts.append(f"{c} IS NULL")
        elif op == "not_missing":
            parts.append(f"{c} IS NOT NULL")
        elif op in ("in", "not_in"):
            if not value:
                parts.append("FALSE" if op == "in" else f"{c} IS NOT NULL")
                continue
            marks = ", ".join("?" for _ in value)
            parts.append(f"{c} {'IN' if op == 'in' else 'NOT IN'} ({marks})")
            args.extend(value)
        else:
            parts.append(f"{c} {_SQL_OPS[op]} ?")
            args.append(value)
    return parts, args


def _groups_ruled_out(con, path, conds, schema):
    """Row groups whose min/max statistics show that no row meets a number
    condition (==, <, <=, >, >=, in). Skipping them saves one DuckDB query
    per row group: a task for one year of the nine-year grid set then reads
    about 4 of the 30 row groups (MVP step 5). A group without statistics is
    never skipped. The result does not change: DuckDB applies the same
    conditions to the groups that are read."""
    cols = sorted({c for c, op, v, t in conds if schema[c].type == NUMBER and op in ("==", "<", "<=", ">", ">=", "in")})
    if not cols:
        return set()
    try:
        stats = con.execute(
            "SELECT row_group_id, path_in_schema, stats_min_value, stats_max_value FROM parquet_metadata(?) "
            f"WHERE path_in_schema IN ({', '.join('?' for _ in cols)})", [path, *cols]).fetchall()
    except Exception:  # noqa: BLE001  (older DuckDB without these columns: read everything)
        return set()
    mm = {}
    for gid, col, lo, hi in stats:
        try:
            mm[(gid, col)] = (float(lo), float(hi))
        except (TypeError, ValueError):
            pass
    out = set()
    for (gid, col), (lo, hi) in mm.items():
        for c, op, v, t in conds:
            if c != col:
                continue
            vals = v if op == "in" else [v]
            try:
                vals = [float(x) for x in vals]
            except (TypeError, ValueError):
                continue
            ruled_out = (
                (op in ("==", "in") and all(x < lo or x > hi for x in vals))
                or (op == "<" and lo >= vals[0]) or (op == "<=" and lo > vals[0])
                or (op == ">" and hi <= vals[0]) or (op == ">=" and hi < vals[0])
            )
            if ruled_out:
                out.add(gid)
    return out


def _to_batch(schema, res):
    cols = {}
    for f in schema.fields:
        a = res[f.name]
        if f.type == NUMBER:
            a = np.ma.filled(np.ma.asarray(a, dtype=np.float64), np.nan) if np.ma.isMaskedArray(a) \
                else np.asarray(a, dtype=np.float64)
        else:
            if np.ma.isMaskedArray(a):
                mask = np.ma.getmaskarray(a)
                a = np.asarray(a.data, dtype=object)
                a[mask] = None
            else:
                a = np.asarray(a, dtype=object)
        cols[f.name] = a
    return Batch(schema, cols)


def _open(params, ctx):
    """(connection, path, all fields of the file, the fields asked for)"""
    path = ctx.local_path(params["path"])
    con = _connect()
    try:
        desc = con.execute(f"DESCRIBE SELECT * FROM read_parquet(?)", [path]).fetchall()
    except Exception as e:  # noqa: BLE001
        con.close()
        raise ValueError(f"cannot read {params['path']} as Parquet: {e}") from None
    full = []
    for name, sql_type, *_ in desc:
        base = sql_type.split("(")[0].upper()
        full.append(Field(name, NUMBER if base in _NUMBER_TYPES else STRING))
    full = Schema(full)
    wanted = params["columns"] or full.names
    unknown = [c for c in wanted if c not in full]
    if unknown:
        con.close()
        raise ValueError(f"columns not in the file: {unknown}. Columns: {full.names}")
    return con, path, full, full.select(wanted)


def _select(schema):
    exprs = []
    for f in schema.fields:
        c = _q(f.name)
        exprs.append(f"CAST({c} AS DOUBLE) AS {c}" if f.type == NUMBER else f"CAST({c} AS VARCHAR) AS {c}")
    return (f"SELECT {', '.join(exprs)} FROM read_parquet(?, file_row_number = true) "
            "WHERE file_row_number >= ? AND file_row_number < ?")


def window(params, ctx, start, count):
    """The file's rows start … start + count and its number of rows, for the Data page
    (qstudio/rowview.py): DuckDB skips the row groups outside the window. `where` is not applied."""
    con, path, _, schema = _open(params, ctx)
    try:
        total = int(con.execute("SELECT num_rows FROM parquet_file_metadata(?)", [path]).fetchone()[0])
        if count < 1:
            return Batch.from_rows(schema, []), total
        res = con.execute(_select(schema) + " ORDER BY file_row_number", [path, start, start + count]).fetchnumpy()
        return _to_batch(schema, res), total
    finally:
        con.close()


def scan(params, ctx):
    con, path, full, schema = _open(params, ctx)
    conds = data_filter.init({"where": params["where"], "columns": []}, full)["conds"]
    where, args = _where_sql(conds, full)

    sql = _select(schema) + "".join(f" AND ({w})" for w in where)

    groups = con.execute(
        "SELECT row_group_id, max(row_group_num_rows), sum(total_compressed_size) "
        "FROM parquet_metadata(?) GROUP BY row_group_id ORDER BY row_group_id", [path]).fetchall()
    skip = _groups_ruled_out(con, path, conds, full)
    chunks, start, rows, nbytes = [], 0, 0, 0
    limit = params["batch_rows"]
    for gid, n, size in groups:  # consecutive row groups per batch, split if one is larger than the limit
        n, size = int(n), int(size or 0)
        if gid in skip:  # min/max say no row can match: not read at all (step 5)
            if rows:
                chunks.append((start, start + rows, nbytes))
            start, rows, nbytes = start + rows + n, 0, 0
            continue
        if rows and rows + n > limit:
            chunks.append((start, start + rows, nbytes))
            start, rows, nbytes = start + rows, 0, 0
        if n > limit:
            k = -(-n // limit)
            for i in range(k):
                a, b = start + i * n // k, start + (i + 1) * n // k
                chunks.append((a, b, size // k))
            start += n
            continue
        rows += n
        nbytes += size
    if rows:
        chunks.append((start, start + rows, nbytes))
    total_bytes = sum(c[2] for c in chunks)

    def batches():
        done_bytes, done_rows = 0, 0
        try:
            for a, b, size in chunks:
                res = con.execute(sql, [path, a, b, *args]).fetchnumpy()
                batch = _to_batch(schema, res)
                done_bytes += size
                done_rows += batch.num_rows
                ctx.report(bytes_done=done_bytes, bytes_total=total_bytes, rows=done_rows)
                yield batch
        finally:
            con.close()

    return schema, batches()
