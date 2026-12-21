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
"""stats.correlation — correlation matrix with p-values and n.

Kind `combine`. Pearson, Spearman or Kendall (tau-b, as SPSS), with
two-sided p-values from SciPy. Missing values pairwise or listwise.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, numbers, result, table

METHODS = ("pearson", "spearman", "kendall")


def combine(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.correlation")
    names = columns(T, params.get("columns"), "columns", numeric=True, min_n=2)
    method = params.get("method", "pearson")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    X = {n: numbers(T, n) for n in names}
    if params.get("missing", "pairwise") == "listwise":
        ok = np.all([~np.isnan(X[n]) for n in names], axis=0)
        X = {n: a[ok] for n, a in X.items()}
    fn = {"pearson": stats.pearsonr, "spearman": stats.spearmanr, "kendall": stats.kendalltau}[method]
    pairs, R = [], {(n, n): 1.0 for n in names}
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            ok = ~np.isnan(X[a]) & ~np.isnan(X[b])
            n = int(ok.sum())
            if n < 3 or np.std(X[a][ok]) == 0 or np.std(X[b][ok]) == 0:
                r, p = float("nan"), float("nan")
            else:
                res = fn(X[a][ok], X[b][ok])
                r, p = float(res[0]), float(res[1])
            R[(a, b)] = R[(b, a)] = r
            pairs.append([a, b, r, p, n])
    pr = result([("column_a", STRING), ("column_b", STRING), ("r", NUMBER), ("p", NUMBER), ("n", NUMBER)], pairs)
    mx = result([("column", STRING)] + [(n, NUMBER) for n in names], [[a] + [R[(a, b)] for b in names] for a in names])
    return {"pairs": pr, "matrix": mx}
