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
"""stats.composite_index — combine indicators into one index (a well-being
monitor, a liveability score), following the OECD/JRC handbook (2008).

Kind combine. Steps: turn indicators where lower is better around; normalise
(min_max to 0…100, z_score, rank, or distance to the best); weight (equal,
given weights, or PCA: each indicator's weight proportional to its squared
loadings on the components with eigenvalue > 1, scaled by their variance
share, Nicoletti et al. 2000); aggregate (arithmetic mean, or geometric mean
of the min–max values shifted to 1…101, which lets a good score make up less
for a bad one). The step also reports each unit's rank, each indicator's
contribution, and how ranks move under the other weightings and when one
indicator is left out: the uncertainty of the ranking.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, is_missing, label, numbers, result, table

NORMS = ("min_max", "z_score", "rank", "distance_to_best")


def normalise(X, how):
    if how == "min_max":
        lo, hi = np.nanmin(X, axis=0), np.nanmax(X, axis=0)
        return np.where(hi > lo, (X - lo) / np.where(hi > lo, hi - lo, 1) * 100, 50.0)
    if how == "z_score":
        sd = np.nanstd(X, axis=0, ddof=1)
        return (X - np.nanmean(X, axis=0)) / np.where(sd > 0, sd, 1)
    if how == "rank":
        from scipy.stats import rankdata

        return np.column_stack([rankdata(X[:, j], nan_policy="keep") for j in range(X.shape[1])])
    best = np.nanmax(X, axis=0)
    return np.where(best != 0, X / np.where(best != 0, best, 1) * 100, 0.0)


def pca_weights(Z):
    Zs = (Z - Z.mean(axis=0)) / np.where(Z.std(axis=0, ddof=1) > 0, Z.std(axis=0, ddof=1), 1)
    C = np.corrcoef(Zs, rowvar=False) if Z.shape[1] > 1 else np.ones((1, 1))
    val, vec = np.linalg.eigh(C)
    order = np.argsort(val)[::-1]
    val, vec = val[order], vec[:, order]
    keep = val > 1
    if not keep.any():
        keep[0] = True
    load2 = (vec[:, keep] ** 2) * val[keep]  # squared loadings
    share = val[keep] / val[keep].sum()
    w = (load2 / load2.sum(axis=0) * share).max(axis=1)  # each indicator weighted by its strongest component
    return w / w.sum()


def aggregate(N, w, how, mm):
    if how == "geometric":
        return np.exp(np.sum(w * np.log(mm + 1), axis=1)) - 1
    return N @ w


def combine(params, ctx, inputs=None):
    T = table(inputs, "stats.composite_index")
    names = columns(T, params.get("indicators"), "indicators", numeric=True, min_n=2)
    neg = set(params.get("lower_is_better") or [])
    for n in neg:
        if n not in names:
            raise ValueError(f"lower is better: '{n}' is not one of the indicators")
    how = params.get("normalisation", "min_max")
    if how not in NORMS:
        raise ValueError(f"normalisation must be one of {', '.join(NORMS)}")
    agg = params.get("aggregation", "arithmetic")
    if agg not in ("arithmetic", "geometric"):
        raise ValueError("aggregation must be arithmetic or geometric")
    lc = params.get("label")
    labels = [label(v) for v in T[lc].tolist()] if lc else [str(i + 1) for i in range(T.num_rows)]
    if lc:
        column(T, lc, "label")
    X = np.column_stack([numbers(T, n) for n in names])
    keep = ~np.isnan(X).any(axis=1)
    if keep.sum() < 3:
        raise ValueError("at least three rows with every indicator are needed")
    X = X[keep]
    labels = [l for l, k in zip(labels, keep) if k]
    sign = np.array([-1.0 if n in neg else 1.0 for n in names])
    Xs = X * sign  # higher is better for every column now
    N = normalise(Xs, how)
    MM = normalise(Xs, "min_max")
    wmode = params.get("weights", "equal")
    given = params.get("weight_values") or []
    W = {"equal": np.full(len(names), 1 / len(names)), "pca": pca_weights(Xs)}
    if given:
        if len(given) != len(names) or any(float(g) < 0 for g in given) or sum(float(g) for g in given) <= 0:
            raise ValueError("weight values: one weight of 0 or more per indicator, in the same order")
        W["given"] = np.array([float(g) for g in given]) / sum(float(g) for g in given)
    if wmode not in W:
        raise ValueError("weights must be equal, pca, or given (with weight values)")
    w = W[wmode]
    if agg == "geometric":
        N = MM  # geometric aggregation needs positive values: the min-max scale
    score = aggregate(N, w, agg, MM)
    rank = (-score).argsort().argsort() + 1
    out_rows = [[labels[i], float(score[i]), int(rank[i]), *[float(N[i, j] * w[j]) for j in range(len(names))]] for i in range(len(score))]
    out_rows.sort(key=lambda r: r[2])
    # Uncertainty of the ranking: the other weightings and leaving one indicator out.
    alt = {}
    for k, wk in W.items():
        if k != wmode:
            alt[f"weights {k}"] = aggregate(N, wk, agg, MM)
    for j, nm in enumerate(names):
        wj = w.copy()
        wj[j] = 0
        if wj.sum() > 0:
            alt[f"without {nm}"] = aggregate(N, wj / wj.sum(), agg, MM)
    sens = []
    for k, s in alt.items():
        r = (-s).argsort().argsort() + 1
        sens.append([k, float(np.mean(np.abs(r - rank))), int(np.max(np.abs(r - rank))), labels[int(np.argmin(r))]])
    wt = [[nm, float(w[j]), "lower is better" if nm in neg else "higher is better", float(np.corrcoef(Xs[:, j], score)[0, 1])] for j, nm in enumerate(names)]
    ctx.note(units=len(score), indicators=len(names), weights=wmode)
    return {"index": result([("unit", STRING), ("index", NUMBER), ("rank", NUMBER)] + [(f"part_{n}", NUMBER) for n in names], out_rows),
            "weights": result([("indicator", STRING), ("weight", NUMBER), ("direction", STRING), ("correlation_with_index", NUMBER)], wt),
            "sensitivity": result([("variant", STRING), ("mean_rank_shift", NUMBER), ("largest_rank_shift", NUMBER), ("first_place", STRING)], sens)}
