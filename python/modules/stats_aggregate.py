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

Kind `blocks`: the rows are read once, in blocks, and only running figures per
group are kept (qstudio/keytable.py). For a median and for count_distinct those
are the different values of the column per group, each with its number of rows
(or its weight); when they no longer fit in memory they are sorted through
temporary storage. So a result is exact for any number of rows and groups.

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

from qstudio.keytable import KeyTable
from qstudio.table import NUMBER, STRING, Batch, Field, Schema

FNS = ("count", "count_distinct", "missing", "sum", "mean", "median", "min", "max", "std", "share")


HALF = 1e-12  # rounding of a running sum of weights that lands exactly on half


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


def _present(b, col, schema):
    a = b[col]
    return ~np.isnan(a) if schema[col].type == NUMBER else np.fromiter((v is not None for v in a.tolist()), dtype=bool, count=len(a))


def middles(table, nk):
    """Per group its number of different values and its weighted median, from a KeyTable whose keys are
    the group (nk columns) and a number, and whose figure is the weight: yields (group keys, count, median).

    The values come in order, so the median is where the running weight passes half the group's
    weight. A group may go on over many blocks; its weight is then added up in a round before."""
    totals = {}
    blocks = table.blocks()
    first = next(blocks, None)
    if first is None:
        return
    second = next(blocks, None)
    if second is not None:  # more than one block: first the weight of the groups that cross a border
        at = 0
        for keys, (w,) in table.blocks():
            new, code = _runs(keys[:nk])
            sums = np.bincount(code, weights=w)
            for j in {0, len(new) - 1}:
                k = _key(keys[:nk], new[j])
                totals[k] = totals.get(k, 0.0) + float(sums[j])
            at += 1
        blocks = table.blocks()
        first = next(blocks)
        second = next(blocks, None)
    open_ = None  # the group that goes on: key, keys as arrays, running weight, count, median, value waiting for its successor
    here = first
    while here is not None:
        keys, (w,) = here
        after = second
        new, code = _runs(keys[:nk])
        g = len(new)
        size = np.bincount(code)
        run = np.cumsum(w)
        base = np.r_[0.0, run][new]  # the running weight before each group
        W = np.add.reduceat(w, new)
        before = np.zeros(g)
        if totals:
            for j in {0, g - 1}:
                W[j] = totals.get(_key(keys[:nk], new[j]), W[j])
        x = keys[nk]
        cont = open_ is not None and open_["key"] == _key(keys[:nk], new[0])
        if open_ is not None and not cont:
            yield open_["keys"], open_["n"], open_["med"]
            open_ = None
        if cont:
            before[0] = open_["run"]
        c = run - base[code] + before[code]
        half = W / 2
        hit = c >= (half * (1 - HALF))[code]
        # the first hit of every group
        at = np.full(g, -1, dtype=np.int64)
        hits = np.flatnonzero(hit)
        at[code[hits][::-1]] = hits[::-1]
        if cont and open_["found"]:
            at[0] = -1
        med = np.full(g, np.nan)
        ok = at >= 0
        i = at[ok]
        exact = np.abs(c[i] - half[ok]) <= HALF * half[ok]
        last = i + 1 >= np.r_[new[1:], len(x)][ok]  # the group's last value in this block
        nxt = np.minimum(i + 1, len(x) - 1)
        med[ok] = np.where(exact & ~last, (x[i] + x[nxt]) / 2, x[i])
        waits = np.zeros(g, dtype=bool)
        waits[ok] = exact & last
        n = size.astype(float)
        found = ok.copy()
        if cont:
            n[0] += open_["n"][0]
            if open_["found"]:
                found[0] = True
                med[0] = (open_["med"][0] + x[0]) / 2 if open_["waits"] else open_["med"][0]
        goes_on = after is not None
        done = g - 1 if goes_on else g
        if done:
            yield [k[new[:done]] for k in keys[:nk]], n[:done], med[:done]
        open_ = {"key": _key(keys[:nk], new[-1]), "keys": [k[new[-1:]] for k in keys[:nk]], "run": before[-1] + run[-1] - base[-1],
                 "n": n[-1:], "med": med[-1:], "found": bool(found[-1]), "waits": bool(waits[-1])} if goes_on else None
        here, second = after, next(blocks, None) if after is not None else None


def _runs(cols):
    """(starts, codes) of rows that are already in order of their key."""
    n = len(cols[0])
    new = np.zeros(n, dtype=bool)
    new[0] = True
    for c in cols:
        a, b = c[1:], c[:-1]
        new[1:] |= (a != b) & ~((a != a) & (b != b)) if c.dtype != object else a != b
    return np.flatnonzero(new), np.cumsum(new) - 1


def _key(cols, i):
    return tuple(None if v != v else v for v in (c[i] for c in cols))


async def run(params, ctx, inputs):
    if "data" not in inputs:
        raise ValueError("stats.aggregate needs an input table")
    data = inputs["data"]
    group, aggs, weight, schema = plan(params, data.schema)
    types = [data.schema[g].type for g in group] or [NUMBER]  # without groups: one key that is always 0
    cols = list(dict.fromkeys(c for _, c, _ in aggs if c is not None))
    fns = {c: {fn for fn, col, _ in aggs if col == c} for c in cols}
    numeric = {c: data.schema[c].type == NUMBER for c in cols}
    # The figures per group: its weight, and per column what its functions need.
    ops, at = ["sum"], {}

    def figure(c, what, op):
        at[c, what] = sum({"var": 3}.get(o, 1) for o in ops)
        ops.append(op)

    for c in cols:
        f = fns[c]
        figure(c, "w", "sum")  # weight of the rows where the column is there
        if f & {"sum", "mean", "share"}:
            figure(c, "sum", "sum")
        if "std" in f:
            figure(c, "var", "var")
        if "min" in f:
            figure(c, "min", "min")
        if "max" in f:
            figure(c, "max", "max")
        if f & {"median", "count_distinct"}:
            figure(c, "median", "max")
            figure(c, "distinct", "sum")
    width = sum({"var": 3}.get(o, 1) for o in ops)
    store = ctx.store
    want_total = bool(params.get("totals") and group)
    main = KeyTable(store, types, ops)
    all_rows = KeyTable(store, [NUMBER], ops)  # one row over everything: for share and totals
    valued = [c for c in cols if fns[c] & {"median", "count_distinct"}]
    values = {c: KeyTable(store, types + [data.schema[c].type], ["sum"]) for c in valued}
    values_all = {c: KeyTable(store, [NUMBER, data.schema[c].type], ["sum"]) for c in valued} if want_total else {}

    async for b in data:
        n = b.num_rows
        if not n:
            continue
        w = np.ones(n) if weight is None else b[weight].astype(float)
        w = np.where(w >= 0, w, 0.0)  # a missing or negative weight counts as 0
        zero = np.zeros(n)
        keys = [np.where(np.isinf(b[g]), np.nan, b[g]) if t == NUMBER else b[g] for g, t in zip(group, types)] or [zero]
        vals = [None] * width
        vals[0] = w
        for c in cols:
            p = _present(b, c, data.schema)
            wp = np.where(p, w, 0.0)
            vals[at[c, "w"]] = wp
            if numeric[c]:
                x = np.where(p, b[c], 0.0)
                some = np.where(wp > 0, x, np.nan)
                if (c, "sum") in at:
                    vals[at[c, "sum"]] = x * w
                if (c, "var") in at:
                    vals[at[c, "var"]:at[c, "var"] + 3] = wp, x, zero
                for what in ("min", "max"):
                    if (c, what) in at:
                        vals[at[c, what]] = some
            if c in values:
                vals[at[c, "median"]], vals[at[c, "distinct"]] = np.full(n, np.nan), zero
                take = wp > 0
                values[c].add([*(k[take] for k in keys), b[c][take]], [w[take]], reduce=n > 1 << 12 and not numeric[c])
                if want_total:
                    values_all[c].add([zero[take], b[c][take]], [w[take]], reduce=n > 1 << 12 and not numeric[c])
        main.add(keys, vals)
        all_rows.add([zero], vals)

    def fold(table, into, c, nk):
        for keys, count, med in middles(table, nk) if numeric[c] else _counts(table, nk):
            vals = [np.zeros(len(count)) for _ in range(width)]
            for (_, what), i in at.items():
                if what in ("min", "max", "median"):
                    vals[i] = np.full(len(count), np.nan)
            vals[at[c, "distinct"]] = count
            if med is not None:
                vals[at[c, "median"]] = med
            into.add(keys, vals)
        table.drop()

    for c in valued:
        fold(values.pop(c), main, c, len(types))
        if want_total:
            fold(values_all.pop(c), all_rows, c, 1)
    if not group:
        main.add([np.zeros(1)], _nothing(width, at))  # one row, also when there are no rows at all
    all_rows.add([np.zeros(1)], _nothing(width, at))
    (_, whole), = all_rows.blocks()

    def figures(vals):
        out = []
        for fn, c, _ in aggs:
            sw = vals[0] if c is None else vals[at[c, "w"]]
            get = lambda what, c=c, i=0: vals[at[c, what] + i]  # noqa: E731
            with np.errstate(divide="ignore", invalid="ignore"):
                if fn == "count":
                    out.append(sw)
                elif fn == "missing":
                    out.append(vals[0] - sw if weight is None else _less(vals[0], sw))
                elif fn == "count_distinct":
                    out.append(get("distinct"))
                elif fn == "sum":
                    out.append(get("sum"))
                elif fn == "share":
                    total = whole[0][0] if c is None else whole[at[c, "sum"]][0]
                    out.append((sw if c is None else get("sum")) / total if total else np.full(len(sw), np.nan))
                elif fn == "mean":
                    out.append(np.where(sw > 0, get("sum") / sw, np.nan))
                elif fn == "std":
                    out.append(np.where(sw > 1, np.sqrt(get("var", i=2) / (sw - 1)), np.nan))
                else:
                    out.append(get(fn))
        return out

    result = ctx.store.keep(schema)
    for keys, vals in main.blocks():
        result.add(Batch(schema, dict(zip(schema.names, [*(keys if group else []), *figures(vals)]))))
    if want_total:
        label = [np.array(["Total"], dtype=object) if t == STRING else np.array([np.nan]) for t in types]
        result.add(Batch(schema, dict(zip(schema.names, [*label, *figures(whole)]))))
    return {"data": result}


def _less(a, b):
    """a - b, where rounding of a sum of weights must not leave a tiny rest."""
    d = a - b
    return np.where(np.abs(d) <= 1e-12 * a, 0.0, d)


def _nothing(width, at):
    vals = [np.zeros(1) for _ in range(width)]
    for (_, what), i in at.items():
        if what in ("min", "max", "median"):
            vals[i] = np.array([np.nan])
    return vals


def _counts(table, nk):
    """Per group its number of different values, from a KeyTable in key order."""
    for keys, _ in table.blocks():
        new, code = _runs(keys[:nk])
        yield [k[new] for k in keys[:nk]], np.bincount(code).astype(float), None
