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
"""data.bin — put a number column into classes.

Kind `combine`. Classes are closed on the left and open on the right,
[20, 30), except the last equal-width class, which includes the maximum.
Quantile classes use the quantiles of the values (classes may hold fewer
when values tie). Custom breaks add open classes below the first and above
the last break. Without a number of bins, Sturges' rule: 1 + log2(n).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, label, numbers, result, table, with_columns


def _fmt(x):
    return label(float(round(x, 10)))


def combine(params, ctx, inputs=None):
    T = table(inputs, "data.bin")
    c = column(T, params.get("column"), "column", numeric=True)
    x = numbers(T, c)
    ok = ~np.isnan(x)
    if not ok.any():
        raise ValueError(f"column: '{c}' has no numbers")
    method = params.get("method", "equal_width")
    k = int(params.get("bins") or math.ceil(1 + math.log2(max(2, ok.sum()))))
    lo, hi = float(x[ok].min()), float(x[ok].max())
    if method == "equal_width":
        edges = np.linspace(lo, hi, k + 1) if hi > lo else np.array([lo, lo + 1])
        open_lo = open_hi = False
    elif method == "quantile":
        edges = np.unique(np.quantile(x[ok], np.linspace(0, 1, k + 1)))
        if len(edges) < 2:
            edges = np.array([lo, lo + 1])
        open_lo = open_hi = False
    elif method == "custom":
        try:
            br = sorted(float(s) for s in str(params.get("breaks") or "").replace(";", ",").split(",") if s.strip())
        except ValueError:
            raise ValueError("breaks: write numbers separated by commas, like 0, 18, 65") from None
        if not br:
            raise ValueError("breaks: give at least one break point, like 18, 65")
        edges = np.array([-np.inf] + br + [np.inf])
        open_lo = open_hi = True
    else:
        raise ValueError("method must be equal_width, quantile or custom")
    n = len(edges) - 1
    labels = []
    for i in range(n):
        a, b = edges[i], edges[i + 1]
        if np.isinf(a):
            labels.append(f"< {_fmt(b)}")
        elif np.isinf(b):
            labels.append(f">= {_fmt(a)}")
        else:
            labels.append(f"[{_fmt(a)}, {_fmt(b)}{']' if i == n - 1 and not open_hi else ')'}")
    given = [s.strip() for s in str(params.get("labels") or "").split(",") if s.strip()]
    if given:
        if len(given) != n:
            raise ValueError(f"labels: give {n} names, one per class (you gave {len(given)})")
        labels = given
    which = np.searchsorted(edges, x, side="right") - 1
    which = np.where(x == edges[-1], n - 1, which)
    inside = ok & (which >= 0) & (which < n)
    cls = np.full(len(x), None, dtype=object)
    cls[inside] = np.array(labels, dtype=object)[which[inside]]
    into = params.get("into") or f"{c}_class"
    counts = [[labels[i], float(edges[i]) if np.isfinite(edges[i]) else None, float(edges[i + 1]) if np.isfinite(edges[i + 1]) else None, int((cls == labels[i]).sum())] for i in range(n)]
    return {"data": with_columns(T, [(into, STRING, cls)]), "bins": result([("class", STRING), ("lower", NUMBER), ("upper", NUMBER), ("rows", NUMBER)], counts)}
