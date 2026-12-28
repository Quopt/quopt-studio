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

Kind `blocks`. Classes are closed on the left and open on the right,
[20, 30), except the last equal-width class, which includes the maximum.
Quantile classes use the quantiles of the values (classes may hold fewer
when values tie). Custom breaks add open classes below the first and above
the last break. Without a number of bins, Sturges' rule: 1 + log2(n).
"""
import math

import numpy as np

from block_common import rowwise
from qstudio.keytable import quantiles_of
from qstudio.table import NUMBER, STRING
from stats_common import column, label, numbers, result, table, with_columns


def _fmt(x):
    return label(float(round(x, 10)))


async def run(params, ctx, inputs):
    data = table(inputs, "data.bin")
    c = column(data, params.get("column"), "column", numeric=True)
    method = params.get("method", "equal_width")
    values = ctx.store.key_table([NUMBER], ["sum"]) if method == "quantile" else None
    n_ok, lo, hi = 0, np.inf, -np.inf
    async for b in data:
        x = numbers(b, c)
        x = x[~np.isnan(x)]
        if len(x):
            n_ok, lo, hi = n_ok + len(x), min(lo, float(x.min())), max(hi, float(x.max()))
            if values is not None:
                values.add([x], [np.ones(len(x))], reduce=False)
    if not n_ok:
        raise ValueError(f"column: '{c}' has no numbers")
    k = int(params.get("bins") or math.ceil(1 + math.log2(max(2, n_ok))))
    if method == "equal_width":
        edges = np.linspace(lo, hi, k + 1) if hi > lo else np.array([lo, lo + 1])
        open_lo = open_hi = False
    elif method == "quantile":
        edges = np.unique(quantiles_of(values, np.linspace(0, 1, k + 1)))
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
    names = np.array(labels, dtype=object)
    into = params.get("into") or f"{c}_class"

    def place(b):
        x = numbers(b, c)
        which = np.searchsorted(edges, x, side="right") - 1
        which = np.where(x == edges[-1], n - 1, which)
        return which, ~np.isnan(x) & (which >= 0) & (which < n)

    def classify(b):
        which, inside = place(b)
        cls = np.full(b.num_rows, None, dtype=object)
        cls[inside] = names[which[inside]]
        return with_columns(b, [(into, STRING, cls)])

    size = np.zeros(n, dtype=np.int64)
    async for b in data:
        which, inside = place(b)
        size += np.bincount(which[inside], minlength=n)
    per = {l: int(size[[i for i in range(n) if labels[i] == l]].sum()) for l in labels}
    counts = [[labels[i], float(edges[i]) if np.isfinite(edges[i]) else None, float(edges[i + 1]) if np.isfinite(edges[i + 1]) else None, per[labels[i]]] for i in range(n)]
    return {"data": rowwise(data, classify), "bins": result([("class", STRING), ("lower", NUMBER), ("upper", NUMBER), ("rows", NUMBER)], counts)}
