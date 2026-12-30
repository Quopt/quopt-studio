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
"""ml.cluster — group similar rows: k-means (Lloyd, with k-means++ starts) or
hierarchical clustering (Ward), on standardised number columns by default.

Kind `blocks`. k may be chosen automatically: the k from 2 to 10 with the
highest mean silhouette (Rousseeuw 1987), on squared distances. Outputs: data with a cluster column,
profiles (per cluster its size and the mean of each feature), choice (per k
tried: within-cluster sum of squares and silhouette).
"""
import numpy as np

from block_common import fields, schema_with
from fit_common import CELLS, Moments
from qstudio.sorter import aligned
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import columns, numbers, result, table, with_columns


class KMeans:
    """k-means for several k at once, each from 10 starts (k-means++, Arthur and Vassilvitskii 2007), with the draws and
    the stop of scikit-learn. blocks(): a new round of the rows as matrices, their columns with mean 0."""

    def __init__(self, blocks, n, spread, ks, seed, starts=10, most=300):
        self.blocks, self.n, p = blocks, n, len(spread)
        self.runs = [k for k in ks for _ in range(starts)]
        self.at = np.cumsum([0, *self.runs])  # where the centres of a run stand among those of all runs
        self.C = np.zeros((self.at[-1], p))
        draws = []
        for k in ks:
            r = np.random.RandomState(seed)
            draws += [[r.random_sample(), *[r.uniform(size=2 + int(np.log(k))) for _ in range(k - 1)]] for _ in range(starts)]
        self._start(draws)
        tol, active = float(np.mean(spread)) * 1e-4, set(range(len(self.runs)))
        for _ in range(most):
            if not active:
                break
            n_in, sums = self._sums(sorted(active))
            for r in sorted(active):
                s = slice(self.at[r], self.at[r + 1])
                if (n_in[s] == 0).any():
                    self._fill(r, n_in, sums)
                new = sums[s] / n_in[s][:, None]
                shift = float(((new - self.C[s]) ** 2).sum())
                self.C[s] = new
                if shift <= tol:
                    active.discard(r)
        self.loss = np.zeros(len(self.runs))
        for X in self._pieces():
            D = self._distances(X, self.C)
            for r in range(len(self.runs)):
                self.loss[r] += np.minimum.reduce(D[self.at[r]:self.at[r + 1]], axis=0).sum()
        self.best = {}
        for i, k in enumerate(ks):  # starts that end in the same clusters differ in the last digit only: the first of them
            loss = self.loss[i * starts:(i + 1) * starts]
            self.best[k] = i * starts + int(np.argmax(loss <= loss.min() * (1 + 1e-9)))

    def _pieces(self):
        step = max(256, CELLS // max(1, len(self.C)))
        for X in self.blocks():
            for i in range(0, len(X), step):
                yield X[i:i + step]

    @staticmethod
    def _distances(X, C):
        """Centres x rows, squared."""
        D = C @ X.T
        D *= -2
        D += np.einsum("ij,ij->i", X, X)
        D += (C ** 2).sum(axis=1)[:, None]
        return np.maximum(D, 0, out=D)

    def _rows(self, want):
        """The rows with these numbers: {number: row}."""
        want, out, at = np.unique(want), {}, 0
        for X in self.blocks():
            here = want[(want >= at) & (want < at + len(X))]
            out.update(zip(here.tolist(), X[here - at]))
            at += len(X)
        return out

    def _start(self, draws):
        first = [min(int(d[0] * self.n), self.n - 1) for d in draws]
        rows = self._rows(first)
        for r, i in enumerate(first):
            self.C[self.at[r]] = rows[i]
        pot = np.zeros(len(self.runs))

        def nearest(X, c):
            """Per row and run the distance to the nearest of the first c centres."""
            use = [np.arange(self.at[r], self.at[r] + min(c, k)) for r, k in enumerate(self.runs)]
            D = self._distances(X, self.C[np.concatenate(use)])
            ends = np.cumsum([0, *map(len, use)])
            return np.array([np.minimum.reduce(D[a:b], axis=0) for a, b in zip(ends[:-1], ends[1:])])

        for X in self._pieces():
            pot += nearest(X, 1).sum(axis=1)
        for c in range(1, max(self.runs)):
            live = [r for r, k in enumerate(self.runs) if k > c]
            aim = {r: draws[r][c] * pot[r] for r in live}
            found, run, at = {r: np.full(len(aim[r]), self.n - 1) for r in live}, np.zeros(len(self.runs)), 0
            for X in self._pieces():  # the rows the draws point at
                S = run[:, None] + np.cumsum(nearest(X, c), axis=1)
                for r in live:
                    here = (aim[r] > run[r]) & (aim[r] <= S[r, -1]) if at else aim[r] <= S[r, -1]
                    found[r][here] = at + np.searchsorted(S[r], aim[r][here])
                run, at = S[:, -1], at + len(X)
            rows = self._rows(np.concatenate([found[r] for r in live]))
            tried = np.array([rows[i] for r in live for i in found[r].tolist()])
            who = np.repeat(live, [len(found[r]) for r in live])
            total = np.zeros(len(who))
            for X in self._pieces():
                total += np.minimum(self._distances(X, tried), nearest(X, c)[who]).sum(axis=1)
            for r in live:
                mine = np.flatnonzero(who == r)
                j = mine[np.argmin(total[mine])]
                self.C[self.at[r] + c], pot[r] = tried[j], total[j]

    def _sums(self, active):
        from sklearn.cluster._k_means_lloyd import lloyd_iter_chunked_dense

        n_in, sums, p = np.zeros(len(self.C)), np.zeros_like(self.C), self.C.shape[1]
        for X in self.blocks():
            X, one, lab = np.ascontiguousarray(X), np.ones(len(X)), np.empty(len(X), dtype=np.int32)
            for r in active:
                s, k = slice(self.at[r], self.at[r + 1]), self.runs[r]
                mean, count, many = np.zeros((k, p)), np.zeros(k), len(X) > 1000
                lloyd_iter_chunked_dense(X, one, self.C[s], mean, count, lab, np.zeros(k), 1, many)
                if many and len(np.unique(lab[:1000])) == k:
                    sums[s] += mean * count[:, None]
                else:  # a cluster without rows in this block: that is only a matter of the whole
                    count = np.bincount(lab, minlength=k)
                    sums[s] += np.column_stack([np.bincount(lab, weights=x, minlength=k) for x in X.T])
                n_in[s] += count
        return n_in, sums

    def _fill(self, r, n_in, sums):
        """Clusters without rows get the rows that are farthest from their centre."""
        s = slice(self.at[r], self.at[r + 1])
        empty, far = np.flatnonzero(n_in[s] == 0) + s.start, []
        for X in self._pieces():
            D = self._distances(X, self.C[s])
            lab, d = D.argmin(axis=0), D.min(axis=0)
            far += [(-d[i], X[i], lab[i] + s.start) for i in np.argsort(-d, kind="stable")[:len(empty)]]
            far = sorted(far, key=lambda f: f[0])[:len(empty)]
        for c, (_, x, old) in zip(empty, far):
            n_in[c], sums[c] = 1, x
            n_in[old], sums[old] = n_in[old] - 1, sums[old] - x

    def labels(self, X, k):
        r = self.best[k]
        return self._distances(X, self.C[self.at[r]:self.at[r + 1]]).argmin(axis=0)


def silhouettes(blocks, labels, ks, p):
    """The mean silhouette per k, on squared distances: those follow from the sums per cluster, so all rows count."""
    n = {k: np.zeros(k) for k in ks}
    S, Q = {k: np.zeros((k, p)) for k in ks}, {k: np.zeros(k) for k in ks}
    for X, lab in zip(blocks(), labels()):
        q = (X ** 2).sum(axis=1)
        for k in ks:
            here = np.zeros((len(X), k))
            here[np.arange(len(X)), lab[k]] = 1
            n[k] += here.sum(axis=0)
            S[k] += here.T @ X
            Q[k] += here.T @ q
    out = dict.fromkeys(ks, 0.0)
    for X, lab in zip(blocks(), labels()):
        q, row = (X ** 2).sum(axis=1)[:, None], np.arange(len(X))
        for k in ks:
            with np.errstate(divide="ignore", invalid="ignore"):
                D = np.maximum(n[k] * q - 2 * X @ S[k].T + Q[k], 0)  # the sum of the distances to the rows of each cluster
                own = n[k][lab[k]]
                a = D[row, lab[k]] / (own - 1)
                D = np.where(n[k] > 0, D / n[k], np.inf)
                D[row, lab[k]] = np.inf
                b = D.min(axis=1)
                s = np.where(own > 1, (b - a) / np.maximum(a, b), 0.0)
            out[k] += float(np.nan_to_num(s).sum())
    return {k: out[k] / n[k].sum() if (n[k] > 0).sum() > 1 else float("nan") for k in ks}


async def run(params, ctx, inputs=None):
    T = table(inputs, "ml.cluster")
    feats = columns(T, params.get("features"), "features", numeric=True)
    p, names = len(feats), [f"x{j}" for j in range(len(feats))]
    kept, about = ctx.store.keep(Schema([Field(c, NUMBER) for c in names])), Moments(p)
    async for b in T:
        X = np.column_stack([numbers(b, f) for f in feats])
        X = X[~np.isnan(X).any(axis=1)]
        about.add(X)
        kept.add(Batch(kept.schema, dict(zip(names, X.T))))
    method = params.get("method", "kmeans")
    if method not in ("kmeans", "hierarchical"):
        raise ValueError("method must be kmeans or hierarchical")
    seed, k, n = int(params.get("seed", 1)), int(params.get("k", 0) or 0), about.n
    if n < 3:
        raise ValueError("fewer than three complete rows to cluster")
    size = np.ones(p)
    if params.get("standardise", True):
        sd = np.sqrt(about.var())
        size = np.where(sd > 0, sd, 1)

    ready = ctx.store.keep(kept.schema)
    for b in kept:
        ready.add(Batch(kept.schema, {c: (b[c] - m) / s for c, m, s in zip(names, about.mean, size)}))
    kept.drop()

    def blocks():
        for b in ready:
            yield np.column_stack([b[c] for c in names])

    ks = [k] if k else list(range(2, min(10, n - 1) + 1))
    if method == "kmeans":
        if k > n:
            raise ValueError(f"n_samples={n} should be >= n_clusters={k}.")
        m = KMeans(blocks, n, np.diag(about.S) / n / size ** 2, ks, seed)
        wss = {kk: float(m.loss[r]) for kk, r in m.best.items()}

        def labels():
            for X in blocks():
                yield {kk: m.labels(X, kk) for kk in ks}
    else:
        from sklearn.cluster import AgglomerativeClustering

        Z, all_ = np.concatenate(list(blocks())), {}  # every pair of rows can be the next to join, so all rows are needed at once
        for kk in ks:
            all_[kk] = AgglomerativeClustering(n_clusters=kk, linkage="ward").fit_predict(Z)
        wss = {kk: float(sum(((Z[lab == c] - Z[lab == c].mean(axis=0)) ** 2).sum() for c in range(kk))) for kk, lab in all_.items()}

        def labels():
            at = 0
            for X in blocks():
                yield {kk: lab[at:at + len(X)] for kk, lab in all_.items()}
                at += len(X)
    sil = silhouettes(blocks, labels, ks, p)
    tried = [[kk, wss[kk], sil[kk]] for kk in ks]
    kk = max(ks, key=lambda c: (sil[c] if sil[c] == sil[c] else -np.inf, -c))
    sizes, sums = np.zeros(kk), np.zeros((kk, p))
    found = ctx.store.keep(fields(("c", NUMBER)))
    for b, lab in zip(ready, labels()):
        lab = lab[kk]
        sizes += np.bincount(lab, minlength=kk)
        for j, c in enumerate(names):
            sums[:, j] += np.bincount(lab, weights=b[c], minlength=kk)
        found.add(Batch(found.schema, {"c": lab.astype(float)}))
    order = np.argsort(-sizes, kind="stable")  # cluster 1 is the largest
    rename = np.empty(kk)
    rename[order] = np.arange(1, kk + 1)
    prof = [[str(i + 1), int(sizes[c]), *(about.mean + size * sums[c] / sizes[c] if sizes[c] else np.full(p, np.nan)).tolist()] for i, c in enumerate(order)]
    prof.append(["all", n, *about.mean.tolist()])
    into = params.get("into") or "cluster"

    def start():
        take = aligned(found)

        def add(b):
            ok = np.logical_and.reduce([~np.isnan(b[f]) for f in feats])
            cl = np.full(b.num_rows, np.nan)
            cl[ok] = rename[take(int(ok.sum()))["c"].astype(np.intp)]
            return with_columns(b, [(into, NUMBER, cl)])

        return add

    ctx.note(k=kk, chosen="given" if k else "highest silhouette")
    return {"data": T.map(schema_with(T.schema, [(into, NUMBER)]), start),
            "profiles": result([("cluster", STRING), ("n", NUMBER), *[(f, NUMBER) for f in feats]], prof),
            "choice": result([("k", NUMBER), ("within_ss", NUMBER), ("silhouette", NUMBER)], tried)}
