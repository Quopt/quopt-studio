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
"""data.pivot — long to wide: one column per value of a key.

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows).

Rows are grouped by the `rows` columns (none: one row over the whole table); every value of the `key` column
becomes a column holding the `values` of that group and key, combined by
`fn` when a group has the key more than once (sum by default; count counts
rows). A combination that does not occur is missing. New columns are
sorted by key value; at most `max_columns` (default 200) are made, to stop a
column explosion when the key has many values.

A pivot table with more than one measure: `measures` lists several
{values, fn, name}; the new columns are then called <key value>_<name>.
`row_totals` adds a Total column per measure (the fn over all the group's
rows, not a sum of the cells, so a mean stays a mean), `column_totals` a last
Total row, and `subtotals` a Subtotal row after each value of the first row
column. `percent` turns a sum or count into a share (0 to 1) of the row's,
the column's or the grand total.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import coded, row_groups

FNS = ("sum", "mean", "count", "min", "max", "first")


def _key(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    return v


def _label(v):
    if v is None:
        return "(missing)"
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 2**53 else repr(v)
    return str(v)


PERCENT = ("none", "row", "column", "total")


def _measures(params, T):
    ms = params.get("measures") or []
    if not ms:
        fn = params.get("fn", "sum")
        ms = [{"values": params.get("values"), "fn": fn, "name": ""}]
        single = True
    else:
        single = len(ms) == 1
    out, names = [], set()
    for i, m in enumerate(ms):
        fn, val = m.get("fn", "sum"), m.get("values")
        where = "" if not params.get("measures") else f"measures[{i}]: "
        if fn not in FNS:
            raise ValueError(f"{where}fn must be one of {', '.join(FNS)}")
        if fn != "count":
            if val not in T.schema:
                raise ValueError(f"{where}values: column '{val}' does not exist. Columns: {T.schema.names}")
            if fn not in ("first",) and T.schema[val].type != NUMBER:
                raise ValueError(f"{where}a {fn} needs numbers; '{val}' holds text. Use first or count")
        name = (m.get("name") or "").strip() or (fn if fn == "count" else f"{fn}_{val}")
        if name in names:
            raise ValueError(f"{where}two measures are called {name!r}; give one another name")
        names.add(name)
        num = fn != "first" or T.schema[val].type == NUMBER
        out.append({"fn": fn, "values": val, "name": name, "num": num})
    return out, single


AGG = {"sum": np.sum, "mean": np.mean, "min": np.min, "max": np.max}


def _cells(m, a, idx, code, n):
    """The n cells of a measure: cell i combines the values a[idx[code == i]], in that order."""
    if m["fn"] == "count":
        return np.bincount(code, minlength=n).astype(float)
    present = ~np.isnan(a) if a.dtype != object else np.not_equal(a, None)
    here = present[idx]
    idx, code = idx[here], code[here]
    v = a[idx[np.argsort(code, kind="stable")]]
    size = np.bincount(code, minlength=n)
    start = np.cumsum(size) - size
    out = np.full(n, np.nan) if m["num"] else np.full(n, None, dtype=object)
    one = size > 0 if m["fn"] == "first" else size == 1
    out[one] = v[start[one]] + 0.0 if m["fn"] in ("sum", "mean") else v[start[one]]  # + 0.0: a sum starts at zero, so -0.0 becomes 0.0
    for i in np.flatnonzero((size > 0) & ~one).tolist():
        out[i] = AGG[m["fn"]](v[start[i]:start[i] + size[i]])
    return out


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("data.pivot needs an input table")
    T = inputs["data"]
    rows = params.get("rows") or []
    key = params.get("key")
    for c in rows + [key]:
        if c not in T.schema:
            raise ValueError(f"column '{c}' does not exist. Columns: {T.schema.names}")
    measures, single = _measures(params, T)
    if key in rows:
        raise ValueError(f"'{key}' cannot be both a row column and the key")
    percent = params.get("percent", "none") or "none"
    if percent not in PERCENT:
        raise ValueError(f"percent must be one of {', '.join(PERCENT)}")
    if percent != "none" and any(m["fn"] not in ("sum", "count") for m in measures):
        raise ValueError("percent works on sums and counts only: a share of a mean or a minimum has no meaning")
    row_totals, col_totals = bool(params.get("row_totals")), bool(params.get("column_totals"))
    subtotals = bool(params.get("subtotals"))
    if subtotals and len(rows) < 2:
        raise ValueError("subtotals need at least two row columns: a subtotal is made per value of the first")
    keys = sorted({_key(v) for v in T[key].tolist()}, key=lambda v: (v is None, isinstance(v, str), v if v is not None else 0))
    limit = int(params.get("max_columns", 200))
    if len(keys) * len(measures) > limit:
        raise ValueError(f"'{key}' has {len(keys)} values{f' and there are {len(measures)} measures' if len(measures) > 1 else ''}, more than max_columns ({limit}): pivoting would make that many columns. Filter or recode the key first, or raise max_columns")
    labels = [_label(k) for k in keys]
    cname = (lambda l, m: l) if single else (lambda l, m: f"{l}_{m['name']}")
    newcols = [(k, cname(l, m), m) for m in measures for k, l in zip(keys, labels)] if not single else [(k, l, measures[0]) for k, l in zip(keys, labels)]
    if row_totals:
        newcols += [(_TOTAL, "Total" if single else f"Total_{m['name']}", m) for m in measures]
    clash = [c for _, c, _ in newcols if c in rows]
    if clash:
        raise ValueError(f"a new column would be called '{clash[0]}', like a row column; rename that column first")
    seen = set()
    for _, c, _ in newcols:
        if c in seen:
            raise ValueError(f"two new columns would be called '{c}'; give the measures other names")
        seen.add(c)
    first_seen, kcode = coded(T[key])
    kcode = np.array([keys.index(k) for k in first_seen], dtype=np.intp)[kcode]  # per row the place of its key in keys
    groups = dict(row_groups([T[c] for c in rows])) if rows else {(): np.arange(T.num_rows)} if T.num_rows else {}
    order = list(groups)

    lines = []  # (row labels, row indices, kind)
    prev = None
    for g in order:
        if subtotals and prev is not None and g[0] != prev:
            lines.append(("sub", prev))
        lines.append(("row", g))
        prev = g[0] if g else None
    if subtotals and prev is not None:
        lines.append(("sub", prev))
    if col_totals and (rows or not lines):  # without row columns the one row is the total already
        lines.append(("total", None))
    everything = np.arange(T.num_rows)
    out_rows, idx_of = [], []
    for kind, g in lines:
        if kind == "row":
            idx_of.append(groups[g])
            out_rows.append(list(g))
        elif kind == "sub":
            idx_of.append(np.concatenate([groups[h] for h in order if h[0] == g]))
            out_rows.append([g] + [("Subtotal" if T.schema[c].type == STRING else None) for c in rows[1:]])
        else:
            idx_of.append(everything)
            out_rows.append([("Total" if T.schema[c].type == STRING else None) for c in rows])
    data = {}
    for i, c in enumerate(rows):
        col = [r[i] for r in out_rows]
        data[c] = np.array(col, dtype=float) if T.schema[c].type == NUMBER else np.array(col, dtype=object)
    # Every row of the result is a run of rows of the table: idx says which, line for which row of the result.
    n, K = len(lines), len(keys)
    idx = np.concatenate(idx_of) if n else np.arange(0)
    line = np.repeat(np.arange(n), [len(x) for x in idx_of])

    def cells(m, idx, line, n):
        """The measure per line and key (a column each), and per line over all its rows."""
        a = T[m["values"]] if m["fn"] != "count" else None
        return _cells(m, a, idx, line * K + kcode[idx], n * K).reshape(n, K), _cells(m, a, idx, line, n)

    made = [cells(m, idx, line, n) for m in measures]
    whole = [cells(m, everything, np.zeros_like(everything), 1) for m in measures] if percent in ("column", "total") else None
    for k, name, m in newcols:
        m_i = measures.index(m)
        per_key, per_line = made[m_i]
        col = per_line if k is _TOTAL else per_key[:, keys.index(k)]
        if percent != "none":
            if percent == "row":
                base = per_line
            else:
                base = whole[m_i][1] if percent == "total" or k is _TOTAL else whole[m_i][0][:, keys.index(k)]
            with np.errstate(divide="ignore", invalid="ignore"):
                col = np.where(base == 0, np.nan, col / base)
        data[name] = col.copy()
    fields = [T.schema[c] for c in rows] + [Field(name, NUMBER if m["num"] else STRING) for _, name, m in newcols]
    return {"data": Batch(Schema(fields), data)}


_TOTAL = object()
