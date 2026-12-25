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
"""data.window — running totals, moving averages, lags, changes, per group.

Kind `combine`. Within each group the rows are put in the order of
`order_by` (missing order values last), the function is computed, and the
result goes back to the original row order. Moving averages need a full
window (fewer rows give an empty value), as most statistics offices do.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, is_missing, numbers, table, with_columns

FUNCS = ("running_total", "moving_average", "lag", "lead", "change", "percent_change", "share_of_group", "row_number")


def _order(T, name, idx):
    vals = T[name][idx]
    if T.schema[name].type == NUMBER:
        key = np.where(np.isnan(vals.astype(float)), np.inf, vals.astype(float))
        return idx[np.argsort(key, kind="stable")]
    return idx[sorted(range(len(idx)), key=lambda i: (is_missing(vals[i]), str(vals[i])))]


def combine(params, ctx, inputs=None):
    T = table(inputs, "data.window")
    fn = params.get("function", "moving_average")
    if fn not in FUNCS:
        raise ValueError(f"function must be one of {', '.join(FUNCS)}")
    ob = column(T, params.get("order_by"), "order by")
    c = params.get("column") or ""
    if fn != "row_number":
        column(T, c, "column", numeric=True)
    x = numbers(T, c) if c else np.zeros(T.num_rows)
    size = int(params.get("size") or (3 if fn == "moving_average" else 1))
    out = np.full(T.num_rows, np.nan)
    for idx in group_index(T, params.get("group_by")).values():
        o = _order(T, ob, idx)
        v = x[o]
        r = np.full(len(o), np.nan)
        if fn == "running_total":
            r = np.cumsum(np.where(np.isnan(v), 0, v))
        elif fn == "row_number":
            r = np.arange(1, len(o) + 1, dtype=float)
        elif fn == "moving_average":
            if 0 < size <= len(o):
                first = size // 2 if params.get("centered") else size - 1  # the first row with a whole window
                w = np.lib.stride_tricks.sliding_window_view(v, size)
                block = max(1, 1_000_000 // size)  # copied per block: every window is added up as np.mean does it
                for b in range(0, len(w), block):
                    m = np.ascontiguousarray(w[b:b + block]).mean(axis=1)
                    r[first + b:first + b + len(m)] = m
        elif fn in ("lag", "change", "percent_change"):
            prev = np.r_[np.full(size, np.nan), v[:-size]] if size < len(v) else np.full(len(v), np.nan)
            r = prev if fn == "lag" else v - prev if fn == "change" else np.where(prev != 0, 100 * (v - prev) / np.abs(prev), np.nan)
        elif fn == "lead":
            r = np.r_[v[size:], np.full(size, np.nan)] if size < len(v) else np.full(len(v), np.nan)
        elif fn == "share_of_group":
            tot = np.nansum(v)
            r = 100 * v / tot if tot else np.full(len(v), np.nan)
        out[o] = r
    into = params.get("into") or (f"{fn}_{c}" if c else fn)
    return {"data": with_columns(T, [(into, NUMBER, out)])}
