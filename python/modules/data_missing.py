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

ACTIONS = ("drop", "constant", "mean", "median", "previous", "next")


def _missing(a, typ):
    return np.isnan(a) if typ == NUMBER else np.array([v is None for v in a], dtype=bool)


def _groups(T, by):
    """Row indices per group, in first-seen order."""
    if not by:
        return [np.arange(T.num_rows)]
    keys = list(zip(*[T[c].tolist() for c in by]))
    norm = [tuple(None if (isinstance(v, float) and v != v) else v for v in k) for k in keys]
    out = {}
    for i, k in enumerate(norm):
        out.setdefault(k, []).append(i)
    return [np.array(ix, dtype=np.int64) for ix in out.values()]


def _carry(a, miss, idx, forward):
    order = idx if forward else idx[::-1]
    last, out = None, a.copy()
    for i in order:
        if miss[i]:
            if last is not None:
                out[i] = last
        else:
            last = a[i]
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
            for ix in groups:
                a = _carry(a, miss, ix, action == "previous")
        out[c] = a
    return {"data": Batch(T.schema, out)}
