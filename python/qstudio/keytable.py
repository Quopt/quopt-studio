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
"""A table of keys with running figures, for any number of keys.

This is what "group by" needs: rows come in block by block, rows with the same
key are merged, and at the end the keys come out in order. As long as it fits
the memory budget everything stays in memory; beyond that the table is written
to the temporary file as a sorted run and starts again, and at the end the runs
are merged block by block. The result is the same either way.

Numbers sort upwards, texts by character code; a missing key comes last.

Kinds of figures ("ops"):
- "sum", "min", "max": the obvious ones (min and max skip NaN);
- "var": three columns in a row, weight, mean and sum of squared deviations,
  merged the way Chan, Golub and LeVeque (1983) describe;
- "first": two columns in a row, a place and a value: the value at the lowest
  place (a NaN place does not count).
"""
import numpy as np

from .store import text_bytes
from .table import STRING

BLOCK = 1 << 16
WIDTH = {"sum": 1, "min": 1, "max": 1, "var": 3, "first": 2}


def group_codes(cols):
    """(first, codes): numbers per row the combination of the values of integer or
    float columns, in ascending order (NaN last), and gives a row of each."""
    if len(cols) == 1:
        a = cols[0]
        if a.dtype.kind in "iu" and len(a):
            lo, hi = int(a.min()), int(a.max())
            if hi - lo < 4 * len(a) + 1024:  # small range: count instead of sort
                there = np.zeros(hi - lo + 1, dtype=np.intp)
                place = a - lo
                there[place[::-1]] = np.arange(len(a) - 1, -1, -1) + 1  # the first row of each value stays
                vals = np.flatnonzero(there)
                first = there[vals] - 1
                there[vals] = np.arange(len(vals))
                return first, there[place]
        _, first, codes = np.unique(a, return_index=True, return_inverse=True)
        return first, codes
    order = np.lexsort(cols[::-1])
    new = np.zeros(len(order), dtype=bool)
    if len(order):
        new[0] = True
    for c in cols:
        s = c[order]
        new[1:] |= (s[1:] != s[:-1]) & ~((s[1:] != s[1:]) & (s[:-1] != s[:-1]))
    codes = np.empty(len(order), dtype=np.intp)
    codes[order] = np.cumsum(new) - 1
    return order[new], codes


def merge_vars(codes, n, w, m, s):
    """Weight, mean and sum of squares per group, from parts of the groups."""
    W = np.bincount(codes, weights=w, minlength=n)
    with np.errstate(divide="ignore", invalid="ignore"):
        ref = np.zeros(n)  # deviations from one mean of the group: no digits are lost on large numbers
        some = w > 0
        ref[codes[some]] = m[some]
        M = ref + np.where(W > 0, np.bincount(codes, weights=np.where(w > 0, w * (m - ref[codes]), 0.0), minlength=n) / W, 0.0)
    S = np.bincount(codes, weights=s + np.where(w > 0, w * (m - M[codes]) ** 2, 0.0), minlength=n)
    return W, M, S


def reduce_ops(ops, vals, codes, n):
    out, i = [], 0
    for op in ops:
        if op == "sum":
            out.append(np.bincount(codes, weights=vals[i], minlength=n))
        elif op == "var":
            out.extend(merge_vars(codes, n, *vals[i:i + 3]))
        elif op == "first":
            r, v = np.full(n, np.nan), np.full(n, np.nan)
            np.fmin.at(r, codes, vals[i])
            here = vals[i] == r[codes]
            v[codes[here]] = vals[i + 1][here]
            out += [r, v]
        else:
            r = np.full(n, np.nan)
            (np.fmin if op == "min" else np.fmax).at(r, codes, vals[i])
            out.append(r)
        i += WIDTH[op]
    return out


class KeyTable:
    def __init__(self, store, types, ops):
        """types: "number" or "string" per key column; ops: the figures, in order."""
        self.store, self.types, self.ops = store, list(types), list(ops)
        self.pool = [{} if t == STRING else None for t in self.types]  # text -> code, per text key
        self.parts, self.pending, self.merged = [], 0, 0
        self.runs = []
        self.held = 0
        self.texts = 0
        self.patience = 1

    # ---- in
    def _encode(self, i, a):
        """A key column as numbers that sort equal when the keys are equal; missing is -1 or NaN."""
        pool = self.pool[i]
        if pool is None:
            return a
        vals = a.tolist()
        new = [v for v in dict.fromkeys(vals) if v is not None and v not in pool]
        if new:
            pool.update(zip(new, range(len(pool), len(pool) + len(new))))
            size = 2 * text_bytes(np.array(new, dtype=object)) + 60 * len(new)
            self.texts += size
            self._hold(size)
        get = pool.get
        return np.fromiter((get(v, -1) for v in vals), dtype=np.int64, count=len(vals)) if None in vals else \
            np.fromiter(map(pool.__getitem__, vals), dtype=np.int64, count=len(vals))

    def encode(self, i, a):
        """The codes of a key column, to pass to add() with coded=True (one column used by several tables is coded once)."""
        return self._encode(i, a)

    def add(self, keys, vals, reduce=True):
        """One block: a list of key columns and one list of figures (each as long as the keys)."""
        n = len(keys[0])
        if not n:
            return
        keys = [self._encode(i, k) for i, k in enumerate(keys)]
        if reduce and self.patience == 1:
            keys, vals = self._reduce(keys, vals)
            self.patience = 8 if len(keys[0]) > n * 0.7 and n > 1000 else 1
        self._part(keys, vals)

    def _part(self, keys, vals):
        self.parts.append((keys, vals))
        self._hold(sum(a.nbytes for a in (*keys, *vals)))
        self.pending += len(keys[0])
        # merging pays when many rows share a key; when few do, it waits until memory asks for it
        if self.pending > max(1 << 18, self.merged * self.patience) or (self.store.used > self.store.budget / 3 and self.pending > self.merged // 4):
            self.compact()
            # merging needs working space of its own: up to three times what is held
            if self.store.used > self.store.budget / 3 and self.merged > BLOCK // 4:
                self.spill()

    def _hold(self, size):
        self.held += size
        self.store.used += size

    def _reduce(self, keys, vals):
        first, codes = group_codes(keys)
        return [k[first] for k in keys], reduce_ops(self.ops, vals, codes, len(first))

    def compact(self):
        if len(self.parts) > 1 or self.pending:
            keys = [np.concatenate(c) for c in zip(*[k for k, _ in self.parts])]
            vals = [np.concatenate(c) for c in zip(*[v for _, v in self.parts])]
            self.parts = []
            before = len(keys[0])
            keys, vals = self._reduce(keys, vals)
            self.patience = 8 if len(keys[0]) > before * 0.7 else 1
            self.parts = [(keys, vals)]
            self._hold(sum(a.nbytes for a in (*keys, *vals)) + self.texts - self.held)
        self.merged, self.pending = len(self.parts[0][0][0]) if self.parts else 0, 0

    # ---- out
    def _sorted(self):
        """The table in memory, in key order, with texts instead of codes."""
        self.compact()
        if not self.parts:
            return None
        keys, vals = self.parts[0]
        by, texts = [], []
        for k, pool in zip(keys, self.pool):
            if pool is None:
                by.append(k)
                texts.append(None)
                continue
            words = np.empty(len(pool) + 1, dtype=object)
            words[:-1] = list(pool)
            rank = np.empty(len(pool) + 1, dtype=np.int64)
            rank[sorted(range(len(pool)), key=words.__getitem__)] = np.arange(len(pool))
            rank[-1] = len(pool)  # missing last
            by.append(rank[k])
            texts.append(words)
        if len(by) > 1 or texts[0] is not None:
            o = np.lexsort(by[::-1])
            keys, vals = [k[o] for k in keys], [v[o] for v in vals]
        return [k if t is None else t[k] for k, t in zip(keys, texts)], vals

    def spill(self):
        done = self._sorted()
        if done is None:
            return
        keys, vals = done
        n = len(keys[0])
        self.runs.append([[self.store.put_column(a[i:i + BLOCK]) for a in (*keys, *vals)] for i in range(0, n, BLOCK)])
        self._clear()

    def _clear(self):
        self.parts, self.pending, self.merged, self.texts = [], 0, 0, 0
        self.pool = [{} if t == STRING else None for t in self.types]
        self.store.used -= self.held
        self.held = 0

    def blocks(self):
        """[(keys, figures)] in key order; every key is in exactly one block."""
        if not self.runs:
            done = self._sorted()
            if done is not None:
                yield done
            return
        if self.parts:
            self.spill()
        yield from self._merge()

    def unordered(self):
        """The figures of every key, without the keys and in no order: for what does not depend on either."""
        if self.runs:
            for _, vals in self.blocks():
                yield vals
        else:
            self.compact()
            for _, vals in self.parts:
                yield vals

    def _merge(self):
        nk = len(self.types)
        waiting = [list(run) for run in self.runs]
        have = [None] * len(waiting)
        while True:
            for r, run in enumerate(waiting):
                while run and (have[r] is None or len(have[r][0]) < BLOCK // 2):
                    more = [self.store.get_column(ref) for ref in run.pop(0)]
                    have[r] = more if have[r] is None else [np.concatenate(c) for c in zip(have[r], more)]
            live = [r for r, h in enumerate(have) if h is not None and len(h[0])]
            if not live:
                return
            cols = [np.concatenate(c) for c in zip(*[have[r] for r in live])]
            by = [_ranks(c) if t == STRING else c for c, t in zip(cols[:nk], self.types)]
            first, codes = group_codes(by)
            ends = np.cumsum([len(have[r][0]) for r in live])
            # a run with more to come is only known up to the last key read
            bound = min([codes[e - 1] for r, e in zip(live, ends) if waiting[r]], default=len(first) - 1)
            take = codes <= bound
            yield [c[first[:bound + 1]] for c in cols[:nk]], reduce_ops(self.ops, [v[take] for v in cols[nk:]], codes[take], bound + 1)
            start = 0
            for r, e in zip(live, ends):
                rest = ~take[start:e]
                have[r] = [a[rest] for a in have[r]] if waiting[r] or rest.any() else None
                start = e

    def drop(self):
        self.store.used -= self.held
        self.held, self.parts, self.runs = 0, [], []

    __del__ = drop


def _ranks(a):
    """Texts as numbers in the same order, a missing text last."""
    vals = a.tolist()
    words = sorted({v for v in vals if v is not None})
    place = {v: i for i, v in enumerate(words)}
    place[None] = len(words)
    return np.fromiter(map(place.__getitem__, vals), dtype=np.int64, count=len(vals))


class Numbering:
    """Numbers the groups of rows 0, 1, 2 ... in order of first appearance, over all blocks."""

    def __init__(self):
        self.keys = {}

    def __len__(self):
        return len(self.keys)

    def codes(self, cols):
        """The number of every row, for the combination of the values of cols."""
        local, parts = [], []
        for c in cols:
            if c.dtype == object:
                vals = c.tolist()
                seen = {v: i for i, v in enumerate(dict.fromkeys(vals))}
                local.append(np.fromiter(map(seen.__getitem__, vals), dtype=np.int64, count=len(vals)))
                parts.append(list(seen))
            else:
                u, inv = np.unique(c, return_inverse=True)
                local.append(inv)
                parts.append([None if v != v else v for v in u.tolist()])
        first, codes = group_codes(local)
        here = list(zip(*[map(p.__getitem__, k[first].tolist()) for p, k in zip(parts, local)]))
        place = np.empty(len(here), dtype=np.int64)
        for i in np.argsort(first).tolist():
            place[i] = self.keys.setdefault(here[i], len(self.keys))
        return place[codes]


def runs_of(cols):
    """(starts, codes) of rows that are already in order of their key."""
    n = len(cols[0])
    new = np.zeros(n, dtype=bool)
    new[0] = True
    for c in cols:
        a, b = c[1:], c[:-1]
        new[1:] |= (a != b) & ~((a != a) & (b != b)) if c.dtype != object else a != b
    return np.flatnonzero(new), np.cumsum(new) - 1


def key_at(cols, i):
    return tuple(None if v != v else v for v in (c[i] for c in cols))


def values_at(table, nk, want):
    """Order statistics per group, from a KeyTable whose keys are the group (nk columns) and a number and
    whose figure is a weight (or a count).

    want(W) gives, for the total weights W of some groups, an array (groups, m) of weights to
    reach. Yields (group keys, number of different values, W, values): values[g, j] is the first
    value, in order, at which the running weight of the group reaches want[g, j].
    A group may go on over many blocks; its total is then added up in a round before."""
    totals, blocks = {}, table.blocks()
    here = next(blocks, None)
    after = next(blocks, None)
    if after is not None:
        for keys, (w,) in table.blocks():
            new, code = runs_of(keys[:nk])
            sums = np.bincount(code, weights=w)
            for j in {0, len(new) - 1}:
                k = key_at(keys[:nk], new[j])
                totals[k] = totals.get(k, 0.0) + float(sums[j])
        blocks = table.blocks()
        here, after = next(blocks), next(blocks, None)
    open_ = None  # the group that goes on in the next block: key, running weight, different values, values found
    while here is not None:
        keys, (w,) = here
        new, code = runs_of(keys[:nk])
        g, x = len(new), keys[nk]
        ends = np.r_[new[1:], len(x)]
        W = np.add.reduceat(w, new)
        n = (ends - new).astype(float)
        before = np.zeros(g)
        if totals:
            for j in {0, g - 1}:
                W[j] = totals.get(key_at(keys[:nk], new[j]), W[j])
        if open_ is not None:
            before[0] = open_["run"]
            n[0] += open_["n"]
        run = np.cumsum(w)
        base = np.r_[0.0, run][new] - before
        aim = want(W)
        at = np.searchsorted(run, aim + base[:, None])
        found = (at >= new[:, None]) & (at < ends[:, None]) & (aim > before[:, None])
        # rounding of the running weight must not push the last value out of its group
        last = (at >= ends[:, None]) & (aim >= W[:, None] * (1 - 1e-9))
        got = np.where(found, x[np.minimum(at, len(x) - 1)], np.nan)
        goes_on = after is not None and key_at(keys[:nk], new[-1]) == key_at(after[0][:nk], 0)
        done = g - 1 if goes_on else g
        got[:done] = np.where(last[:done] & ~found[:done], x[ends[:done] - 1][:, None], got[:done])
        if open_ is not None:
            got[0] = np.where(np.isnan(open_["got"]), got[0], open_["got"])
        if done:
            yield [k[new[:done]] for k in keys[:nk]], n[:done], W[:done], got[:done]
        open_ = {"run": float(run[-1] - base[-1]), "n": n[-1], "got": got[-1]} if goes_on else None
        here, after = after, next(blocks, None) if after is not None else None


HALF = 1e-9  # rounding of a running weight that lands exactly on half


def medians(table, nk):
    """(group keys, number of different values, W, weighted median): the value where the running weight passes
    half, or the mean of the two values around it when it lands on half exactly."""
    for keys, n, W, got in values_at(table, nk, lambda W: np.column_stack([W / 2 * (1 - HALF), W / 2 * (1 + HALF)])):
        yield keys, n, W, np.where(got[:, 0] == got[:, 1], got[:, 0], (got[:, 0] + got[:, 1]) / 2)


def quantiles(table, nk, ps):
    """(group keys, count, values[g, len(ps)]): the quantiles as np.quantile gives them (linear), from counts."""
    ps = np.asarray(ps, dtype=float)

    def want(W):
        h = (W[:, None] - 1) * ps
        return np.concatenate([np.floor(h) + 1, np.ceil(h) + 1], axis=1)

    for keys, _, W, got in values_at(table, nk, want):
        h = (W[:, None] - 1) * ps
        a, b = got[:, :len(ps)], got[:, len(ps):]
        with np.errstate(invalid="ignore"):
            yield keys, W, np.where(a == b, a, a + (b - a) * (h - np.floor(h)))


def quantiles_of(table, ps):
    """The quantiles of one column of numbers, from a KeyTable of its values with their counts."""
    for _, _, q in quantiles(_with_constant(table), 1, ps):
        return q[0]
    return np.full(len(ps), np.nan)


class _with_constant:  # noqa: N801
    """A KeyTable with one key (a number) seen as a table with one group."""

    def __init__(self, table):
        self.table = table

    def blocks(self):
        for keys, vals in self.table.blocks():
            yield [np.zeros(len(keys[0])), *keys], vals
