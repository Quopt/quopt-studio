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
"""Temporary storage of one run: what does not fit in memory goes to a file.

A step that has to keep rows (a sort, the values of a median) keeps them in
memory as long as the run stays within its memory budget, and writes them to
one temporary file beyond that. The same code runs in both cases: small data
simply never reaches the file. In the Worker the file lives in the browser's
own storage (app/compute/temp-file.js); in CPython it is a normal temporary
file. The file is emptied when the run ends, however it ends.

Nothing in here limits the number of rows, and nothing is ever left out.
"""
import tempfile

import numpy as np

from .table import NUMBER, Batch

BUDGET = 1 << 30  # bytes a run keeps in memory before it uses the temporary file


def text_bytes(a):
    """About how much memory a column of texts takes (from at most 200 of them)."""
    n = len(a)
    if not n:
        return 0
    part = a[:: max(1, n // 200)]
    return int(n * (8 + sum(50 + len(v) for v in part if v is not None) / len(part)))


def batch_bytes(batch):
    return sum(a.nbytes if a.dtype != object else text_bytes(a) for a in batch.columns.values())


def distinct_texts(a):
    """(texts, codes): the different texts of a column in order of appearance, -1 for a missing one."""
    vals = a.tolist()
    seen = dict.fromkeys(vals)
    seen.pop(None, None)
    place = {v: i for i, v in enumerate(seen)}
    place[None] = -1
    return list(seen), np.fromiter(map(place.__getitem__, vals), dtype=np.int32, count=len(vals))


def texts_of(texts, codes):
    pool = np.empty(len(texts) + 1, dtype=object)
    pool[:-1] = texts
    return pool[codes]  # code -1 is the last one: None


class Store:
    def __init__(self, open_file=None, budget=BUDGET):
        self._open = open_file or (lambda: tempfile.TemporaryFile(buffering=0))  # noqa: SIM115
        self.budget = budget
        self.used = 0  # bytes held in memory by everything that can go to the file
        self.end = 0
        self.file = None

    @property
    def full(self):
        return self.used > self.budget

    # ---- raw arrays
    def _write(self, data):
        if self.file is None:
            self.file = self._open()
        view = memoryview(data).cast("B")
        at = self.end
        self.file.seek(at)
        done = 0
        while done < len(view):
            n = self.file.write(view[done:])
            if not n:
                raise OSError("the temporary storage is full")
            done += n
        self.end += done
        return at

    def put(self, a):
        """Write one array of numbers; returns where it is."""
        a = np.ascontiguousarray(a)
        return (self._write(a) if a.size else 0, a.dtype.str, len(a))

    def get(self, ref, start=0, stop=None):
        at, dtype, n = ref
        stop = n if stop is None else min(stop, n)
        out = np.empty(max(0, stop - start), dtype=dtype)
        if out.size:
            view = memoryview(out).cast("B")
            self.file.seek(at + start * out.itemsize)
            done = 0
            while done < len(view):
                k = self.file.readinto(view[done:])
                if not k:
                    raise OSError("the temporary storage could not be read back")
                done += k
        return out

    # ---- columns and batches
    def put_column(self, a):
        if a.dtype != object:
            return ("n", self.put(a))
        texts, codes = distinct_texts(a)
        raw = [t.encode("utf-8", "surrogatepass") for t in texts]
        return ("t", self.put(codes), self.put(np.array([len(r) for r in raw], dtype=np.int64)),
                self.put(np.frombuffer(b"".join(raw), dtype=np.uint8)))

    def get_column(self, ref):
        if ref[0] == "n":
            return self.get(ref[1])
        codes, lengths, raw = (self.get(r) for r in ref[1:])
        data, ends = raw.tobytes(), np.cumsum(lengths).tolist()
        return texts_of([data[a:b].decode("utf-8", "surrogatepass") for a, b in zip([0, *ends[:-1]], ends)], codes)

    def keep(self, schema):
        """Room for rows a step makes itself."""
        return Kept(self, schema)

    def sorter(self, schema, by):
        from .sorter import Sorter

        return Sorter(self, schema, by)

    def key_table(self, types, ops):
        from .keytable import KeyTable

        return KeyTable(self, types, ops)

    def close(self):
        if self.file is not None:
            try:
                self.file.truncate(0)
                self.file.close()
            except OSError:
                pass
            self.file = None
        self.end = self.used = 0


class Kept:
    """Rows a step keeps, to be read as often as needed: in memory while the run
    is within its budget, in the temporary file beyond that."""

    def __init__(self, store, schema):
        self.store, self.schema = store, schema
        self.parts = []  # Batch, or a list of column references
        self.num_rows = 0
        self.held = 0

    def add(self, batch):
        if not batch.num_rows:
            return
        self.num_rows += batch.num_rows
        size = batch_bytes(batch)
        if self.store.used + size > self.store.budget:
            self.to_disk()
            self.parts.append([self.store.put_column(batch[n]) for n in self.schema.names])
            return
        self.store.used += size
        self.held += size
        self.parts.append(batch)

    def to_disk(self):
        self.parts = [p if isinstance(p, list) else [self.store.put_column(p[n]) for n in self.schema.names] for p in self.parts]
        self._free()

    def _free(self):
        self.store.used -= self.held
        self.held = 0

    @property
    def in_memory(self):
        return not any(isinstance(p, list) for p in self.parts)

    def _load(self, p):
        return p if not isinstance(p, list) else Batch(self.schema, {n: self.store.get_column(r) for n, r in zip(self.schema.names, p)})

    def __iter__(self):
        for p in list(self.parts):
            yield self._load(p)

    def backwards(self):
        """The blocks from the last to the first; the rows within a block keep their order."""
        for p in reversed(list(self.parts)):
            yield self._load(p)

    def flip(self):
        """These blocks were made from the last to the first: put them the right way round."""
        self.parts.reverse()
        return self

    def table(self):
        """Everything as one Batch: only for what is known to be small."""
        parts = [self._load(p) for p in self.parts]
        return parts[0] if len(parts) == 1 else Batch.concat(parts) if parts else empty(self.schema)

    def map(self, schema, start):
        from .rows import Mapped

        return Mapped(self, schema, start)

    def drop(self):
        self._free()
        self.parts = []

    __del__ = drop


def empty(schema):
    return Batch(schema, {f.name: np.empty(0, dtype=float if f.type == NUMBER else object) for f in schema.fields})
