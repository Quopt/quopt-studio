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
"""stats.correlation_large: Pearson correlations of any number of rows, read
in one streaming pass (S1: correlations on 10 GB). Per pair of columns it
keeps n, the means, the sums of squared deviations and the co-moment, and
merges batches with the pairwise update of Chan, Golub & LeVeque (1979), so
it is exact and stable however the rows are split. Rows with a missing value
in a pair are left out of that pair (pairwise); listwise uses only rows
complete in every chosen column."""
import math

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema


def init(params, schema):
    cols = list(params.get("columns") or [n for n in schema.names if schema[n].type == NUMBER])
    for c in cols:
        if c not in schema.names:
            raise ValueError(f"columns: '{c}' does not exist. Columns: {', '.join(schema.names)}")
        if schema[c].type != NUMBER:
            raise ValueError(f"columns: '{c}' is not a number column")
    if len(cols) < 2:
        raise ValueError("columns: choose at least two number columns")
    if len(cols) > 50:
        raise ValueError("columns: at most 50 columns (1,225 pairs)")
    missing = params.get("missing") or "pairwise"
    if missing not in ("pairwise", "listwise"):
        raise ValueError("missing must be pairwise or listwise")
    k = len(cols)
    z = lambda: np.zeros((k, k))  # noqa: E731
    return {"cols": cols, "missing": missing, "n": z(), "mx": z(), "my": z(), "sxx": z(), "syy": z(), "sxy": z(),
            "confidence": float(params.get("confidence", 0.95))}


def _block(X, listwise):
    """Per pair (i, j): n, mean of i, mean of j, and the sums for this block."""
    V = ~np.isnan(X)
    if listwise:
        keep = V.all(axis=1)
        X, V = X[keep], V[keep]
    # Centre every column on its mean in this block, so large values (1e9)
    # keep their precision in the sums of squares.
    with np.errstate(invalid="ignore"):
        c = np.nan_to_num(np.nanmean(np.where(V, X, np.nan), axis=0)) if len(X) else np.zeros(X.shape[1])
    Xz = np.where(V, X - c, 0.0)
    Vf = V.astype(float)
    n = Vf.T @ Vf  # rows where both are present
    with np.errstate(invalid="ignore", divide="ignore"):
        sx = Xz.T @ Vf  # sum of i (centred) over rows where j is present
        dx = np.where(n > 0, sx / np.where(n > 0, n, 1), 0.0)
        dy = dx.T
        sxx = (Xz ** 2).T @ Vf - n * dx ** 2
        syy = sxx.T
        sxy = Xz.T @ Xz - n * dx * dy
        mx = c[:, None] + dx
        my = c[None, :] + dy
    return n, mx, my, sxx, syy, sxy


def _merge(a, b):
    """Chan et al.: combine two sets of pairwise moments."""
    n = a[0] + b[0]
    with np.errstate(invalid="ignore", divide="ignore"):
        w = np.where(n > 0, b[0] / np.where(n > 0, n, 1), 0.0)
        dx, dy = b[1] - a[1], b[2] - a[2]
        mx, my = a[1] + dx * w, a[2] + dy * w
        f = a[0] * w
        return n, mx, my, a[3] + b[3] + dx * dx * f, a[4] + b[4] + dy * dy * f, a[5] + b[5] + dx * dy * f


def update(state, batch):
    X = np.column_stack([np.asarray(batch[c], dtype=float) for c in state["cols"]])
    if not len(X):
        return state
    blk = _block(X, state["missing"] == "listwise")
    cur = tuple(state[k] for k in ("n", "mx", "my", "sxx", "syy", "sxy"))
    for k, v in zip(("n", "mx", "my", "sxx", "syy", "sxy"), _merge(cur, blk)):
        state[k] = v
    return state


def merge(a, b):
    out = dict(a)
    for k, v in zip(("n", "mx", "my", "sxx", "syy", "sxy"), _merge(tuple(a[k] for k in ("n", "mx", "my", "sxx", "syy", "sxy")),
                                                                   tuple(b[k] for k in ("n", "mx", "my", "sxx", "syy", "sxy")))):
        out[k] = v
    return out


def finalize(state):
    from statistics import NormalDist

    cols, k = state["cols"], len(state["cols"])
    z = NormalDist().inv_cdf(0.5 + state["confidence"] / 2)
    pairs, R = [], np.full((k, k), np.nan)
    for i in range(k):
        R[i, i] = 1.0
        for j in range(i + 1, k):
            n = state["n"][i, j]
            d = math.sqrt(state["sxx"][i, j] * state["syy"][i, j]) if state["sxx"][i, j] > 0 and state["syy"][i, j] > 0 else 0
            r = max(-1.0, min(1.0, state["sxy"][i, j] / d)) if d > 0 and n > 2 else None
            lo = hi = p = None
            if r is not None:
                R[i, j] = R[j, i] = r
                if abs(r) < 1 and n > 3:
                    fz, se = math.atanh(r), 1 / math.sqrt(n - 3)
                    lo, hi = math.tanh(fz - z * se), math.tanh(fz + z * se)
                    t = r * math.sqrt((n - 2) / (1 - r * r))
                    from scipy.stats import t as tdist

                    p = float(2 * tdist.sf(abs(t), n - 2))
                elif abs(r) == 1:
                    p = 0.0
            pairs.append([cols[i], cols[j], r, p, float(n), lo, hi])
    pr = Batch.from_rows(Schema([Field("column_a", STRING), Field("column_b", STRING), Field("r", NUMBER), Field("p", NUMBER), Field("n", NUMBER),
                                 Field("ci_low", NUMBER), Field("ci_high", NUMBER)]), pairs)
    mx = Batch.from_rows(Schema([Field("column", STRING)] + [Field(c, NUMBER) for c in cols]),
                         [[cols[i]] + [None if np.isnan(R[i, j]) else float(R[i, j]) for j in range(k)] for i in range(k)])
    return {"pairs": pr, "matrix": mx}
