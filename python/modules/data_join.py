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
"""data.join — combine two tables on key columns.

Kind `combine` (owner, 2026-12-17): both inputs are read whole, as for a
simulation's inputs (at most 1,000,000 rows each, pipeline.SIM_INPUT_ROWS),
and `combine(params, ctx, inputs)` returns the joined table.

Join types:
- inner: pairs of rows whose keys are equal
- left / right: as inner, plus the rows of that side without a match
  (the other side's columns are missing there): left and right outer join
- full: full outer join, the rows without a match of both sides
- semi: the left rows that have a match (left columns only, each row once)
- anti: the left rows that have no match (left columns only)
- cross: every pair of rows (no keys)

A missing key value (NaN, None) never matches, as in SQL. Key columns with the
same name on both sides appear once; for right and full joins a right row
without a match fills them from its own keys. Another right column whose name
the left table has gets `suffix`. Output order: left rows in their order with
their matches in right order, then (right, full) the unmatched right rows.
"""
import numpy as np

from qstudio.table import NUMBER, Batch, Field, Schema

HOWS = ("inner", "left", "right", "full", "semi", "anti", "cross")
MAX_CROSS_ROWS = 5_000_000


def _keys(params):
    on = list(params.get("on") or [])
    lo, ro = list(params.get("left_on") or []), list(params.get("right_on") or [])
    if on and (lo or ro):
        raise ValueError("give either 'on' or 'left_on' with 'right_on', not both")
    if on:
        return on, on
    if len(lo) != len(ro):
        raise ValueError(f"left_on has {len(lo)} column(s), right_on {len(ro)}; they pair up one by one")
    return lo, ro


def _key_tuples(batch, cols):
    arrays = [batch[c] for c in cols]
    out = []
    for i in range(batch.num_rows):
        k = []
        for a in arrays:
            v = a[i]
            if v is None or (isinstance(v, float) and np.isnan(v)):
                k = None
                break
            k.append(float(v) if isinstance(v, (float, int, np.floating, np.integer)) else v)
        out.append(None if k is None else tuple(k))
    return out


def _take(a, idx, typ):
    """a[idx] with -1 as a missing value."""
    idx = np.asarray(idx, dtype=np.int64)
    miss = idx < 0
    safe = np.where(miss, 0, idx)
    if typ == NUMBER:
        out = a[safe].astype(float) if len(a) else np.full(len(idx), np.nan)
        out[miss] = np.nan
    else:
        out = a[safe].copy() if len(a) else np.full(len(idx), None, dtype=object)
        out[miss] = None
    return out


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "left" not in inputs or "right" not in inputs:
        raise ValueError("data.join needs a left and a right input")
    L, R = inputs["left"], inputs["right"]
    how = params.get("how", "inner")
    if how not in HOWS:
        raise ValueError(f"how must be one of {', '.join(HOWS)}")
    suffix = params.get("suffix", "_right")
    lk, rk = _keys(params)
    if how == "cross":
        if lk:
            raise ValueError("a cross join takes no key columns")
        n = L.num_rows * R.num_rows
        if n > MAX_CROSS_ROWS:
            raise ValueError(f"a cross join of {L.num_rows:,} × {R.num_rows:,} rows gives {n:,} rows; at most {MAX_CROSS_ROWS:,}")
        li = np.repeat(np.arange(L.num_rows), R.num_rows)
        ri = np.tile(np.arange(R.num_rows), L.num_rows)
        return {"data": _assemble(L, R, li, ri, [], [], suffix)}
    if not lk:
        raise ValueError(f"name the key columns: 'on' (same name in both tables) or 'left_on' and 'right_on'. Left columns: {L.schema.names}; right columns: {R.schema.names}")
    for a, b in zip(lk, rk):
        if a not in L.schema:
            raise ValueError(f"key column '{a}' is not in the left table. Columns: {L.schema.names}")
        if b not in R.schema:
            raise ValueError(f"key column '{b}' is not in the right table. Columns: {R.schema.names}")
        if L.schema[a].type != R.schema[b].type:
            raise ValueError(f"key '{a}' is a {L.schema[a].type} on the left and '{b}' a {R.schema[b].type} on the right")

    index = {}
    for j, k in enumerate(_key_tuples(R, rk)):
        if k is not None:
            index.setdefault(k, []).append(j)
    li, ri = [], []
    matched_right = np.zeros(R.num_rows, dtype=bool)
    for i, k in enumerate(_key_tuples(L, lk)):
        hits = index.get(k) if k is not None else None
        if how == "semi":
            if hits:
                li.append(i)
            continue
        if how == "anti":
            if not hits:
                li.append(i)
            continue
        if hits:
            li.extend([i] * len(hits))
            ri.extend(hits)
            matched_right[hits] = True
        elif how in ("left", "full"):
            li.append(i)
            ri.append(-1)
    if how in ("semi", "anti"):
        return {"data": Batch(L.schema, {n: L[n][np.asarray(li, dtype=np.int64)] for n in L.schema.names})}
    if how in ("right", "full"):
        rest = np.nonzero(~matched_right)[0]
        li.extend([-1] * len(rest))
        ri.extend(rest.tolist())
    return {"data": _assemble(L, R, li, ri, lk, rk, suffix)}


def _assemble(L, R, li, ri, lk, rk, suffix):
    li = np.asarray(li, dtype=np.int64)
    ri = np.asarray(ri, dtype=np.int64)
    fields, cols = [], {}
    same = {b: a for a, b in zip(lk, rk) if a == b}  # right key -> left key with the same name: one column
    for f in L.schema.fields:
        a = _take(L[f.name], li, f.type)
        rkey = next((b for b, x in same.items() if x == f.name), None)
        if rkey is not None:  # unmatched right rows bring their own key
            fill = li < 0
            if fill.any():
                a[fill] = _take(R[rkey], ri[fill], f.type)
        fields.append(Field(f.name, f.type))
        cols[f.name] = a
    for f in R.schema.fields:
        if f.name in same:
            continue
        name = f.name if f.name not in cols else f"{f.name}{suffix}"
        if name in cols:
            raise ValueError(f"column '{name}' would appear twice; choose another suffix")
        fields.append(Field(name, f.type))
        cols[name] = _take(R[f.name], ri, f.type)
    return Batch(Schema(fields), cols)
