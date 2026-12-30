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
"""Growing decision trees and gradient boosting from rows in blocks. Not a step itself.

The splits are those of an exact CART search (every value of every feature is tried,
Breiman et al. 1984), as scikit-learn makes them, but a tree grows level by level:
one round over the rows gives, for all nodes of a level at once, the figures per
feature and value, and the best split follows from those (as in SLIQ, Mehta,
Agrawal and Rissanen 1996). A round needs no more rows in memory than a block.
When two features split equally well, the first one is taken.
"""
import numpy as np

from qstudio.keytable import KeyTable
from qstudio.table import NUMBER, Batch, Field, Schema

GAP = 1e-7  # values closer than this are not told apart, as in scikit-learn
PART = 1 << 20  # rows worked on at a time
EPS = np.finfo(float).eps


class State:
    """Numbers per row beside the rows of a Rows, that change from round to round."""

    def __init__(self, store, width=1):
        self.schema = Schema([Field(f"s{i}", NUMBER) for i in range(width)])
        self.store, self.kept = store, store.keep(self.schema)

    def __iter__(self):
        for b in self.kept:
            yield np.column_stack(list(b.columns.values())) if len(self.schema.fields) > 1 else b["s0"]

    def next(self):
        """The state of the round after this one, to add to."""
        return State(self.store, len(self.schema.fields))

    def add(self, a):
        self.kept.add(Batch(self.schema, {f.name: (a[:, i] if a.ndim > 1 else a).astype(float) for i, f in enumerate(self.schema.fields)}))


class Rows:
    """The encoded features of the training rows. blocks(): a new round of (matrix of the features, outcome).
    A number is held as its place among the different values of its feature."""

    def __init__(self, store, blocks, binary):
        """binary: per feature whether it only holds 0 and 1 (a value of a text)."""
        self.store, self.p, self.binary = store, len(binary), binary
        tables = [None if b else KeyTable(store, [NUMBER], ["sum"]) for b in binary]
        for X, y in blocks():
            for j, t in enumerate(tables):
                if t is not None:
                    t.add([X[:, j].astype(np.float32).astype(float)], [np.ones(len(X))])
        self.values = [np.array([0, 1], dtype=np.float32) if t is None else np.concatenate([k[0].astype(np.float32) for k, _ in t.blocks()]) for t in tables]
        self.schema = Schema([Field(f"r{j}", NUMBER) for j in range(self.p)] + [Field("y", NUMBER)])
        self.kept, waiting, n = store.keep(self.schema), [], 0
        for X, y in blocks():
            waiting.append([X[:, j] if b else np.searchsorted(v, X[:, j].astype(np.float32)).astype(float) for j, (b, v) in enumerate(zip(binary, self.values))] + [y])
            n += len(y)
            if n >= PART:
                self._keep(waiting)
                waiting, n = [], 0
        if waiting:
            self._keep(waiting)
        self.n = self.kept.num_rows

    def _keep(self, waiting):
        self.kept.add(Batch(self.schema, {f.name: np.concatenate(c) for f, c in zip(self.schema.fields, zip(*waiting))}))

    def __iter__(self):
        for b in self.kept:
            yield [b[f"r{j}"].astype(np.intp) for j in range(self.p)], b["y"]


def cut(values, low, high):
    """The threshold between two values, as scikit-learn picks it."""
    a, b = float(values[low]), float(values[high])
    t = a / 2 + b / 2
    return a if t == b or not np.isfinite(t) else t


class Best:
    """The best split so far of every node of a level."""

    def __init__(self, nodes):
        self.score, self.feature = np.full(nodes, -np.inf), np.full(nodes, -1)
        self.low, self.high = np.zeros(nodes, dtype=np.intp), np.zeros(nodes, dtype=np.intp)


def scan(best, j, values, blocks, total, sums):
    """Look for better splits on feature j. blocks: (node, place of the value, rows, figures) in order of node and
    value; total, sums: rows and figures per node. The score is the drop of the impurity but for a constant."""
    before = None
    here = Best(len(total))
    for node, place, n, S in blocks:
        new = np.r_[True, node[1:] != node[:-1]]
        N, C = np.cumsum(n), np.cumsum(S, axis=0)
        at = np.flatnonzero(new)
        run = np.cumsum(new) - 1
        base_n, base_s = np.r_[0.0, N][at], np.concatenate([np.zeros((1, S.shape[1])), C])[at]
        if before is not None and before[0] == node[0]:
            base_n[0] -= before[2]
            base_s[0] -= before[3]
        left_n, left = N - base_n[run], C - base_s[run]
        if before is not None:  # the last value of the block before may split from the first of this one
            node, place = np.r_[before[0], node], np.r_[before[1], place]
            left_n, left = np.r_[before[2], left_n], np.concatenate([before[3][None], left])
        ok = np.flatnonzero((node[1:] == node[:-1]) & (values[place[1:]] > values[place[:-1]].astype(float) + GAP))
        before = (node[-1], place[-1], left_n[-1], left[-1])
        if not len(ok):
            continue
        g, ln, ls = node[ok], left_n[ok], left[ok]
        rs = sums[g] - ls
        score = (ls ** 2).sum(axis=1) / ln + (rs ** 2).sum(axis=1) / (total[g] - ln)
        start = np.flatnonzero(np.r_[True, g[1:] != g[:-1]])
        top = np.maximum.reduceat(score, start)
        first = np.flatnonzero(score == np.repeat(top, np.diff(np.r_[start, len(g)])))
        _, one = np.unique(g[first], return_index=True)
        first = first[one]
        who = g[first]
        up = score[first] > here.score[who]
        who, first = who[up], first[up]
        here.score[who], here.low[who], here.high[who] = score[first], place[ok[first]], place[ok[first] + 1]
    up = here.score > best.score
    best.feature[up] = j
    for name in ("score", "low", "high"):
        getattr(best, name)[up] = getattr(here, name)[up]


class Tree:
    """left, right (-1: a leaf), feature (-2), threshold (-2), value, impurity, n per node."""

    def importance(self, p):
        out, inner = np.zeros(p), self.left >= 0
        l, r, w = self.left[inner], self.right[inner], self.n * self.impurity
        np.add.at(out, self.feature[inner], w[inner] - w[l] - w[r])
        return out / self.n[0]


def grow(rows, target, classes, depth):
    """A tree on all rows. target(): a new round of the outcome per block of rows: a number, or the number of
    the class when classes > 0. Returns (tree, State with the leaf of every row)."""
    store, width = rows.store, classes or 1
    nodes = {"left": [], "right": [], "feature": [], "threshold": [], "value": [], "impurity": [], "n": []}
    active, state, level, best, middle = np.array([0]), None, 0, None, 0.0
    if not classes:
        n = s = 0.0
        for t in target():
            n, s = n + len(t), s + float(t.sum())
        middle = s / n
    size, whole = 1, None  # how many nodes there are
    while True:
        # one round: every row goes to its node of this level, and the figures of the level are added up
        A = len(active)
        place = np.full(size, -1, dtype=np.intp)
        place[active] = np.arange(A)
        now, count, sums, square = State(store), np.zeros(A), np.zeros((A, width)), np.zeros(A)
        last = depth is not None and level >= depth
        hist = [None if last else Histogram(store, A, len(v), width) for v in rows.values]
        states = iter(state) if state is not None else None
        for (R, _), t in zip(rows, target()):
            at = np.zeros(len(t), dtype=np.intp) if state is None else next(states).astype(np.intp)
            if best is not None:
                for j in np.unique(split_f[split_f >= 0]).tolist():
                    mine = split_f[at] == j
                    at[mine] = np.where(R[j][mine] <= split_low[at[mine]], left_of[at[mine]], right_of[at[mine]])
            now.add(at)
            g = place[at]
            if (g < 0).any():
                inside = g >= 0
                g, t, R = g[inside], t[inside], [r[inside] for r in R]
            count += np.bincount(g, minlength=A)
            if classes:
                k = t.astype(np.intp)
                sums += np.bincount(g * width + k, minlength=A * width).reshape(A, width)
            else:
                t = t - middle
                sums[:, 0] += np.bincount(g, weights=t, minlength=A)
                square += np.bincount(g, weights=t * t, minlength=A)
            for h, r in zip(hist, R):
                if h is not None:
                    h.add(g, r, k if classes else t)
        state = now
        if classes:
            share = sums / count[:, None]
            impurity = 1 - (share ** 2).sum(axis=1)
            value, pure = share, impurity <= EPS
        else:
            mean = sums[:, 0] / count
            impurity = np.maximum(square / count - mean ** 2, 0.0)
            whole = float(square[0] / count[0]) if whole is None else whole
            value, pure = (mean + middle)[:, None], impurity <= EPS * max(EPS, min(1.0, whole))
        nodes["value"].append(value)
        nodes["impurity"].append(np.where(pure, 0.0, impurity))
        nodes["n"].append(count)
        best = Best(A)
        if not last:
            for j, h in enumerate(hist):
                scan(best, j, rows.values[j], h.blocks(), count, sums)
            best.feature[pure | (count < 2)] = -1
        go = np.flatnonzero(best.feature >= 0)
        left = np.full(A, -1, dtype=np.intp)
        left[go] = size + 2 * np.arange(len(go))
        right = np.where(left >= 0, left + 1, -1)
        nodes["left"].append(left)
        nodes["right"].append(right)
        nodes["feature"].append(np.where(left >= 0, best.feature, -2))
        nodes["threshold"].append(np.array([cut(rows.values[f], a, b) if f >= 0 and l >= 0 else -2.0 for f, a, b, l in zip(best.feature, best.low, best.high, left)]))
        if not len(go):
            break
        split_f, split_low, left_of, right_of = (np.full(size + 2 * len(go), -1, dtype=np.intp) for _ in range(4))
        split_f[active], split_low[active], left_of[active], right_of[active] = np.where(left >= 0, best.feature, -1), best.low, left, right
        active = np.concatenate([[a, a + 1] for a in left[go].tolist()])
        size += 2 * len(go)
        level += 1
    # number the nodes the way they are read: a node, all of its left side, all of its right side
    flat = {k: np.concatenate(v) for k, v in nodes.items()}
    order, todo = [], [0]
    while todo:
        i = todo.pop()
        order.append(i)
        if flat["left"][i] >= 0:
            todo += [flat["right"][i], flat["left"][i]]
    order = np.array(order)
    place = np.empty(len(order), dtype=np.intp)
    place[order] = np.arange(len(order))
    tree = Tree()
    for k, v in flat.items():
        v = v[order]
        setattr(tree, k, np.where(v >= 0, place[v], -1) if k in ("left", "right") else v)
    leaves = State(store)
    for a in state:
        leaves.add(place[a.astype(np.intp)])
    return tree, leaves


class Histogram:
    """Per node and value of a feature: how many rows, and the sum of the outcome or the rows per class."""

    def __init__(self, store, nodes, values, width):
        self.nodes, self.values, self.width = nodes, values, width
        self.store, self.cells, self.table, self.rows = store, None, None, 0

    def add(self, g, r, t):
        w, size = self.width, self.nodes * self.values
        key = g * self.values + r
        if self.table is None and (self.cells is not None or size * w <= max(1 << 16, 8 * len(g))) and size * w * 16 <= self.store.budget:
            n = np.bincount(key, minlength=size).astype(float)
            S = np.bincount(key * w + t, minlength=size * w).astype(float).reshape(size, w) if w > 1 else np.bincount(key, weights=t, minlength=size)[:, None]
            self.cells = (n, S) if self.cells is None else (self.cells[0] + n, self.cells[1] + S)
            return
        if self.table is None:
            self.table = KeyTable(self.store, [NUMBER], ["sum"] * (1 + w))
            if self.cells is not None:
                at = np.flatnonzero(self.cells[0])
                self.table.add([at.astype(float)], [self.cells[0][at], *self.cells[1][at].T])
                self.cells = None
        cols = [(t == k).astype(float) for k in range(w)] if w > 1 else [t]
        self.table.add([key.astype(float)], [np.ones(len(g)), *cols])

    def blocks(self):
        if self.table is not None:
            for (key,), (n, *S) in self.table.blocks():
                key = key.astype(np.intp)
                yield key // self.values, key % self.values, n, np.column_stack(S)
        elif self.cells is not None:
            at = np.flatnonzero(self.cells[0])
            yield at // self.values, at % self.values, self.cells[0][at], self.cells[1][at]


class Boosting:
    """Gradient boosting of trees (Friedman 2001) with the start, the leaves and the step of scikit-learn."""

    def __init__(self, rows, classes, trees, depth, rate):
        store, n = rows.store, rows.n
        many = classes if classes > 2 else 1
        if classes:
            share = np.zeros(classes)
            for _, y in rows:
                share += np.bincount(y.astype(np.intp), minlength=classes)
            share = np.clip(share / n, EPS, 1 - EPS)
            self.init = np.log(share) - np.log(share).mean() if many > 1 else np.array([np.log(share[1] / (1 - share[1]))])
        else:
            total = np.zeros(1)
            for _, y in rows:
                total += y.sum()
            self.init = total / n
        self.per_stage, self.trees, self.gain = many, [], np.zeros(rows.p)
        raw = State(store, many)
        for _, y in rows:
            raw.add(np.tile(self.init, (len(y), 1)))

        def chances(z):
            if many == 1:
                return 1 / (1 + np.exp(-z))
            e = np.exp(z - z.max(axis=1, keepdims=True))
            return e / e.sum(axis=1, keepdims=True)

        for _ in range(trees):
            before, after = raw, raw
            for k in range(many):
                def rest():
                    """What is left to explain, per row."""
                    for (_, y), z in zip(rows, before):
                        if not classes:
                            yield y - z
                        elif many == 1:
                            yield y - chances(z)
                        else:
                            yield (y == k) - chances(z)[:, k]

                tree, leaves = grow(rows, rest, 0, depth)
                m = len(tree.left)
                if classes:  # one Newton step per leaf
                    up, down = np.zeros(m), np.zeros(m)
                    for (_, y), r, leaf in zip(rows, rest(), leaves):
                        leaf, y = leaf.astype(np.intp), y if many == 1 else (y == k) * 1.0
                        up += np.bincount(leaf, weights=r, minlength=m)
                        down += np.bincount(leaf, weights=(y - r) * (1 - y + r), minlength=m)
                    step = np.where(down / tree.n > 1e-150, up / np.where(down > 0, down, 1), 0.0) * ((many - 1) / many if many > 1 else 1)
                    tree.value[:, 0] = np.where(tree.left < 0, step, tree.value[:, 0])
                new = raw.next()
                for z, leaf in zip(after, leaves):
                    z = z.copy()
                    d = rate * tree.value[leaf.astype(np.intp), 0]
                    if many == 1:
                        z += d
                    else:
                        z[:, k] += d
                    new.add(z)
                after = new
                self.trees.append(tree)
                if m > 1:
                    self.gain += tree.importance(rows.p)
            raw = after
        self.importance = self.gain / self.gain.sum() if self.gain.sum() > 0 else self.gain
