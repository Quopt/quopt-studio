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
"""viz.distribution — histogram, box plot, density and normal Q-Q plot.

Kind `combine`. Computes the four tables for every group (NumPy and the
standard library only, so nothing extra is loaded); the page draws the one
chosen in *type*. Bins: Freedman-Diaconis width 2·IQR·n^(-1/3), or Sturges'
1 + log2(n) bins when the IQR is 0. Quartiles: NumPy's default (linear).
Whiskers: the most extreme values within 1.5·IQR of the box (Tukey).
Density: a Gaussian kernel with Scott's bandwidth sd·n^(-1/5), as SciPy's
gaussian_kde. Q-Q: Blom's plotting positions (i - 3/8) / (n + 1/4).
"""
import math
from statistics import NormalDist

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, label, numbers, result, table

GRID = 120
QQ_MAX = 400


def edges_for(v, bins=None):
    lo, hi = float(v.min()), float(v.max())
    if hi == lo:
        return np.array([lo - 0.5, lo + 0.5])
    if not bins:
        q1, q3 = np.percentile(v, [25, 75])
        if q3 > q1:
            w = 2 * (q3 - q1) * len(v) ** (-1 / 3)
            bins = int(min(200, max(1, math.ceil((hi - lo) / w))))
        else:
            bins = int(math.ceil(1 + math.log2(len(v))))
    return np.linspace(lo, hi, int(bins) + 1)


def combine(params, ctx, inputs=None):
    T = table(inputs, "viz.distribution")
    c = column(T, params.get("column"), "column", numeric=True)
    kind = params.get("type", "histogram")
    if kind not in ("histogram", "box", "density", "qq"):
        raise ValueError("type must be histogram, box, density or qq")
    gb = params.get("group_by") or ""
    if gb:
        column(T, gb, "group by")
    x = numbers(T, c)
    hist, box, dens, qq = [], [], [], []
    groups = group_index(T, [gb] if gb else [])
    shared = None
    if gb and params.get("bins") is None and np.isfinite(x).any():
        shared = edges_for(x[np.isfinite(x)])  # the same bars in every group, so they compare
    for key, idx in groups.items():
        g = label(key[0]) if key else ""
        v = x[idx]
        v = np.sort(v[np.isfinite(v)])
        n = len(v)
        if not n:
            continue
        e = shared if shared is not None else edges_for(v, params.get("bins"))
        counts, _ = np.histogram(v, bins=e)
        for k in range(len(counts)):
            w = e[k + 1] - e[k]
            hist.append([g, float(e[k]), float(e[k + 1]), float(counts[k]), 100 * counts[k] / n, counts[k] / (n * w)])
        q1, med, q3 = np.percentile(v, [25, 50, 75])
        iqr = q3 - q1
        inside = v[(v >= q1 - 1.5 * iqr) & (v <= q3 + 1.5 * iqr)]
        sd = float(v.std(ddof=1)) if n > 1 else 0.0
        box.append([g, float(n), float(v.mean()), sd, float(v[0]), float(q1), float(med), float(q3), float(v[-1]),
                    float(inside.min()), float(inside.max()), float(n - len(inside))])
        h = sd * n ** (-1 / 5) if sd > 0 else 1.0
        grid = np.linspace(v[0] - 3 * h, v[-1] + 3 * h, GRID)
        d = np.exp(-0.5 * ((grid[:, None] - v[None, :]) / h) ** 2).sum(axis=1) / (n * h * math.sqrt(2 * math.pi))
        dens += [[g, float(a), float(b)] for a, b in zip(grid, d)]
        if n >= 3:
            nd = NormalDist()
            pick = np.unique(np.round(np.linspace(0, n - 1, min(n, QQ_MAX))).astype(int))
            for i in pick:
                z = nd.inv_cdf((i + 1 - 0.375) / (n + 0.25))
                qq.append([g, float(v.mean() + sd * z), float(v[i])])
    if hasattr(ctx, "note"):
        ctx.note(type=kind, groups=len(box), column=c)
    G = ("group", STRING)
    return {"histogram": result([G, ("lower", NUMBER), ("upper", NUMBER), ("count", NUMBER), ("percent", NUMBER), ("density", NUMBER)], hist),
            "box": result([G, ("n", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("min", NUMBER), ("q1", NUMBER), ("median", NUMBER), ("q3", NUMBER),
                           ("max", NUMBER), ("lower_whisker", NUMBER), ("upper_whisker", NUMBER), ("outliers", NUMBER)], box),
            "density": result([G, ("x", NUMBER), ("density", NUMBER)], dens),
            "qq": result([G, ("expected", NUMBER), ("observed", NUMBER)], qq)}
