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
"""data.missing — drop rows with gaps, or fill the gaps.

Kind `blocks`: the rows are read in blocks (qstudio/rows.py).

`columns` are the columns looked at (empty: all). `action`:
- drop: rows with a missing value in any of them are removed (listwise);
- constant: gaps get `value`;
- mean, median: gaps get the mean or median of the values that are there
  (number columns only), per group of `by` when it is given;
- previous, next: gaps get the last value before them or the first after
  them, in row order, within the group; a gap with none stays missing.
"""
import numpy as np

from block_common import rowwise
from qstudio.keytable import Numbering, medians
from qstudio.sorter import aligned
from qstudio.table import NUMBER, Batch

ACTIONS = ("drop", "constant", "mean", "median", "previous", "next")


def _missing(a, typ):
    return np.isnan(a) if typ == NUMBER else np.equal(a, None)


async def run(params, ctx, inputs):
    if "data" not in inputs:
        raise ValueError("data.missing needs an input table")
    data = inputs["data"]
    action = params.get("action", "drop")
    if action not in ACTIONS:
        raise ValueError(f"action must be one of {', '.join(ACTIONS)}")
    cols = params.get("columns") or []
    for c in cols:
        if c not in data.schema:
            raise ValueError(f"column '{c}' does not exist. Columns: {data.schema.names}")
    by = params.get("by") or []
    for c in by:
        if c not in data.schema:
            raise ValueError(f"by: column '{c}' does not exist. Columns: {data.schema.names}")
    if not cols:
        cols = [c for c in data.schema.names if c not in by]
        if action in ("mean", "median"):
            cols = [c for c in cols if data.schema[c].type == NUMBER]
    if action in ("mean", "median"):
        text = [c for c in cols if data.schema[c].type != NUMBER]
        if text:
            raise ValueError(f"a {action} needs numbers; '{text[0]}' holds text. Use constant, previous or next for text columns")
    types = {c: data.schema[c].type for c in cols}

    def drop(b):
        keep = np.ones(b.num_rows, dtype=bool)
        for c in cols:
            keep &= ~_missing(b[c], types[c])
        return b.filter(keep)

    def fill(b, values):
        """b with the gaps of every column filled: values(c, a, miss) gives what goes in the gaps, or None."""
        out = dict(b.columns)
        for c in cols:
            miss = _missing(b[c], types[c])
            if miss.any():
                a = b[c].copy()
                a[miss] = values(c, a, miss)
                out[c] = a
        return Batch(b.schema, out)

    if action == "drop":
        return {"data": rowwise(data, drop)}
    if action == "constant":
        if params.get("value") is None or params.get("value") == "":
            raise ValueError("action constant: give the value that fills the gaps")
        v = params["value"]

        def constant(c, a, miss):
            if types[c] != NUMBER:
                return str(v)
            try:
                return float(v)
            except (TypeError, ValueError):
                raise ValueError(f"'{c}' is a number column; the value '{v}' is not a number") from None

        return {"data": rowwise(data, lambda b: fill(b, constant))}
    groups = Numbering()

    def codes(b):
        return groups.codes([b[c] for c in by]) if by else np.zeros(b.num_rows, dtype=np.int64)

    if action in ("mean", "median"):
        sums = {c: np.zeros((2, 1)) for c in cols}
        values = {c: ctx.store.key_table([NUMBER, NUMBER], ["sum"]) for c in cols} if action == "median" else None
        async for b in data:
            g = codes(b)
            for c in cols:
                there = ~np.isnan(b[c])
                x, k = b[c][there], g[there]
                if values:
                    values[c].add([k.astype(float), x], [np.ones(len(x))], reduce=False)
                else:
                    size = max(1, len(groups))
                    new = np.stack([np.bincount(k, minlength=size), np.bincount(k, weights=x, minlength=size)]).astype(float)
                    new[:, :sums[c].shape[1]] += sums[c]
                    sums[c] = new
        filling = {}
        for c in cols:
            size = max(1, len(groups))
            filling[c] = np.full(size, np.nan)
            if values:
                for (k,), _, _, m in medians(values[c], 1):
                    filling[c][k.astype(np.int64)] = m
            else:
                n, total = sums[c]
                there = n > 0
                filling[c][:len(n)][there] = total[there] / n[there]

        def middle(b):
            g = codes(b)
            return fill(b, lambda c, a, miss: filling[c][g[miss]])

        return {"data": rowwise(data, middle)}

    def carry():
        """Fills gaps from the last value before them in the group, over all blocks it is called on, in turn."""
        last = {c: np.empty(0, dtype=float if types[c] == NUMBER else object) for c in cols}

        def on(b, forward=True):
            g = codes(b)
            out = dict(b.columns)
            order = np.arange(len(g)) if len(groups) < 2 else np.argsort(g if forward else g[::-1], kind="stable")
            if not forward:
                order = b.num_rows - 1 - order  # the last row of each group first
            here = g[order]
            first = np.r_[True, here[1:] != here[:-1]] if len(here) else np.zeros(0, dtype=bool)
            start = np.maximum.accumulate(np.where(first, np.arange(len(here)), 0))
            for c in cols:
                a = b[c].copy()
                miss = _missing(a, types[c])
                if len(last[c]) < len(groups):
                    last[c] = np.concatenate([last[c], np.full(len(groups) - len(last[c]), np.nan if types[c] == NUMBER else None, dtype=last[c].dtype)])
                at = np.maximum.accumulate(np.where(miss[order], -1, np.arange(len(order))))
                known = at >= start
                gap = miss[order]
                a[order[gap & known]] = b[c][order[at[gap & known]]]
                a[order[gap & ~known]] = last[c][here[gap & ~known]]
                ends = np.flatnonzero(np.r_[here[1:] != here[:-1], True]) if len(here) else []
                last[c][here[ends]] = a[order[ends]]
                out[c] = a
            return Batch(b.schema, out)

        return on

    if not by:
        groups.keys[()] = 0
    if action == "previous":
        return {"data": data.map(data.schema, carry)}
    # next: the same from the last row to the first, over the columns it needs
    kept = await data.keep(list(dict.fromkeys(cols + by)))
    back, on = ctx.store.keep(kept.schema.select(cols)), carry()
    for b in kept.backwards():
        back.add(on(b, forward=False).select(cols))
    back.flip()

    def start():
        take = aligned(back)

        def put(b):
            r = take(b.num_rows)
            return Batch(b.schema, {**b.columns, **r.columns})

        return put

    return {"data": data.map(data.schema, start)}
