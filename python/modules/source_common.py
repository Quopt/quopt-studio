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
"""Shared helper of the sources whose columns are only known once the whole file has been read
(Excel, JSON, SDMX, SPSS and Stata). Not a step itself.

Such a file is read once, front to back. Its rows go into the storage of the run in parts,
a column as numbers in a part where it holds only numbers; when all is read the type of
every column is known, and the parts are handed out with those types."""
import io
import json

import numpy as np

from qstudio.store import Store
from qstudio.table import NUMBER, STRING, Batch, Field, Schema

PART = 1 << 14  # rows gathered before they become arrays
INT = "\x00int"  # beside a column with whole and other numbers: which ones are whole


def as_text(v):
    """A value as it looks in a column of texts."""
    return ("true" if v else "false") if isinstance(v, bool) else str(v)


class Parts:
    """Rows of values (number, text, true/false or None), whose columns may turn up along the way.
    text(v) is how a value looks in a column that also holds texts."""

    def __init__(self, store, text=as_text):
        self.store, self.text = store, text
        self.kinds, self.parts, self.num_rows = {}, [], 0  # kinds: per column whether it holds only numbers; None: no values yet

    def add(self, columns, n):
        """One part: {column: list of n values}."""
        cols, how = {}, {}
        for name, vals in columns.items():
            seen = set(map(type, vals)) - {type(None)}
            number = seen <= {int, float}
            before = self.kinds.setdefault(name, None)
            if not seen:
                continue
            self.kinds[name] = number and before is not False
            if number and not (int in seen and any(type(v) is int and abs(v) > 2**53 for v in vals)):
                cols[name], how[name] = np.array(vals, dtype=float), "float" if int not in seen else "int" if float not in seen else "mixed"
                if how[name] == "mixed":
                    cols[name + INT] = np.array([type(v) is int for v in vals], dtype=float)
            else:  # as text; a number comes back from its text
                text = self.text
                cols[name], how[name] = np.array([None if v is None else text(v) for v in vals], dtype=object), "text"
        schema = Schema([Field(c, STRING if a.dtype == object else NUMBER) for c, a in cols.items()])
        kept = self.store.keep(schema)
        if cols:
            kept.add(Batch(schema, cols))
        self.parts.append((kept, how, n))
        self.num_rows += n

    def add_records(self, records):
        """Rows as dictionaries."""
        names = dict.fromkeys(k for r in records for k in r)
        self.add({k: [r.get(k) for r in records] for k in names}, len(records))

    def add_rows(self, names, rows):
        """Rows as lists, all as long as names."""
        self.add(dict(zip(names, zip(*rows))), len(rows))

    def schema(self, drop=lambda k: False):
        return Schema([Field(c, NUMBER if number else STRING) for c, number in self.kinds.items() if not drop(c)])

    def blocks(self, schema, given=None):
        """The rows with these columns. given: {column of the schema: the column it comes from}, when other."""
        for kept, how, n in self.parts:
            b, cols = next(iter(kept), None), {}
            for f in schema.fields:
                name = (given or {}).get(f.name, f.name)
                kind = how.get(name)
                if kind is None:
                    cols[f.name] = np.full(n, np.nan) if f.type == NUMBER else np.full(n, None, dtype=object)
                elif f.type == NUMBER:
                    a = b[name]
                    cols[f.name] = a if kind != "text" else np.array([np.nan if v is None else float(v) for v in a.tolist()], dtype=float)
                elif kind == "text":
                    cols[f.name] = b[name]
                else:
                    text, vals = self.text, b[name].tolist()
                    whole = b[name + INT].tolist() if kind == "mixed" else [kind == "int"] * n
                    cols[f.name] = np.array([None if v != v else text(int(v) if i else v) for v, i in zip(vals, whole)], dtype=object)
            yield Batch(schema, cols)


def in_parts(rows, size=PART):
    """Lists of at most `size` rows."""
    part = []
    for r in rows:
        part.append(r)
        if len(part) == size:
            yield part
            part = []
    if part:
        yield part


def once(ctx, what, params, make):
    """What make(store) gives, made once per run: the pipeline asks a source for its columns first and for its rows later."""
    store = getattr(ctx, "store", None)
    kept = store.__dict__.setdefault("files_read", {}) if store is not None else {}
    key = (what, json.dumps(params, sort_keys=True, default=str))
    if key not in kept:
        kept[key] = make(store or Store())
    return kept[key]


def blocks(ctx, parts, schema, size, bytes_total, given=None):
    """The rows for the pipeline, with their number reported on the way."""
    rows = 0
    for b in parts.blocks(schema, given):
        rows += b.num_rows
        ctx.report(bytes_done=int(bytes_total * rows / max(parts.num_rows, 1)), bytes_total=bytes_total, rows=rows)
        for i in range(0, b.num_rows, size):
            yield b if b.num_rows <= size else Batch(schema, {k: a[i:i + size] for k, a in b.columns.items()})
    if not rows:
        yield Batch(schema, {f.name: np.empty(0, dtype=float if f.type == NUMBER else object) for f in schema.fields})


class _Asked(io.RawIOBase):
    """A file that is read piece by piece from the web server (worker_io.RangeFile), with seek()."""

    def __init__(self, f):
        self.f = f

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.f.pos

    def seek(self, offset, whence=0):
        self.f.pos = max(0, offset + (0 if whence == 0 else self.f.pos if whence == 1 else self.f.size))
        return self.f.pos

    def readinto(self, room):
        got = self.f.read(len(room))
        room[:len(got)] = got
        return len(got)


def opened(ctx, path):
    """(the file as a file object with seek(), its size in bytes)"""
    f = ctx.open_file(path)
    if hasattr(f, "seek"):
        pass
    elif getattr(f, "size", None) is not None and hasattr(f, "pos"):
        return io.BufferedReader(_Asked(f), 1 << 20), f.size
    else:
        data = []
        while True:  # some file objects return at most one block per read
            more = f.read(1 << 20)
            if not more:
                break
            data.append(more)
        f = io.BytesIO(b"".join(data))
    size = f.seek(0, 2)
    f.seek(0)
    return f, size
