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
"""ml.anomaly — flag unusual rows over several number columns.

Kind `blocks`. Methods: isolation forest (Liu, Ting & Zhou 2008; unusual rows
are isolated by fewer random splits) and robust z (per column (x − median) /
(1.4826 × MAD), the row's score is the largest absolute value; Iglewicz &
Hoaglin 1993). The expected share sets the threshold: that share of rows with
the highest scores is flagged. For robust z a fixed threshold (3.5) can be
used instead.
"""
import numpy as np

from block_common import ROW, fields, schema_with
from qstudio.keytable import KeyTable, quantiles_of
from qstudio.sorter import aligned
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import columns, numbers, result, table, with_columns


class IsolationForest:
    """Isolation forest of 200 trees, each on its own 256 rows, with the draws of scikit-learn. rows(numbers): the
    features of those rows; n: how many rows there are."""

    def __init__(self, rows, n, p, seed, trees=200):
        from sklearn.tree import ExtraTreeRegressor
        from sklearn.utils.random import sample_without_replacement

        self.size = min(256, n)
        starts, draws = np.random.RandomState(seed).randint(np.iinfo(np.int32).max, size=trees), []
        for s in starts:
            r = np.random.RandomState(s)
            sample_without_replacement(p, p, random_state=r)
            draws.append(sample_without_replacement(n, self.size, random_state=r))
        used, place = np.unique(np.concatenate(draws), return_inverse=True)
        X, y, r, at = rows(used).astype(np.float32), [], np.random.RandomState(seed), 0
        while at < n:  # an outcome without meaning, that the trees need
            part = r.uniform(size=min(1 << 20, n - at))
            y.append(part[used[(used >= at) & (used < at + len(part))] - at])
            at += len(part)
        y = np.concatenate(y)
        self.trees = []
        for s, at in zip(starts, place.reshape(trees, -1)):
            t = ExtraTreeRegressor(max_features=1, splitter="random", max_depth=int(np.ceil(np.log2(max(self.size, 2)))), random_state=np.random.RandomState(s).randint(np.iinfo(np.int32).max))
            t = t.fit(X[at], y[at]).tree_
            self.trees.append((t, t.compute_node_depths() - 1 + self.path(t.n_node_samples)))

    @staticmethod
    def path(n):
        """The mean number of splits to a row in a random tree of n rows."""
        n = np.asarray(n, dtype=float)
        with np.errstate(divide="ignore", invalid="ignore"):
            return np.where(n <= 1, 0.0, np.where(n == 2, 1.0, 2 * (np.log(n - 1) + np.euler_gamma) - 2 * (n - 1) / n))

    def score(self, X):
        """Higher: more unusual, from about 0.3 to 1."""
        X, depth = np.ascontiguousarray(X, dtype=np.float32), np.zeros(len(X))
        for t, d in self.trees:
            depth += d[t.apply(X)]
        whole = len(self.trees) * float(self.path(self.size))
        return 2 ** -(depth / whole) if whole else np.full(len(X), 0.5)


async def run(params, ctx, inputs=None):
    T = table(inputs, "ml.anomaly")
    feats = columns(T, params.get("features"), "features", numeric=True)
    method = params.get("method", "isolation_forest")
    share = float(params.get("expected_share", 0.05))
    if not 0 < share < 0.5:
        raise ValueError("expected share: between 0 and 0.5, for example 0.05")
    if method not in ("isolation_forest", "robust_z"):
        raise ValueError("method must be isolation_forest or robust_z")
    p, names = len(feats), [f"x{j}" for j in range(len(feats))]
    kept, total = ctx.store.keep(Schema([Field(c, NUMBER) for c in (ROW, *names)])), 0
    async for b in T:
        X = np.column_stack([numbers(b, f) for f in feats])
        ok = ~np.isnan(X).any(axis=1)
        kept.add(Batch(kept.schema, {ROW: total + np.flatnonzero(ok).astype(float), **dict(zip(names, X[ok].T))}))
        total += b.num_rows
    n = kept.num_rows

    def blocks():
        for b in kept:
            yield b[ROW], np.column_stack([b[c] for c in names])

    if method == "robust_z":
        def middle(f):
            tables = [KeyTable(ctx.store, [NUMBER], ["sum"]) for _ in feats]
            for _, X in blocks():
                for t, x in zip(tables, f(X).T):
                    t.add([x], [np.ones(len(x))])
            return np.array([quantiles_of(t, [0.5])[0] for t in tables])

        med = middle(lambda X: X)
        mad = 1.4826 * middle(lambda X: np.abs(X - med))

        def score(X):
            return (np.abs(X - med) / np.where(mad > 0, mad, np.inf)).max(axis=1)
    else:
        if not n:
            raise ValueError(f"Found array with 0 sample(s) (shape=(0, {p})) while a minimum of 1 is required by IsolationForest.")

        def rows(want):
            out, at = [], 0
            for _, X in blocks():
                out.append(X[want[(want >= at) & (want < at + len(X))] - at])
                at += len(X)
            return np.concatenate(out)

        score = IsolationForest(rows, n, p, int(params.get("seed", 1))).score
    scores, values = ctx.store.keep(fields(("s", NUMBER))), KeyTable(ctx.store, [NUMBER], ["sum"])
    for _, X in blocks():
        s = score(X)
        scores.add(Batch(scores.schema, {"s": s}))
        values.add([s], [np.ones(len(s))])
    if method == "robust_z" and params.get("threshold"):
        thr = float(params["threshold"])
    else:
        thr = float(quantiles_of(values, [1 - share])[0])
    flagged, top = 0, []
    for (row, X), b in zip(blocks(), scores):
        s = b["s"]
        flagged += int((s >= thr).sum())
        first = np.argsort(-s, kind="stable")[:20]
        top += [(-s[i], row[i], feats[int(np.argmax(np.abs(X[i] - med) / np.where(mad > 0, mad, np.inf)))] if method == "robust_z" else "") for i in first if s[i] >= thr]
        top = sorted(top, key=lambda r: r[:2])[:20]

    def start():
        take = aligned(scores)

        def add(b):
            ok = np.logical_and.reduce([~np.isnan(b[f]) for f in feats])
            s = np.full(b.num_rows, np.nan)
            s[ok] = take(int(ok.sum()))["s"]
            return with_columns(b, [("anomaly_score", NUMBER, s), ("anomaly", NUMBER, np.where(ok, (s >= thr).astype(float), np.nan))])

        return add

    ctx.note(flagged=flagged, threshold=thr)
    return {"data": T.map(schema_with(T.schema, [("anomaly_score", NUMBER), ("anomaly", NUMBER)]), start),
            "summary": result([("statistic", STRING), ("value", NUMBER)], [["rows", n], ["flagged", flagged], ["threshold", thr]]),
            "top": result([("row", NUMBER), ("score", NUMBER), ("main_column", STRING)], [[int(r) + 1, float(-s), why] for s, r, why in top])}
