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
"""data.join — combine two tables on key columns.

Kind `blocks`: the left table goes by in blocks and finds its rows in the
right table, of which as many rows as memory allows are held at a time. When
the right table does not fit, the left table goes by once per portion, and the
result is put back in order in the temporary storage of the run.

Join types:
- inner: pairs of rows whose keys are equal
- left / right: as inner, plus the rows of that side without a match
  (the other side's columns are missing there): left and right outer join
- full: full outer join, the rows without a match of both sides
- semi: the left rows that have a match (left columns only, each row once)
- anti: the left rows that have no match (left columns only)
- cross: every pair of rows (no keys)

A missing key value (NaN, None) never matches, as in SQL. Key columns with the
same name on both sides appear once; for right and full joins a right row
without a match fills them from its own keys. Another right column whose name
the left table has gets `suffix`. Output order: left rows in their order with
their matches in right order, then (right, full) the unmatched right rows.
"""
from itertools import chain

import numpy as np

from block_common import ROW, in_order, schema_with
from qstudio.rows import Chain
from qstudio.store import batch_bytes, empty
from qstudio.table import NUMBER, Batch, Field, Schema
from stats_common import with_columns

HOWS = ("inner", "left", "right", "full", "semi", "anti", "cross")
PIECE = 1 << 17  # rows of the result made at a time


def _keys(params):
    on = list(params.get("on") or [])
    lo, ro = list(params.get("left_on") or []), list(params.get("right_on") or [])
    if on and (lo or ro):
        raise ValueError("give either 'on' or 'left_on' with 'right_on', not both")
    if on:
        return on, on
    if len(lo) != len(ro):
        raise ValueError(f"left_on has {len(lo)} column(s), right_on {len(ro)}; they pair up one by one")
    return lo, ro


class Portion:
    """Rows of the right table held in memory, found by their key."""

    def __init__(self, rows, names):
        self.rows, self.n, self.steps = rows, rows.num_rows, []
        code, ok = np.zeros(self.n, dtype=np.int64), np.ones(self.n, dtype=bool)
        for c in names:
            a = rows[c]
            if a.dtype == object:
                values = [v for v in dict.fromkeys(a.tolist()) if v is not None]
                find = {v: i for i, v in enumerate(values)}
            else:
                find = values = np.unique(a[~np.isnan(a)])
                low = float(values[0]) if len(values) else 0.0
                if len(values) and values[-1] - low < 4 * len(values) + 1024 and (values == np.floor(values)).all():
                    find = (low, np.full(int(values[-1] - low) + 1, -1, dtype=np.int64))  # whole numbers close together: a table instead of a search
                    find[1][(values - low).astype(np.int64)] = np.arange(len(values))
            k = self._places(find, a)
            ok &= k >= 0
            code = code * max(len(values), 1) + k
            there = np.unique(code[ok]) if self.steps else None  # with one key every value is there
            self.steps.append((find, max(len(values), 1), there))
            if there is not None:
                code = np.searchsorted(there, code)  # small numbers again; without meaning where a key is missing
        size = 0 if not names else len(there) if there is not None else len(values)
        code[~ok] = size
        self.order = np.argsort(code, kind="stable")  # equal keys together and in their order
        self.keys = code[self.order]
        self.count = np.bincount(code, minlength=size + 1)
        self.first = np.cumsum(self.count) - self.count
        self.count[size] = 0

    @staticmethod
    def _places(find, a):
        """The place of every value among those of the right table, -1: not there."""
        if isinstance(find, dict):
            get = find.get
            return np.fromiter((get(v, -1) for v in a.tolist()), dtype=np.int64, count=len(a))
        if isinstance(find, tuple):
            low, table = find
            with np.errstate(invalid="ignore"):
                inside = (a >= low) & (a < low + len(table)) & (a == np.floor(a))
            return np.where(inside, table[np.where(inside, a - low, 0).astype(np.int64)], -1)
        if not len(find):
            return np.full(len(a), -1)
        k = np.minimum(np.searchsorted(find, a), len(find) - 1)
        return np.where(find[k] == a, k, -1)

    def find(self, cols):
        """The number of the key of every left row; the last number: no match."""
        n = len(cols[0])
        code, ok = np.zeros(n, dtype=np.int64), np.ones(n, dtype=bool)
        for (find, size, there), a in zip(self.steps, cols):
            k = self._places(find, a)
            ok &= k >= 0
            code = code * size + k
            if there is None:
                code = np.where(ok, code, 0)
                continue
            at = np.minimum(np.searchsorted(there, code), max(len(there) - 1, 0))
            ok &= there[at] == code if len(there) else False
            code = np.where(ok, at, 0)
        return np.where(ok, code, len(self.count) - 1)

    def unmatched(self, seen):
        """The rows, in order, whose key was not seen. seen: per key number."""
        seen[-1] = False
        return np.sort(self.order[~seen[self.keys]])


def portions(store, kept, names):
    """The right table, as many rows at a time as memory allows: all of them when they fit."""
    parts, size = [], 0
    for b in kept:
        more = batch_bytes(b)
        if parts and size + more > store.budget / 3:
            yield Portion(Batch.concat(parts), names)
            parts, size = [], 0
        parts.append(b)
        size += more
    yield Portion(Batch.concat(parts) if len(parts) > 1 else parts[0] if parts else empty(kept.schema), names)


async def run(params, ctx, inputs):
    inputs = inputs or {}
    if "left" not in inputs or "right" not in inputs:
        raise ValueError("data.join needs a left and a right input")
    L, R = inputs["left"], inputs["right"]
    how = params.get("how", "inner")
    if how not in HOWS:
        raise ValueError(f"how must be one of {', '.join(HOWS)}")
    suffix = params.get("suffix", "_right")
    lk, rk = _keys(params)
    if how == "cross":
        if lk:
            raise ValueError("a cross join takes no key columns")
    elif not lk:
        raise ValueError(f"name the key columns: 'on' (same name in both tables) or 'left_on' and 'right_on'. Left columns: {L.schema.names}; right columns: {R.schema.names}")
    for a, b in zip(lk, rk):
        if a not in L.schema:
            raise ValueError(f"key column '{a}' is not in the left table. Columns: {L.schema.names}")
        if b not in R.schema:
            raise ValueError(f"key column '{b}' is not in the right table. Columns: {R.schema.names}")
        if L.schema[a].type != R.schema[b].type:
            raise ValueError(f"key '{a}' is a {L.schema[a].type} on the left and '{b}' a {R.schema[b].type} on the right")
    few = how in ("semi", "anti")
    schema = L.schema if few else _assemble(empty(L.schema), empty(R.schema), [], [], lk, rk, suffix).schema

    def pairs(b, p, alone):
        """[(place in the block, joined rows)]: a block of the left table with its matches in a portion. alone: also the rows without one."""
        if how == "cross":
            count, first = np.full(b.num_rows, p.n), np.zeros(b.num_rows, dtype=np.int64)
        else:
            key = p.find([b[c] for c in lk])
            count, first = p.count[key], p.first[key]
        rows = np.maximum(count, 1) if alone else count
        if len(rows) and rows.max() <= 1:  # at most one match: no rows to repeat
            li = np.flatnonzero(rows)
            ri = np.where(count[li] > 0, p.order[np.minimum(first[li], max(p.n - 1, 0))] if p.n else -1, -1)
            yield li, ri, _assemble(b, p.rows, li, ri, lk, rk, suffix)
            return
        ends = np.cumsum(rows)
        total = int(ends[-1]) if len(ends) else 0
        for lo in range(0, total, PIECE):
            nth = np.arange(lo, min(lo + PIECE, total))
            if how == "cross":
                li, ri = np.divmod(nth, p.n)
                yield li, ri, _assemble(b, p.rows, li, ri, lk, rk, suffix)
                continue
            li = np.searchsorted(ends, nth, side="right")
            nth = nth - (ends - rows)[li]
            ri = np.full(len(li), -1, dtype=np.int64)
            found = count[li] > 0
            ri[found] = p.order[(first[li] + nth)[found]]
            yield li, ri, _assemble(b, p.rows, li, ri, lk, rk, suffix)

    keep = await R.keep(list(dict.fromkeys(rk)) if few else None)
    rest = ctx.store.keep(schema)  # rows of the right table without a match

    def unmatched(p, seen):
        ri = p.unmatched(seen)
        for lo in range(0, len(ri), PIECE):
            part = ri[lo:lo + PIECE]
            rest.add(_assemble(empty(L.schema), p.rows, np.full(len(part), -1), part, lk, rk, suffix))

    split = portions(ctx.store, keep, rk)
    p, more = next(split), next(split, None)
    if more is None:  # the right table fits: every block of the left table finds its rows at once
        keep.drop()
        if few:
            return {"data": L.map(schema, lambda: lambda b: b.filter((p.count[p.find([b[c] for c in lk])] > 0) == (how == "semi")))}
        out = L.map(schema, lambda: lambda b: (r for _, _, r in pairs(b, p, how in ("left", "full"))))
        if how in ("right", "full"):
            seen = np.zeros(len(p.count), dtype=bool)
            async for b in L.select(lk):
                seen[p.find([b[c] for c in lk])] = True
            unmatched(p, seen)
            out = Chain(schema, [out, rest])
        return {"data": out}
    # Else one round of the left table per portion; the pairs then go back to the order of the left rows.
    out, had, todo = ctx.store.sorter(schema_with(schema, [(ROW, NUMBER)]), [ROW]), [], chain((p, more), split)
    p = more = None
    for nth, p in enumerate(todo):
        at, seen = 0, np.zeros(len(p.count), dtype=bool)
        async for b in L.select(lk) if few else L:
            hit = np.ones(b.num_rows, dtype=bool)
            if lk:
                key = p.find([b[c] for c in lk])
                seen[key], hit = True, p.count[key] > 0
            if not few:
                for li, _, r in pairs(b, p, False):
                    out.add(with_columns(r, [(ROW, NUMBER, li + at)]))
            if nth:
                had[at:at + b.num_rows] |= hit
            else:
                had.append(hit)
            at += b.num_rows
        if not nth:
            had = np.concatenate(had) if had else np.zeros(0, dtype=bool)
        if how in ("right", "full"):
            unmatched(p, seen)
    if few:
        def start():
            at = 0

            def pick(b):
                nonlocal at
                at += b.num_rows
                return b.filter(had[at - b.num_rows:at] == (how == "semi"))

            return pick

        return {"data": L.map(schema, start)}
    if how in ("left", "full"):
        at, none = 0, empty(R.schema)
        async for b in L:
            li = np.flatnonzero(~had[at:at + b.num_rows])
            out.add(with_columns(_assemble(b, none, li, np.full(len(li), -1), lk, rk, suffix), [(ROW, NUMBER, li + at)]))
            at += b.num_rows
    out = in_order(ctx.store, out, schema)
    return {"data": Chain(schema, [out, rest]) if how in ("right", "full") else out}


def _take(a, idx, typ):
    """a[idx] with -1 as a missing value."""
    idx = np.asarray(idx, dtype=np.int64)
    miss = idx < 0
    safe = np.where(miss, 0, idx)
    if typ == NUMBER:
        out = a[safe].astype(float) if len(a) else np.full(len(idx), np.nan)
        out[miss] = np.nan
    else:
        out = a[safe].copy() if len(a) else np.full(len(idx), None, dtype=object)
        out[miss] = None
    return out


def _assemble(L, R, li, ri, lk, rk, suffix):
    li = np.asarray(li, dtype=np.int64)
    ri = np.asarray(ri, dtype=np.int64)
    fields, cols = [], {}
    same = {b: a for a, b in zip(lk, rk) if a == b}  # right key -> left key with the same name: one column
    for f in L.schema.fields:
        a = _take(L[f.name], li, f.type)
        rkey = next((b for b, x in same.items() if x == f.name), None)
        if rkey is not None:  # unmatched right rows bring their own key
            fill = li < 0
            if fill.any():
                a[fill] = _take(R[rkey], ri[fill], f.type)
        fields.append(Field(f.name, f.type))
        cols[f.name] = a
    for f in R.schema.fields:
        if f.name in same:
            continue
        name = f.name if f.name not in cols else f"{f.name}{suffix}"
        if name in cols:
            raise ValueError(f"column '{name}' would appear twice; choose another suffix")
        fields.append(Field(name, f.type))
        cols[name] = _take(R[f.name], ri, f.type)
    return Batch(Schema(fields), cols)
