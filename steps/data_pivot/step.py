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

Kind `blocks`: the rows are read in blocks (qstudio/rows.py).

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

from block_common import fetch, fields, in_order
from qstudio.keytable import runs_of
from qstudio.sorter import aligned
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from rank_common import whole_runs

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


# What is kept per cell and measure: the figures of the KeyTable, and the cell they give.
OPS = {"sum": ["sum", "sum"], "mean": ["sum", "sum"], "count": ["sum"], "min": ["min"], "max": ["max"], "first": ["first"]}
SIZE = {fn: sum(2 if o == "first" else 1 for o in ops) for fn, ops in OPS.items()}
WIDE = 1 << 20  # cells made at a time


def _figures(m, b, row):
    """The figures of the rows of a block for a measure."""
    if m["fn"] == "count":
        return [np.ones(b.num_rows)]
    a = b[m["values"]]
    there = ~np.isnan(a) if a.dtype != object else np.not_equal(a, None).astype(bool)
    if m["fn"] in ("sum", "mean"):
        return [np.where(there, a, 0.0), there.astype(float)]
    if m["fn"] == "first":  # a text is looked up at the end, by the number of its row
        at = np.where(there, row, np.nan)
        return [at, a if m["num"] else at]
    return [a]


def _cell(m, vals):
    """The value of cells from their figures."""
    if m["fn"] in ("sum", "mean"):
        s, n = vals
        with np.errstate(divide="ignore", invalid="ignore"):
            return np.where(n > 0, s / n if m["fn"] == "mean" else s, np.nan)
    return vals[-1]


def _joined(m, F):
    """The figures of whole lines, from those of their cells (figures x lines x keys)."""
    if m["fn"] in ("min", "max"):
        return [(np.fmin if m["fn"] == "min" else np.fmax).reduce(F[0], axis=1)]
    if m["fn"] == "first":
        at = np.where(np.isnan(F[0]), np.inf, F[0])
        j = at.argmin(axis=1)
        return [f[np.arange(len(j)), j] for f in F]
    return [np.nansum(f, axis=1) for f in F]


async def run(params, ctx, inputs=None):
    if "data" not in (inputs or {}):
        raise ValueError("data.pivot needs an input table")
    data = inputs["data"]
    rows = params.get("rows") or []
    key = params.get("key")
    for c in rows + [key]:
        if c not in data.schema:
            raise ValueError(f"column '{c}' does not exist. Columns: {data.schema.names}")
    measures, single = _measures(params, data)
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

    # One pass: the figures per group and key, and those of the totals.
    store, ops = ctx.store, [o for m in measures for o in OPS[m["fn"]]]
    ktype, types = data.schema[key].type, [data.schema[c].type for c in rows]
    cells = store.key_table([*(types or [NUMBER]), ktype], ["min", *ops])  # with the first row of the group
    all_keys = store.key_table([ktype], ops)
    per_first = store.key_table([types[0], ktype], ops) if subtotals else None
    at = 0
    async for b in data:
        row = np.arange(at, at + b.num_rows, dtype=float)
        at += b.num_rows
        vals = [v for m in measures for v in _figures(m, b, row)]
        by = [b[c] for c in rows]
        cells.add([*(by or [np.zeros(b.num_rows)]), b[key]], [row, *vals])
        all_keys.add([b[key]], vals)
        if subtotals:
            per_first.add([by[0], b[key]], vals)
    found = [(k[0], v) for k, v in all_keys.blocks()]
    keys = [_key(v) for k, _ in found for v in k.tolist()]
    K = len(keys)
    limit = int(params.get("max_columns", 200))
    if K * len(measures) > limit:
        raise ValueError(f"'{key}' has {K} values{f' and there are {len(measures)} measures' if len(measures) > 1 else ''}, more than max_columns ({limit}): pivoting would make that many columns. Filter or recode the key first, or raise max_columns")
    labels = [_label(k) for k in keys]
    cname = (lambda l, m: l) if single else (lambda l, m: f"{l}_{m['name']}")
    newcols = [(j, cname(l, m), i) for i, m in enumerate(measures) for j, l in enumerate(labels)]
    if row_totals:
        newcols += [(_TOTAL, "Total" if single else f"Total_{m['name']}", i) for i, m in enumerate(measures)]
    clash = [c for _, c, _ in newcols if c in rows]
    if clash:
        raise ValueError(f"a new column would be called '{clash[0]}', like a row column; rename that column first")
    seen = set()
    for _, c, _ in newcols:
        if c in seen:
            raise ValueError(f"two new columns would be called '{c}'; give the measures other names")
        seen.add(c)
    place = {k: j for j, k in enumerate(keys)}
    starts = np.cumsum([0] + [SIZE[m["fn"]] for m in measures])

    def wide(line, codes, vals, n):
        """The new columns of n lines, from the figures of their cells."""
        out = [None] * len(newcols)
        made = []
        for i, m in enumerate(measures):
            F = np.full((SIZE[m["fn"]], n, K), 0.0 if m["fn"] in ("sum", "mean", "count") else np.nan)
            for f, v in zip(F, vals[starts[i]:starts[i + 1]]):
                f[line, codes] = v
            made.append((_cell(m, F), _cell(m, _joined(m, F))))
        for c, (j, _, i) in enumerate(newcols):
            per_key, per_line = made[i]
            col = per_line if j is _TOTAL else per_key[:, j]
            if percent != "none":
                if percent == "row":
                    base = per_line
                else:
                    base = whole[i][1][0] if percent == "total" or j is _TOTAL else whole[i][0][0, j]
                with np.errstate(divide="ignore", invalid="ignore"):
                    col = np.where(base == 0, np.nan, col / base)
            out[c] = col.astype(float)
        return out

    def codes_of(a):
        return np.fromiter((place[_key(v)] for v in a.tolist()), dtype=np.intp, count=len(a))

    figures = [np.concatenate(c) for c in zip(*[v for _, v in found])] if found else [np.zeros(0)] * starts[-1]
    whole = []
    if K:
        for i, m in enumerate(measures):
            F = np.array(figures[starts[i]:starts[i + 1]])[:, None, :]
            whole.append((_cell(m, F), _cell(m, _joined(m, F))))
    new = [(f"v{c}", NUMBER) for c in range(len(newcols))]
    lines = store.sorter(fields(("at", NUMBER), ("kind", NUMBER), *[(f"r{i}", t) for i, t in enumerate(types)], *new), ["at", "kind"])

    def add(at, kind, labels_, cols):
        lines.add(Batch(lines.schema, {"at": at, "kind": np.full(len(at), float(kind)), **{f"r{i}": a for i, a in enumerate(labels_)}, **{f"v{c}": a for c, a in enumerate(cols)}}))

    nk = max(len(rows), 1)
    if K:
        room = max(1, WIDE // (K * int(starts[-1])))
        for ks, (first, *vals) in whole_runs(cells.blocks(), nk):
            new_, code = runs_of(ks[:nk])
            kc = codes_of(ks[nk])
            for s in range(0, len(new_), room):
                n = min(room, len(new_) - s)
                part = slice(new_[s], new_[s + n] if s + n < len(new_) else len(code))
                add(np.minimum.reduceat(first[part], new_[s:s + n] - new_[s]), 0, [k[new_[s:s + n]] for k in ks[:nk]] if rows else [],
                    wide(code[part] - s, kc[part], [v[part] for v in vals], n))

    def one(n, value=None, text=""):
        """The labels of n lines of totals."""
        return [value if i == 0 and value is not None else np.full(n, text, dtype=object) if t == STRING else np.full(n, np.nan) for i, t in enumerate(types)]

    if subtotals and K:
        # A subtotal comes after every run of groups with the same first value, in the order the groups appear.
        order = store.sorter(fields(("at", NUMBER), ("v", types[0])), ["at"])
        for ks, (first, *_) in whole_runs(cells.blocks(), nk):
            new_, _ = runs_of(ks[:nk])
            order.add(Batch(order.schema, {"at": np.minimum.reduceat(first, new_), "v": ks[0][new_]}))
        ends, last = {}, None
        for b in order.blocks():
            for p, v in zip(b["at"].tolist(), map(_key, b["v"].tolist())):
                if last is not None and v != last[1] and last[1] is not None:
                    ends.setdefault(last[1], []).append(last[0])
                last = (p, v)
        if last[1] is not None:
            ends.setdefault(last[1], []).append(last[0])
        for ks, vals in whole_runs(per_first.blocks(), 1):
            new_, code = runs_of(ks[:1])
            kc = codes_of(ks[1])
            for i, j, v in zip(new_, np.r_[new_[1:], len(code)], ks[0][new_].tolist()):
                to = ends.get(_key(v), [])
                if to:
                    cols = wide(np.zeros(j - i, dtype=np.intp), kc[i:j], [x[i:j] for x in vals], 1)
                    name = np.array([v] * len(to), dtype=object if types[0] == STRING else float)
                    add(np.array(to), 1, one(len(to), name, "Subtotal"), [np.repeat(c, len(to)) for c in cols])
    if col_totals and (rows or not K):  # without row columns the one row is the total already
        add(np.array([float(at)]), 2, one(1, None, "Total"), wide(np.zeros(K, dtype=np.intp), np.arange(K), figures, 1))
    schema = Schema([data.schema[c] for c in rows] + [Field(name, NUMBER if measures[i]["num"] else STRING) for _, name, i in newcols])
    names = {**{c: f"r{i}" for i, c in enumerate(rows)}, **{name: f"v{c}" for c, (_, name, _) in enumerate(newcols)}}
    texts = [(name, measures[i]["values"]) for _, name, i in newcols if not measures[i]["num"]]
    if not texts:
        return {"data": in_order(store, lines, schema, names)}
    numbers_ = in_order(store, lines, Schema([Field(f.name, NUMBER) if f.name in dict(texts) else f for f in schema]), names)
    looked = []
    for name, column in texts:
        ask = store.keep(fields((name, NUMBER)))
        for b in numbers_:
            ask.add(b.select([name]))
        looked.append(await fetch(store, data, column, ask))

    def start():
        takes = [aligned(k) for k in looked]

        def put(b):
            got = {name: take(b.num_rows)[name] for (name, _), take in zip(texts, takes)}
            return Batch(schema, {n: got.get(n, b[n]) for n in schema.names})

        return put

    return {"data": numbers_.map(schema, start)}


_TOTAL = object()
