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
"""stats.aggregate — group rows and compute count, sum, mean, median, min, max or share per group.

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows), because a median needs all values of a group.

Split–apply–combine: the rows are split by the values of the `group_by`
columns, each aggregate is computed per group, and the results are combined
into one row per group, ordered by the group values (missing values form
their own group, last). Without `group_by` there is one row for the whole
table.

Aggregates (missing values in the column are left out; `missing` counts them):
- count: rows in the group (with a column: rows where that column is present)
- missing: rows where the column is missing
- sum, mean, median, min, max, std (sample standard deviation, n - 1)
- share: the group's sum of the column as a fraction of the total sum
  (without a column: the group's count as a fraction of all rows)
- count_distinct: how many different values the column has in the group
  (text or numbers; missing values are not counted; weights do not matter,
  except that a row with weight 0 is left out)

With a `weight` column every row counts `weight` times: count becomes the sum
of the weights, sum is Σ w·x, mean Σ w·x / Σ w, median the weighted median
(the smallest value where the cumulative weight reaches half), share uses the
weighted sums. Rows with a missing or negative weight are left out. std with
weights uses frequency weights (Σ w - 1 in the denominator).

`totals` adds a last row over all rows; its group columns read "Total" (text)
or are missing (numbers).
"""
import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

FNS = ("count", "count_distinct", "missing", "sum", "mean", "median", "min", "max", "std", "share")
_MISSING_KEY = "\x00missing"


def _wmedian(x, w):
    x, w = x[w > 0], w[w > 0]
    if not len(x):
        return np.nan
    o = np.argsort(x, kind="stable")
    x, w = x[o], w[o]
    c = np.cumsum(w)
    if c[-1] <= 0:
        return np.nan
    half = c[-1] / 2
    i = int(np.searchsorted(c, half))
    if np.isclose(c[i], half) and i + 1 < len(x):
        return float((x[i] + x[i + 1]) / 2)
    return float(x[i])


def _agg(fn, x, w, total, total_n):
    """x: column values in the group (float, may hold NaN) or None; w: weights (float) for the group."""
    if fn == "count":
        return float(w.sum()) if x is None else float(w[~np.isnan(x)].sum())
    if fn == "missing":
        return float(w[np.isnan(x)].sum())
    if fn == "share":
        if x is None:
            return float(w.sum() / total_n) if total_n else np.nan
        p = ~np.isnan(x)
        s = float((x[p] * w[p]).sum())
        return s / total if total else np.nan
    p = ~np.isnan(x)
    x, w = x[p], w[p]
    sw = w.sum()
    if fn == "sum":
        return float((x * w).sum())
    if sw == 0:
        return np.nan
    if fn == "mean":
        return float((x * w).sum() / sw)
    if fn == "median":
        return _wmedian(x, w)
    if fn == "min":
        return float(x[w > 0].min())
    if fn == "max":
        return float(x[w > 0].max())
    if fn == "std":
        if sw <= 1:
            return np.nan
        m = (x * w).sum() / sw
        return float(np.sqrt((w * (x - m) ** 2).sum() / (sw - 1)))
    raise ValueError(fn)


def _keys(a, t):
    if t == STRING:
        return [(_MISSING_KEY if v is None else v) for v in a]
    return [(np.inf if np.isnan(v) else float(v)) for v in a]


def _sort_key(k):
    return tuple((v in (_MISSING_KEY, np.inf), "" if v in (_MISSING_KEY, np.inf) else v) for v in k)


def plan(params, schema):
    group = list(params.get("group_by") or [])
    for g in group:
        if g not in schema:
            raise ValueError(f"group_by: column '{g}' does not exist. Columns: {schema.names}")
    if len(set(group)) != len(group):
        raise ValueError("group_by lists a column twice")
    aggs = params.get("aggregates") or [{"fn": "count"}]
    weight = params.get("weight") or None
    if weight is not None:
        if weight not in schema:
            raise ValueError(f"weight: column '{weight}' does not exist. Columns: {schema.names}")
        if schema[weight].type != NUMBER:
            raise ValueError(f"weight: column '{weight}' is not numeric")
    out = []
    for i, a in enumerate(aggs):
        fn, col = a.get("fn"), (a.get("column") or None)
        if fn not in FNS:
            raise ValueError(f"aggregates[{i}]: fn must be one of {', '.join(FNS)}")
        if col is None and fn == "count_distinct":
            raise ValueError(f"aggregates[{i}]: count_distinct needs a column")
        if col is None and fn not in ("count", "share"):
            raise ValueError(f"aggregates[{i}]: {fn} needs a column")
        if col is not None:
            if col not in schema:
                raise ValueError(f"aggregates[{i}]: column '{col}' does not exist. Columns: {schema.names}")
            if schema[col].type != NUMBER and fn not in ("count", "count_distinct", "missing"):
                raise ValueError(f"aggregates[{i}]: column '{col}' is text; {fn} needs a number column (count, count_distinct and missing work on text)")
        name = (a.get("name") or "").strip() or (fn if col is None else f"{fn}_{col}")
        out.append((fn, col, name))
    names = group + [n for _, _, n in out]
    dup = sorted({n for n in names if names.count(n) > 1})
    if dup:
        raise ValueError(f"two output columns would be called {dup[0]!r}; give one aggregate another name")
    fields = [Field(g, schema[g].type) for g in group] + [Field(n, NUMBER) for _, _, n in out]
    return group, out, weight, Schema(fields)


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("stats.aggregate needs an input table")
    T = inputs["data"]
    group, aggs, weight, schema = plan(params, T.schema)
    n = T.num_rows
    w = np.ones(n) if weight is None else T[weight].astype(float)
    keep = ~np.isnan(w) & (w >= 0)
    w = np.where(keep, w, 0.0)
    cols = {}
    for _, col, _ in aggs:
        if col is not None and col not in cols:
            a = T[col]
            cols[col] = a.astype(float) if T.schema[col].type == NUMBER else np.array([0.0 if v is not None else np.nan for v in a])
    raw = {col: T[col].tolist() for fn, col, _ in aggs if fn == "count_distinct"}

    def distinct(col, idx):
        vals = raw[col]
        return float(len({vals[i] for i in idx if w[i] > 0 and not (vals[i] is None or (isinstance(vals[i], float) and vals[i] != vals[i]))}))

    def value(fn, col, idx, x):
        return distinct(col, idx) if fn == "count_distinct" else _agg(fn, None if col is None else x, w[idx], totals.get(col), total_n)
    totals = {c: float((np.where(np.isnan(a), 0, a) * w).sum()) for c, a in cols.items()}
    total_n = float(w.sum())
    if group:
        keys = list(zip(*[_keys(T[g], T.schema[g].type) for g in group]))
        index = {}
        for i, k in enumerate(keys):
            index.setdefault(k, []).append(i)
        groups = [(k, np.asarray(index[k], dtype=np.int64)) for k in sorted(index, key=_sort_key)]
    else:
        groups = [((), np.arange(n))]
    rows = []
    for k, idx in groups:
        label = [None if v in (_MISSING_KEY, np.inf) else v for v in k]
        rows.append(label + [value(fn, col, idx, None if col is None else cols[col][idx]) for fn, col, _ in aggs])
    if params.get("totals") and group:
        label = ["Total" if T.schema[g].type == STRING else None for g in group]
        rows.append(label + [value(fn, col, np.arange(n), None if col is None else cols[col]) for fn, col, _ in aggs])
    rows = [[None if isinstance(v, float) and np.isnan(v) else v for v in r] for r in rows]
    return {"data": Batch.from_rows(schema, rows)}
