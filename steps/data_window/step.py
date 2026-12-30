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

Kind `blocks`. Within each group the rows are put in the order of
`order_by` (missing order values last), the function is computed, and the
result goes back to the original row order. Moving averages need a full
window (fewer rows give an empty value), as most statistics offices do.
"""
import numpy as np

from block_common import ROW, Segments, beside, fields, group_keys, in_order
from qstudio.table import NUMBER, Batch
from stats_common import column, numbers, table

FUNCS = ("running_total", "moving_average", "lag", "lead", "change", "percent_change", "share_of_group", "row_number")


async def run(params, ctx, inputs):
    data = table(inputs, "data.window")
    fn = params.get("function", "moving_average")
    if fn not in FUNCS:
        raise ValueError(f"function must be one of {', '.join(FUNCS)}")
    ob = column(data, params.get("order_by"), "order by")
    c = params.get("column") or ""
    if fn != "row_number":
        column(data, c, "column", numeric=True)
    size = int(params.get("size") or (3 if fn == "moving_average" else 1))
    group = list(params.get("group_by") or [])
    for g in group:
        column(data, g, "group by")
    store = ctx.store
    names = [f"g{i}" for i in range(len(group))]
    rows = store.sorter(fields(*[(g, data.schema[k].type) for g, k in zip(names, group)], ("o", data.schema[ob].type), ("blank", NUMBER), ("x", NUMBER), (ROW, NUMBER)), [*names, "blank", "o"])
    at = 0
    async for b in data:
        blank = np.equal(b[ob], "").astype(float) if data.schema[ob].type != NUMBER else np.zeros(b.num_rows)  # an empty text goes last, before a missing one
        blank[np.equal(b[ob], None).astype(bool)] = 2
        rows.add(Batch(rows.schema, {**dict(zip(names, group_keys(b, group))), "o": b[ob], "blank": blank, "x": numbers(b, c) if c else np.zeros(b.num_rows),
                                     ROW: np.arange(at, at + b.num_rows, dtype=float)}))
        at += b.num_rows
    out = store.sorter(fields((ROW, NUMBER), ("r", NUMBER)), [ROW])

    def put(row, r):
        out.add(Batch(out.schema, {ROW: row, "r": np.asarray(r, dtype=float)}))

    in_group = Segments(store, in_order(store, rows, rows.schema), [names])
    if fn == "share_of_group":
        total, base = {}, 0
        for b, ((_, _, number),) in in_group:
            for k, s in zip(*_sums(number, np.where(np.isnan(b["x"]), 0, b["x"]))):
                total[k] = total.get(k, 0.0) + s
        for b, ((_, _, number),) in in_group:
            u, inv = np.unique(number, return_inverse=True)
            t = np.array([total[k] for k in u.tolist()])[inv]
            with np.errstate(divide="ignore", invalid="ignore"):
                put(b[ROW], np.where(t != 0, 100 * b["x"] / t, np.nan))
        return {"data": beside(data, in_order(store, out, fields((params.get("into") or f"{fn}_{c}", NUMBER)), {params.get("into") or f"{fn}_{c}": "r"}))}
    # The value of a row may come from rows before it (back) or after it: those are kept from block to block.
    ahead = size if fn == "lead" else size - 1 - size // 2 if fn == "moving_average" and params.get("centered") else 0
    reach = size if fn in ("lag", "lead", "change", "percent_change") else size - 1 if fn == "moving_average" else 0
    old_x, old_row, running = np.empty(0), np.empty(0), 0.0
    for b, ((place, n, _),) in in_group:
        x, row = b["x"], b[ROW]
        if fn == "row_number":
            put(row, place + 1.0)
            continue
        if fn == "running_total":
            v = np.where(np.isnan(x), 0.0, x)
            t, first = np.cumsum(v), place == 0
            before = np.where(first, t - v, np.nan)  # what the sum was when the group began
            begun = np.maximum.accumulate(np.where(first, np.arange(len(x)), -1))
            r = np.where(begun >= 0, t - np.where(begun >= 0, before[np.maximum(begun, 0)], 0.0), t + running)
            running = float(r[-1])
            put(row, r)
            continue
        X, R = np.r_[old_x, x], np.r_[old_row, row]  # the last rows before this block, then the block
        k = len(old_x)
        whole = place >= reach  # enough rows of the group before this one
        i = np.flatnonzero(whole) + k
        if fn == "lead":
            put(R[i - size], X[i])
            late = place + size >= n
            put(row[late], np.full(int(late.sum()), np.nan))
        elif fn == "moving_average":
            m = np.empty(len(i))
            if len(i):
                w = np.lib.stride_tricks.sliding_window_view(X, size)
                step = max(1, 1_000_000 // size)  # copied per block: every window is added up as np.mean does it
                for s in range(0, len(i), step):
                    m[s:s + step] = np.ascontiguousarray(w[i[s:s + step] - size + 1]).mean(axis=1)
            put(R[i - ahead], m)
            none = (place < size - 1 - ahead) | (place + ahead >= n)
            put(row[none], np.full(int(none.sum()), np.nan))
        else:
            prev = np.full(len(x), np.nan)
            prev[whole] = X[i - size]
            with np.errstate(divide="ignore", invalid="ignore"):
                put(row, prev if fn == "lag" else x - prev if fn == "change" else np.where(prev != 0, 100 * (x - prev) / np.abs(prev), np.nan))
        old_x, old_row = (X[-reach:], R[-reach:]) if reach else (X[:0], R[:0])
    into = params.get("into") or (f"{fn}_{c}" if c else fn)
    return {"data": beside(data, in_order(store, out, fields((into, NUMBER)), {into: "r"}))}


def _sums(code, v):
    u, inv = np.unique(code, return_inverse=True)
    return u.tolist(), np.bincount(inv, weights=v).tolist()
