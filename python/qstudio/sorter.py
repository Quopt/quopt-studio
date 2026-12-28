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
"""Rows in order, for any number of rows (an external merge sort).

Rows come in block by block and come out sorted, in blocks. As long as they fit
the memory budget there is one sort in memory; beyond that every full load is
sorted and written to the temporary file as a run, and the runs are merged. The
sort is stable: rows with equal keys keep the order they came in.

A key is (column, options). Options: descending (default no), missing "last"
(default) or "first" whatever the direction, fold (texts without regard to case).
"""
import numpy as np

from .keytable import BLOCK
from .store import batch_bytes, text_bytes
from .table import NUMBER, Batch


class Coder:
    """Texts as whole numbers: every different text once, however many rows have it. -1 is a missing one."""

    def __init__(self):
        self.pool = {}

    def codes(self, a):
        """(codes, bytes the new texts take)"""
        vals, pool = a.tolist(), self.pool
        new = [v for v in dict.fromkeys(vals) if v is not None and v not in pool]
        pool.update(zip(new, range(len(pool), len(pool) + len(new))))
        get = pool.get if None in vals else pool.__getitem__
        codes = np.fromiter((get(v, -1) for v in vals) if None in vals else map(get, vals), dtype=np.int64, count=len(vals))
        return codes, (2 * text_bytes(np.array(new, dtype=object)) + 60 * len(new) if new else 0)

    def texts(self):
        out = np.empty(len(self.pool) + 1, dtype=object)
        out[:-1] = list(self.pool)
        return out

    def ranks(self, fold=False):
        """The place of every text in order, by its code."""
        words = list(self.pool)
        if fold:
            words = [w.casefold() for w in words]
            place = {w: i for i, w in enumerate(sorted(set(words)))}
            return np.array([place[w] for w in words] + [0], dtype=np.int64)
        rank = np.zeros(len(words) + 1, dtype=np.int64)
        rank[sorted(range(len(words)), key=words.__getitem__)] = np.arange(len(words))
        return rank


def key_columns(a, coder, descending=False, missing="last", fold=False):
    """The arrays that put these values in order, most important first. a: numbers, or the codes of a Coder."""
    if coder is None:
        gone = np.isnan(a)
        k = np.where(gone, 0.0, -a if descending else a)
    else:
        gone = a < 0
        k = coder.ranks(fold)[a]
        if descending:
            k = -k
    if not gone.any():
        return [k]
    return [gone if missing == "last" else ~gone, k]


class Sorter:
    def __init__(self, store, schema, by):
        self.store, self.schema = store, schema
        self.by = [(b, {}) if isinstance(b, str) else b for b in by]
        self.parts, self.held, self.runs = [], 0, []
        self.num_rows = 0
        self.text_keys = [n for n in dict.fromkeys(n for n, _ in self.by) if schema[n].type != NUMBER]
        self.coders = {n: Coder() for n in self.text_keys}

    def add(self, batch):
        if not batch.num_rows:
            return
        self.num_rows += batch.num_rows
        cols, size = dict(batch.columns), 0
        for n in self.text_keys:  # a key text is held once, and compared as a number
            cols[n], more = self.coders[n].codes(cols[n])
            size += more
        batch = Batch(self.schema, cols)
        size += batch_bytes(batch)
        self.parts.append(batch)
        self.held += size
        self.store.used += size
        if self.store.used > self.store.budget / 3 and sum(p.num_rows for p in self.parts) > BLOCK // 4:
            self._spill()

    def _order(self, cols, n, coders):
        keys = [k for name, opt in self.by for k in key_columns(cols[name], coders.get(name), **opt)]
        if len(keys) == 1:
            k = keys[0]
            low = k[0] if n else 0
            at = k - (k.min() if n else 0)
            if n and low == low and at.max() == n - 1:  # row numbers, each once: every row knows its place
                i = at.astype(np.int64)
                o = np.full(n, -1, dtype=np.int64)
                o[i] = np.arange(n)
                if (i == at).all() and (o >= 0).all():
                    return o
            return np.argsort(k, kind="stable")
        return np.lexsort(keys[::-1]) if keys else np.arange(n)

    def _in_order(self):
        cols = {n: np.concatenate([p[n] for p in self.parts]) if len(self.parts) > 1 else self.parts[0][n] for n in self.schema.names}
        n = sum(p.num_rows for p in self.parts)
        self.parts = []
        o = self._order(cols, n, self.coders)
        out = {k: a[o] for k, a in cols.items()}
        for k in self.text_keys:
            out[k] = self.coders[k].texts()[out[k]]
        self.coders = {n: Coder() for n in self.text_keys}
        return Batch(self.schema, out)

    def _spill(self):
        b = self._in_order()
        self.runs.append([[self.store.put_column(b[k][i:i + BLOCK]) for k in self.schema.names] for i in range(0, b.num_rows, BLOCK)])
        self._free()

    def _free(self):
        self.store.used -= self.held
        self.held = 0

    def blocks(self):
        if not self.runs:
            if self.parts:
                yield self._in_order()
            self._free()
            return
        if self.parts:
            self._spill()
        names = self.schema.names
        waiting = [list(r) for r in self.runs]
        have = [None] * len(waiting)
        while True:
            for r, run in enumerate(waiting):
                while run and (have[r] is None or len(have[r][0]) < BLOCK // 2):
                    more = [self.store.get_column(ref) for ref in run.pop(0)]
                    have[r] = more if have[r] is None else [np.concatenate(c) for c in zip(have[r], more)]
            live = [r for r, h in enumerate(have) if h is not None and len(h[0])]
            if not live:
                return
            cols = {k: np.concatenate([have[r][i] for r in live]) for i, k in enumerate(names)}
            ends = np.cumsum([len(have[r][0]) for r in live])
            coders = {n: Coder() for n in self.text_keys}
            o = self._order({**cols, **{n: coders[n].codes(cols[n])[0] for n in self.text_keys}}, int(ends[-1]), coders)
            place = np.empty(len(o), dtype=np.int64)
            place[o] = np.arange(len(o))
            # what comes after the last row read of a run with more to come is not certain yet
            upto = min([int(place[e - 1]) for r, e in zip(live, ends) if waiting[r]], default=len(o) - 1) + 1
            yield Batch(self.schema, {k: a[o[:upto]] for k, a in cols.items()})
            start = 0
            for r, e in zip(live, ends):
                rest = place[start:e] >= upto
                have[r] = [a[rest] for a in have[r]]
                start = e

    def drop(self):
        self._free()
        self.parts, self.runs = [], []

    __del__ = drop


def aligned(kept):
    """take(n): the next n rows of kept rows, front to back; for results that go beside the rows they belong to."""
    it, rest = iter(kept), None

    def take(n):
        nonlocal rest
        parts, need = [], n
        while need > 0:
            if rest is None or not rest.num_rows:
                rest = next(it)
            part = rest.head(need)
            need -= part.num_rows
            rest = Batch(rest.schema, {k: a[part.num_rows:] for k, a in rest.columns.items()})
            parts.append(part)
        if len(parts) == 1:
            return parts[0]
        return Batch.concat(parts) if parts else Batch(kept.schema, {f.name: np.empty(0, dtype=float if f.type == NUMBER else object) for f in kept.schema.fields})

    return take
