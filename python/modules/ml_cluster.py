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

Kind combine. k may be chosen automatically: the k from 2 to 10 with the
highest mean silhouette (Rousseeuw 1987). Outputs: data with a cluster column,
profiles (per cluster its size and the mean of each feature), choice (per k
tried: within-cluster sum of squares and silhouette).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, numbers, result, table, with_columns


def combine(params, ctx, inputs=None):
    from sklearn.cluster import AgglomerativeClustering, KMeans
    from sklearn.metrics import silhouette_score

    T = table(inputs, "ml.cluster")
    feats = columns(T, params.get("features"), "features", numeric=True)
    X = np.column_stack([numbers(T, f) for f in feats])
    ok = ~np.isnan(X).any(axis=1)
    Xo = X[ok]
    if params.get("standardise", True):
        sd = Xo.std(axis=0, ddof=1)
        Z = (Xo - Xo.mean(axis=0)) / np.where(sd > 0, sd, 1)
    else:
        Z = Xo
    method = params.get("method", "kmeans")
    if method not in ("kmeans", "hierarchical"):
        raise ValueError("method must be kmeans or hierarchical")
    seed = int(params.get("seed", 1))
    k = int(params.get("k", 0) or 0)
    n = len(Z)
    if n < 3:
        raise ValueError("fewer than three complete rows to cluster")

    def fit(kk):
        if method == "kmeans":
            m = KMeans(n_clusters=kk, n_init=10, random_state=seed).fit(Z)
            return m.labels_, float(m.inertia_)
        lab = AgglomerativeClustering(n_clusters=kk, linkage="ward").fit_predict(Z)
        return lab, float(sum(((Z[lab == c] - Z[lab == c].mean(axis=0)) ** 2).sum() for c in range(kk)))

    tried = []
    ks = [k] if k else list(range(2, min(10, n - 1) + 1))
    sample = np.random.default_rng(seed).choice(n, min(n, 5000), replace=False)
    best = None
    for kk in ks:
        lab, wss = fit(kk)
        sil = float(silhouette_score(Z[sample], lab[sample])) if len(set(lab[sample])) > 1 else float("nan")
        tried.append([kk, wss, sil])
        if best is None or (not k and sil > best[2]):
            best = (kk, lab, sil)
    kk, lab, _ = best
    sizes = np.bincount(lab, minlength=kk)
    order = np.argsort(-sizes, kind="stable")  # cluster 1 is the largest
    rename = np.empty(kk, dtype=int)
    rename[order] = np.arange(1, kk + 1)
    cl = np.full(T.num_rows, np.nan)
    cl[ok] = rename[lab]
    prof = []
    for c in range(1, kk + 1):
        m = cl == c
        prof.append([c, int(m.sum()), *[float(np.mean(X[m, j])) for j in range(len(feats))]])
    prof.append(["all", int(ok.sum()), *[float(np.mean(Xo[:, j])) for j in range(len(feats))]])
    ctx.note(k=kk, chosen="given" if k else "highest silhouette")
    return {"data": with_columns(T, [(params.get("into") or "cluster", NUMBER, cl)]),
            "profiles": result([("cluster", STRING), ("n", NUMBER), *[(f, NUMBER) for f in feats]], [[str(r[0]), *r[1:]] for r in prof]),
            "choice": result([("k", NUMBER), ("within_ss", NUMBER), ("silhouette", NUMBER)], tried)}
