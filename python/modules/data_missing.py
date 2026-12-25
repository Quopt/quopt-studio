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

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows), because a mean, a median or the next value needs the whole column.

`columns` are the columns looked at (empty: all). `action`:
- drop: rows with a missing value in any of them are removed (listwise);
- constant: gaps get `value`;
- mean, median: gaps get the mean or median of the values that are there
  (number columns only), per group of `by` when it is given;
- previous, next: gaps get the last value before them or the first after
  them, in row order, within the group; a gap with none stays missing.
"""
import numpy as np

from qstudio.table import NUMBER, Batch
from stats_common import row_groups

ACTIONS = ("drop", "constant", "mean", "median", "previous", "next")


def _missing(a, typ):
    return np.isnan(a) if typ == NUMBER else np.equal(a, None)


def _groups(T, by):
    """Row indices per group, in first-seen order."""
    if not by:
        return [np.arange(T.num_rows)]
    return [rows for _, rows in row_groups([T[c] for c in by])]


def _carry(a, miss, groups, forward):
    """a with each gap filled from the last value before it (forward) or the first after it, within its group."""
    order = np.concatenate([ix if forward else ix[::-1] for ix in groups])
    size = [len(ix) for ix in groups]
    start = np.repeat(np.cumsum(size) - size, size)  # where the group of each place begins
    last = np.maximum.accumulate(np.where(miss[order], -1, np.arange(len(order))))  # the last place with a value
    fill = miss[order] & (last >= start)
    out = a.copy()
    out[order[fill]] = a[order[last[fill]]]
    return out


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("data.missing needs an input table")
    T = inputs["data"]
    action = params.get("action", "drop")
    if action not in ACTIONS:
        raise ValueError(f"action must be one of {', '.join(ACTIONS)}")
    cols = params.get("columns") or []
    for c in cols:
        if c not in T.schema:
            raise ValueError(f"column '{c}' does not exist. Columns: {T.schema.names}")
    by = params.get("by") or []
    for c in by:
        if c not in T.schema:
            raise ValueError(f"by: column '{c}' does not exist. Columns: {T.schema.names}")
    if not cols:
        cols = [c for c in T.schema.names if c not in by]
        if action in ("mean", "median"):
            cols = [c for c in cols if T.schema[c].type == NUMBER]
    if action in ("mean", "median"):
        text = [c for c in cols if T.schema[c].type != NUMBER]
        if text:
            raise ValueError(f"a {action} needs numbers; '{text[0]}' holds text. Use constant, previous or next for text columns")
    if action == "drop":
        keep = np.ones(T.num_rows, dtype=bool)
        for c in cols:
            keep &= ~_missing(T[c], T.schema[c].type)
        return {"data": T.filter(keep)}
    if action == "constant":
        if params.get("value") is None or params.get("value") == "":
            raise ValueError("action constant: give the value that fills the gaps")
        v = params["value"]
    out = {n: T[n] for n in T.schema.names}
    groups = _groups(T, by) if action != "constant" else None
    for c in cols:
        typ = T.schema[c].type
        a = T[c].copy()
        miss = _missing(a, typ)
        if not miss.any():
            continue
        if action == "constant":
            if typ == NUMBER:
                try:
                    fill = float(v)
                except (TypeError, ValueError):
                    raise ValueError(f"'{c}' is a number column; the value '{v}' is not a number") from None
            else:
                fill = str(v)
            a[miss] = fill
        elif action in ("mean", "median"):
            for ix in groups:
                vals = a[ix][~miss[ix]]
                if vals.size:
                    a[ix[miss[ix]]] = float(np.mean(vals) if action == "mean" else np.median(vals))
        else:
            a = _carry(a, miss, groups, action == "previous")
        out[c] = a
    return {"data": Batch(T.schema, out)}
