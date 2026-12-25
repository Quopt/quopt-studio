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
from stats_common import coded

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


def _comparable(v):
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    return float(v) if isinstance(v, (float, int, np.floating, np.integer)) else v


def _key_codes(L, R, lk, rk):
    """A whole number per row of L and of R: equal keys get equal numbers, -1 when a key value is missing."""
    n = L.num_rows
    code, missing = np.zeros(n + R.num_rows, dtype=np.int64), np.zeros(n + R.num_rows, dtype=bool)
    for a, b in zip(lk, rk):
        if L[a].dtype == object or R[b].dtype == object:
            vals = L[a].tolist() + R[b].tolist()
            if not set(map(type, vals)) <= {str, type(None)}:
                vals = [_comparable(v) for v in vals]
        else:
            vals = np.concatenate([L[a], R[b]]).astype(float)
        different, k = coded(vals)
        if None in different:
            missing |= k == different.index(None)
        code = coded(code * len(different) + k)[1].astype(np.int64)
    code[missing] = -1
    return code[:n], code[n:]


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

    lc, rc = _key_codes(L, R, lk, rk)
    by_key = np.argsort(rc, kind="stable")  # the right rows, equal keys together and in their order
    first = np.searchsorted(rc[by_key], lc, side="left")
    hits = np.where(lc < 0, 0, np.searchsorted(rc[by_key], lc, side="right") - first)  # matches per left row
    if how in ("semi", "anti"):
        li = np.flatnonzero(hits > 0 if how == "semi" else hits == 0)
        return {"data": Batch(L.schema, {n: L[n][li] for n in L.schema.names})}
    rows = np.maximum(hits, 1) if how in ("left", "full") else hits  # rows each left row gives
    li = np.repeat(np.arange(L.num_rows), rows)
    nth = np.arange(len(li)) - np.repeat(np.cumsum(rows) - rows, rows)
    ri = np.full(len(li), -1, dtype=np.int64)
    found = hits[li] > 0
    ri[found] = by_key[(first[li] + nth)[found]]
    if how in ("right", "full"):
        matched = np.zeros(R.num_rows, dtype=bool)
        matched[ri[found]] = True
        rest = np.flatnonzero(~matched)
        li = np.concatenate([li, np.full(len(rest), -1)])
        ri = np.concatenate([ri, rest])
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
