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
"""stats.pca — principal components of number columns, with an optional
varimax rotation (Kaiser 1958).

Kind combine. Components of the correlation matrix (standardised columns, the
default) or the covariance matrix, by singular value decomposition. The number
of components is given, or the fewest that explain the chosen share of the
variance, or (0) Kaiser's rule: eigenvalue above 1 on standardised data.
Outputs: variance (per component its eigenvalue and share), loadings
(correlations of columns with components, rotated if asked) and scores (the
data with a column per component).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, numbers, result, table, with_columns


def varimax(L, iters=500, tol=1e-10):
    """Kaiser's varimax rotation (with Kaiser normalisation)."""
    h = np.sqrt((L ** 2).sum(axis=1, keepdims=True))
    h[h == 0] = 1
    A = L / h
    p, k = A.shape
    R = np.eye(k)
    d = 0
    for _ in range(iters):
        B = A @ R
        u, s, vt = np.linalg.svd(A.T @ (B ** 3 - B @ np.diag((B ** 2).sum(axis=0)) / p))
        R = u @ vt
        d_new = s.sum()
        if d_new < d * (1 + tol):
            break
        d = d_new
    return (A @ R) * h, R


def combine(params, ctx, inputs=None):
    T = table(inputs, "stats.pca")
    cols = columns(T, params.get("columns"), "columns", numeric=True, min_n=2)
    X = np.column_stack([numbers(T, c) for c in cols])
    ok = ~np.isnan(X).any(axis=1)
    Xo = X[ok]
    n, p = Xo.shape
    if n <= p:
        raise ValueError(f"PCA needs more complete rows ({n}) than columns ({p})")
    mu = Xo.mean(axis=0)
    std = bool(params.get("standardise", True))
    sd = Xo.std(axis=0, ddof=1) if std else np.ones(p)
    if std and (sd == 0).any():
        raise ValueError(f"columns: {', '.join(c for c, s in zip(cols, sd) if s == 0)} has no variation")
    Z = (Xo - mu) / sd
    U, S, Vt = np.linalg.svd(Z, full_matrices=False)
    ev = S ** 2 / (n - 1)
    sign = np.sign(Vt[np.arange(len(Vt)), np.abs(Vt).argmax(axis=1)])  # the largest weight of each component is positive
    Vt *= sign[:, None]
    U *= sign[None, :]
    share = ev / ev.sum()
    k = int(params.get("components", 0) or 0)
    target = params.get("variance")
    if not k:
        k = int(np.searchsorted(np.cumsum(share), float(target) - 1e-12) + 1) if target else max(1, int((ev > 1).sum()) if std else 1)
    k = min(k, p)
    load = Vt[:k].T * np.sqrt(ev[:k])  # correlations of the columns with the components (standardised data)
    if not std:
        load = load / Xo.std(axis=0, ddof=1)[:, None]
    scores = Z @ Vt[:k].T  # unit: the column units; divide by sqrt(eigenvalue) for standard scores
    rot = params.get("rotation", "none")
    if rot == "varimax" and k > 1:
        load, R = varimax(load)
        scores = scores @ R
    elif rot not in ("none", "varimax"):
        raise ValueError("rotation must be none or varimax")
    out = np.full((T.num_rows, k), np.nan)
    out[ok] = scores
    names = [f"PC{i + 1}" for i in range(k)]
    var = [[f"PC{i + 1}", float(ev[i]), float(share[i]), float(share[:i + 1].sum()), i < k] for i in range(p)]
    return {"variance": result([("component", STRING), ("eigenvalue", NUMBER), ("share", NUMBER), ("cumulative", NUMBER), ("kept", NUMBER)], [[*r[:4], float(r[4])] for r in var]),
            "loadings": result([("column", STRING), *[(c, NUMBER) for c in names], ("communality", NUMBER)],
                               [[c, *map(float, load[j]), float((load[j] ** 2).sum())] for j, c in enumerate(cols)]),
            "scores": with_columns(T, [(c, NUMBER, out[:, i]) for i, c in enumerate(names)])}
