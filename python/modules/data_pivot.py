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

Rows are grouped by the `rows` columns; every value of the `key` column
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


def _agg(fn, vals, num):
    if fn == "count":
        return float(len(vals))
    if not vals:
        return np.nan if num else None
    if fn == "first":
        return vals[0]
    a = np.array(vals, dtype=float)
    return float({"sum": np.sum, "mean": np.mean, "min": np.min, "max": np.max}[fn](a))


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
    rv = list(zip(*[T[c].tolist() for c in rows])) if rows else [()] * T.num_rows
    kv = [_key(k) for k in T[key].tolist()]
    mv = [T[m["values"]].tolist() if m["fn"] != "count" else [1.0] * T.num_rows for m in measures]
    groups, order = {}, []
    for i, g in enumerate(rv):
        g = tuple(_key(x) for x in g)
        if g not in groups:
            groups[g] = []
            order.append(g)
        groups[g].append(i)

    def vals(m_i, idx, k):
        m, out = measures[m_i], []
        for i in idx:
            if k is not _TOTAL and kv[i] != k:
                continue
            v = mv[m_i][i]
            if m["fn"] == "count" or not (v is None or (isinstance(v, float) and math.isnan(v))):
                out.append(v)
        return out

    def cell(idx, k, m):
        m_i = measures.index(m)
        v = vals(m_i, idx, k)
        if not v and k is not _TOTAL and m["fn"] != "count":
            return np.nan if m["num"] else None
        return _agg(m["fn"], v, m["num"])

    lines = []  # (row labels, row indices, kind)
    prev = None
    for g in order:
        if subtotals and prev is not None and g[0] != prev:
            lines.append(("sub", prev))
        lines.append(("row", g))
        prev = g[0]
    if subtotals and prev is not None:
        lines.append(("sub", prev))
    if col_totals:
        lines.append(("total", None))
    everything = list(range(T.num_rows))
    out_rows, idx_of = [], []
    for kind, g in lines:
        if kind == "row":
            idx_of.append(groups[g])
            out_rows.append(list(g))
        elif kind == "sub":
            idx_of.append([i for h in order if h[0] == g for i in groups[h]])
            out_rows.append([g] + [("Subtotal" if T.schema[c].type == STRING else None) for c in rows[1:]])
        else:
            idx_of.append(everything)
            out_rows.append([("Total" if T.schema[c].type == STRING else None) for c in rows])
    data = {}
    for i, c in enumerate(rows):
        col = [r[i] for r in out_rows]
        data[c] = np.array([np.nan if v is None else v for v in col], dtype=float) if T.schema[c].type == NUMBER else np.array(col, dtype=object)
    for k, name, m in newcols:
        col = [cell(idx, k, m) for idx in idx_of]
        if percent != "none":
            if percent == "row":
                base = [cell(idx, _TOTAL, m) for idx in idx_of]
            elif percent == "column":
                base = [cell(everything, k, m)] * len(idx_of)
            else:
                base = [cell(everything, _TOTAL, m)] * len(idx_of)
            col = [np.nan if (v is None or b in (None, 0) or (isinstance(v, float) and math.isnan(v))) else v / b for v, b in zip(col, base)]
        data[name] = np.array([np.nan if v is None and m["num"] else v for v in col], dtype=float if m["num"] else object)
    fields = [T.schema[c] for c in rows] + [Field(name, NUMBER if m["num"] else STRING) for _, name, m in newcols]
    return {"data": Batch(Schema(fields), data)}


_TOTAL = object()
