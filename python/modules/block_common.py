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
"""Shared helpers of the steps of kind `blocks` (qstudio/rows.py). Not a step itself."""
import numpy as np

from qstudio.sorter import aligned
from qstudio.store import empty
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import with_columns

ROW = "\x00row"  # the number of a row in its table, beside the columns of a step's own working rows


def rowwise(data, fn):
    """The rows of an input, each block changed by fn, which looks at one row at a time."""
    return data.map(fn(empty(data.schema)).schema, lambda: fn)


def schema_with(schema, new):
    """schema plus new columns [(name, type)]; a name already there is replaced, as stats_common.with_columns does."""
    names = {n for n, _ in new}
    return Schema([f for f in schema.fields if f.name not in names] + [Field(n, t) for n, t in new])


def beside(data, kept):
    """The rows of an input with the columns of kept rows next to them, row by row."""
    new = [(f.name, f.type) for f in kept.schema]

    def start():
        take = aligned(kept)

        def add(b):
            r = take(b.num_rows)
            return with_columns(b, [(n, t, r[n]) for n, t in new])

        return add

    return data.map(schema_with(data.schema, new), start)


def in_order(store, sorter, schema, names=None):
    """Kept rows from a sorter, in its order. schema: the columns to keep; names: their names in the sorter, when others."""
    out = store.keep(schema)
    for b in sorter.blocks():
        out.add(Batch(schema, {n: b[(names or {}).get(n, n)] for n in schema.names}))
    return out


def pick_rows(data, numbers, column=ROW, schema=None):
    """The rows whose numbers are in kept rows (one number column, ascending, no doubles)."""

    def start():
        it, have, at = iter(numbers), np.empty(0), 0

        def pick(b):
            nonlocal have, at
            end = at + b.num_rows
            while not len(have) or have[-1] < end:
                more = next(it, None)
                if more is None:
                    break
                have = np.concatenate([have, more[column]])
            n = int(np.searchsorted(have, end))
            idx, have = (have[:n] - at).astype(np.int64), have[n:]
            at = end
            return Batch(b.schema, {k: a[idx] for k, a in b.columns.items()})

        return pick

    return data.map(schema or data.schema, start)


async def fetch(store, data, column, places):
    """The values of a column at given row numbers (kept rows of one column, in any order, NaN: none), as kept rows in the same order.
    column: for several at once {column: its name in the result}."""
    name = places.schema.names[0]
    many = column if isinstance(column, dict) else {column: name}
    kinds = {c: data.schema[c].type for c in many}
    ask = store.sorter(fields(("n", NUMBER), ("to", NUMBER)), ["n"])
    values = store.sorter(fields(("to", NUMBER), *[(f"v{i}", t) for i, t in enumerate(kinds.values())]), ["to"])
    at = 0
    for b in places:
        ask.add(Batch(ask.schema, {"n": b[name], "to": np.arange(at, at + b.num_rows, dtype=float)}))
        at += b.num_rows
    it, have, start = iter(ask.blocks()), None, 0

    def give(b, start):
        """The places asked for up to the end of this block."""
        nonlocal have
        end = start + b.num_rows
        while True:
            if have is None or not have.num_rows:
                have = next(it, None)
                if have is None:
                    return
            k = int(np.searchsorted(have["n"], end)) if not np.isnan(have["n"][0]) else 0
            if k:
                got = have.head(k)
                at_ = (got["n"] - start).astype(np.intp)
                values.add(Batch(values.schema, {"to": got["to"], **{f"v{i}": b[c][at_] for i, c in enumerate(many)}}))
                have = Batch(have.schema, {c: a[k:] for c, a in have.columns.items()})
            if have.num_rows:
                return

    async for b in data.select(list(many)):
        give(b, start)
        start += b.num_rows
    while True:  # what has no row
        if have is not None and have.num_rows:
            values.add(Batch(values.schema, {"to": have["to"], **{f"v{i}": np.full(have.num_rows, np.nan if t == NUMBER else None, dtype=float if t == NUMBER else object) for i, t in enumerate(kinds.values())}}))
        have = next(it, None)
        if have is None:
            break
    return in_order(store, values, fields(*[(to, kinds[c]) for c, to in many.items()]), {to: f"v{i}" for i, to in enumerate(many.values())})


def repeated(kept, column="n"):
    """take(n): the next n rows, front to back, when every kept row stands for as many rows as its column n says."""
    it, have, left = iter(kept), None, None

    def take(n):
        nonlocal have, left
        parts = []
        while n > 0:
            if have is None or not have.num_rows:
                have = next(it)
                left = have[column].astype(np.int64)
            ends = np.cumsum(left)
            k = min(int(np.searchsorted(ends, n)) + 1, len(ends))  # rows of have that are needed
            got = left[:k].copy()
            got[-1] -= max(0, int(ends[k - 1]) - n)
            at = np.repeat(np.arange(k), got)
            parts.append(Batch(have.schema, {c: a[at] for c, a in have.columns.items()}))
            n -= len(at)
            left = left.copy()
            left[:k] -= got
            done = k if left[k - 1] == 0 else k - 1
            have, left = Batch(have.schema, {c: a[done:] for c, a in have.columns.items()}), left[done:]
        return parts[0] if len(parts) == 1 else Batch.concat(parts) if parts else empty(kept.schema)

    return take


def whole_keys(blocks, names):
    """Rows in order of a key, cut so that rows with the same key are never split over two blocks."""
    rest = None
    for b in blocks:
        if rest is not None:
            b = Batch.concat([rest, b])
        last = np.flatnonzero(new_segments([b[c] for c in names], b.num_rows))[-1]
        rest = Batch(b.schema, {c: a[last:] for c, a in b.columns.items()})
        if last:
            yield b.head(last)
    if rest is not None:
        yield rest


def group_keys(b, names):
    """Group columns as stats_common.group_index sees them: an empty text counts as missing."""
    out = []
    for n in names:
        a = b[n]
        if a.dtype == object:
            blank = np.equal(a, "")
            if blank.any():
                a = a.copy()
                a[blank.astype(bool)] = None
        out.append(a)
    return out


def new_segments(cols, n, before=None):
    """True where a row's key differs from the row before it. before: the key of the last row of the block before."""
    new = np.zeros(n, dtype=bool)
    if n:
        new[0] = before is None or any(not (c[0] == p or (c[0] != c[0] and p != p)) for c, p in zip(cols, before))
    for c in cols:
        a, b = c[1:], c[:-1]
        new[1:] |= (a != b) & ~((a != a) & (b != b)) if c.dtype != object else (a != b).astype(bool)
    return new


SIZE = Schema([Field("n", NUMBER)])


class Segments:
    """Kept rows in order of a key, seen as runs of rows with the same key, with the size of every run.

    Going over it gives (block, [per level (place in the run, size of the run, number of the run)]).
    A run may go on over many blocks; the sizes are counted in a round before."""

    def __init__(self, store, kept, levels):
        self.kept, self.levels = kept, [list(c) for c in levels]
        self.sizes = []
        for cols in self.levels:
            sizes, open_, last = store.keep(SIZE), 0, None
            for b in kept:
                keys = [b[c] for c in cols]
                starts = np.flatnonzero(new_segments(keys, b.num_rows, last) if cols else np.arange(b.num_rows) < (last is None))
                last = [k[-1] for k in keys]
                if not len(starts):
                    open_ += b.num_rows
                    continue
                n = np.diff(np.r_[starts, b.num_rows]).astype(float)
                first = open_ + starts[0]
                sizes.add(Batch(SIZE, {"n": np.r_[[first] if first else [], n[:-1]]}))
                open_ = n[-1]
            if open_:
                sizes.add(Batch(SIZE, {"n": np.array([float(open_)])}))
            self.sizes.append(sizes)

    def __iter__(self):
        state = [{"take": aligned(s), "last": None, "size": 0.0, "place": 0, "number": -1} for s in self.sizes]
        for b in self.kept:
            n, out = b.num_rows, []
            for cols, st in zip(self.levels, state):
                keys = [b[c] for c in cols]
                new = new_segments(keys, n, st["last"]) if cols else np.arange(n) < (st["last"] is None)
                st["last"] = [k[-1] for k in keys]
                starts = np.flatnonzero(new)
                code = np.cumsum(new)  # 0: the run that was open already
                size = np.r_[st["size"], st["take"](len(starts))["n"]]
                place = np.arange(n) - np.r_[-st["place"], starts][code]
                out.append((place, size[code], st["number"] + code))
                st["size"], st["place"], st["number"] = size[-1], int(place[-1]) + 1, st["number"] + len(starts)
            yield b, out


def carried(values, first, state, key="v"):
    """Per row the value at the first row of its run: values where `first`, else what the block before ended with."""
    at = np.maximum.accumulate(np.where(first, np.arange(len(values)), -1))
    out = np.where(at >= 0, values[np.maximum(at, 0)], state.get(key, np.nan))
    state[key] = out[-1] if len(out) else state.get(key)
    return out


def fields(*pairs):
    return Schema([Field(n, t) for n, t in pairs])


def place_within(code):
    """Per row, how many rows of its group came before it in this block."""
    if not len(code) or code.max() == 0:
        return np.arange(len(code))
    order = np.argsort(code, kind="stable")
    count = np.bincount(code)
    out = np.empty(len(code), dtype=np.int64)
    out[order] = np.arange(len(code)) - np.repeat(np.cumsum(count) - count, count)
    return out


class Times:
    """Reads a time column block by block, as ts_common.times does for a whole column."""

    def __init__(self):
        self.kind = None

    def __call__(self, values):
        from ts_common import times

        if not len(values):
            return np.empty(0)
        kind, o = times(values.tolist())
        if self.kind not in (None, kind):
            raise ValueError(f"time: the column mixes {', '.join(sorted({self.kind, kind}))}")
        self.kind = kind
        return o


def tidy(c):
    """Sums of weights rounded to 12 digits, for putting them in order: equal sums stay equal however they were added up."""
    c = np.asarray(c, dtype=float)
    with np.errstate(divide="ignore", invalid="ignore"):
        f = 10.0 ** (11 - np.floor(np.log10(np.abs(c))))
        return np.where((c == 0) | ~np.isfinite(c * f), c, np.round(c * f) / f)
