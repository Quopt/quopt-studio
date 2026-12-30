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
"""Ranks and pairs of rows that never have to be in memory whole. Not a step itself.

A rank follows from the sorted rows or, when only sums of ranks are needed, from
the different values with their counts in order (a KeyTable). What does not fit in
memory goes through the temporary storage of the run (qstudio/store.py)."""
import numpy as np

from block_common import Segments, in_order
from qstudio.keytable import runs_of
from qstudio.table import NUMBER, Batch, Field, Schema

PART = 1 << 20  # rows whose order is compared in memory at once


def whole_runs(blocks, nk):
    """The blocks of a KeyTable cut so that rows with the same first nk keys are never split over two blocks."""
    rest = None
    for keys, vals in blocks:
        cols = [*keys, *vals]
        if rest is not None:
            cols = [np.concatenate(c) for c in zip(rest, cols)]
        last = runs_of(cols[:nk])[0][-1]
        rest = [c[last:] for c in cols]
        if last:
            yield [c[:last] for c in cols[:len(keys)]], [c[:last] for c in cols[len(keys):]]
    if rest is not None:
        yield rest[:len(keys)], rest[len(keys):]


def ranked(blocks):
    """From different values in order with counts (value first, more keys after it): (keys, count, average rank of the
    value, how many rows have the value once per value else 0)."""
    below = 0.0
    for keys, (n,) in whole_runs(blocks, 1):
        new, code = runs_of(keys[:1])
        t = np.add.reduceat(n, new)
        start = below + np.r_[0.0, np.cumsum(t)[:-1]]
        ties = np.zeros(len(n))
        ties[new] = t
        yield keys, n, (start + (t + 1) / 2)[code], ties
        below = start[-1] + t[-1]


PAIR = Schema([Field("a", NUMBER), Field("b", NUMBER)])


def _second(store, pairs, first):
    """The pairs sorted by b, with in place of a what first(block, place, place in the tie, ties) says of the order by a."""
    one = store.sorter(PAIR, ["a", "b"])
    for a, b in pairs():
        one.add(Batch(PAIR, {"a": a, "b": b}))
    two = store.sorter(PAIR, ["b", "a"])
    ordered, levels = in_order(store, one, PAIR), [[], ["a"], ["a", "b"]]
    for b, places in Segments(store, ordered, levels):
        two.add(Batch(PAIR, {"a": first(places), "b": b["b"]}))
    ordered.drop()
    return in_order(store, two, PAIR)


def spearman(store, pairs, moments):
    """The Moments of the ranks (ties: the average rank) of pairs() of numbers without missing values."""
    average = lambda place, tie, equal: place - tie + (equal + 1) / 2
    for b, ((place, _, _), (tie, equal, _)) in Segments(store, _second(store, pairs, lambda p: average(p[0][0], p[1][0], p[1][1])), [[], ["b"]]):
        moments.add(np.column_stack([b["a"], average(place, tie, equal)]))
    return moments


def inversions(a):
    """How many pairs of whole numbers (0 or more) stand in the wrong order, bit by bit."""
    a, total = np.asarray(a, dtype=np.int64), 0
    for bit in range(int(a.max()).bit_length() - 1 if len(a) else -1, -1, -1):
        one = (a >> bit) & 1
        group = a >> (bit + 1)  # equal higher bits stand together already
        start = np.flatnonzero(np.r_[True, group[1:] != group[:-1]])
        size = np.diff(np.r_[start, len(a)])
        ones = np.cumsum(one)
        before = ones - one - np.repeat(np.r_[0, ones][start], size)  # ones before it in its group
        total += int(before[one == 0].sum())
        first = np.repeat(start, size)
        zeros = np.repeat(size - np.add.reduceat(one, start), size)
        to = np.where(one == 1, first + zeros + before, np.arange(len(a)) - before)
        out = np.empty_like(a)
        out[to] = a
        a = out
    return total


def kendall(store, pairs):
    """(n, discordant pairs, ties [pairs, x(x-1)(x-2), x(x-1)(2x+5)] of a and of b, tied pairs in both)."""
    ties_a, ties_b, both = np.zeros(3), np.zeros(3), 0.0

    def count(t):
        return np.array([(t * (t - 1) / 2).sum(), (t * (t - 1.0) * (t - 2)).sum(), (t * (t - 1.0) * (2 * t + 5)).sum()])

    def first(p):
        nonlocal ties_a, both
        (place, _, _), (in_a, a, _), (in_ab, ab, _) = p
        ties_a = ties_a + count(a[in_a == 0].astype(float))
        both += count(ab[in_ab == 0].astype(float))[0]
        return place.astype(float)

    rows = _second(store, pairs, first)
    n, dis = rows.num_rows, 0
    parts = max(1, -(-n // PART))
    seen = np.zeros(parts, dtype=np.int64)
    by_part = store.sorter(PAIR, ["a"])  # a: the part of the place, b: the place in the part; the order within a part stays
    # In the order of b, two rows are discordant when their places in the order of a are the wrong way round.
    for b, (_, (tie, equal, _)) in Segments(store, rows, [[], ["b"]]):
        ties_b = ties_b + count(equal[tie == 0].astype(float))
        place = b["a"].astype(np.int64)
        part = place // PART
        if parts > 1:
            later = np.cumsum(seen[::-1])[::-1] - seen
            dis += int(later[part].sum()) + inversions(part)
            seen += np.bincount(part, minlength=parts)
        by_part.add(Batch(PAIR, {"a": part.astype(float), "b": (place % PART).astype(float)}))
    have, now = [], None
    for b in by_part.blocks():
        starts, _ = runs_of([b["a"]])
        for i, j in zip(starts, np.r_[starts[1:], b.num_rows]):
            if b["a"][i] != now:
                dis += inversions(np.concatenate(have)) if have else 0
                have, now = [], b["a"][i]
            have.append(b["b"][i:j])
    dis += inversions(np.concatenate(have)) if have else 0
    return n, dis, ties_a, ties_b, both


def parts_of(table):
    """From a KeyTable of (group number, value) with counts: per group and block (group, values, counts, how many came before)."""
    group, before = None, 0.0
    for (g, x), (n,) in table.blocks():
        starts, _ = runs_of([g])
        for i, j in zip(starts.tolist(), np.r_[starts[1:], len(g)].tolist()):
            if g[i] != group:
                group, before = g[i], 0.0
            yield int(group), x[i:j], n[i:j], before
            before += float(n[i:j].sum())


def at_places(table, places):
    """{group: the values at the given places (from 0, ascending) in its sorted values}, from a KeyTable of (group number, value) with counts."""
    out = {g: np.full(len(p), np.nan) for g, p in places.items()}
    for g, x, n, before in parts_of(table):
        want = places.get(g)
        if want is None:
            continue
        run = before + np.cumsum(n)
        i, j = np.searchsorted(want, [before, run[-1]])
        out[g][i:j] = x[np.searchsorted(run, want[i:j], side="right")]
    return out
