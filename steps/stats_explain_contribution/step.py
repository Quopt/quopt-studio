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
"""stats.explain_contribution: which parts make a total, or a change, what it is? (ADR-0026)

The why-analysis of a data result (owner, 2026-12-21: results computed from
other data get the same kind of network of causes as a simulation). Three ways,
all exact and computed, never guessed:

- A total split into parts: the share of every group (region, product) in the
  total of `value`; with `by`, `from` and `to` the change of the total between
  two rows or periods split into the change of every group.
- A mean or a rate with `weight` (a death rate per age group with the
  population as weight): the change of the overall rate split per group into a
  rate effect (the group's own rate changed) and a mix effect (the group's
  weight in the whole changed). With the midpoint weights the effects add up to
  the change exactly (shift-share analysis).
- A computed column (`expr`, as in data.compute): for two rows, every input of
  the expression is set back to its value in the `from` row, one at a time, and
  the expression is evaluated again; the difference is that input's part of the
  change (the link score of Loops That Matter, for one equation). What the
  inputs do together (in a product or a ratio) is the rest.
"""
import ast
import math

import numpy as np
from data_compute import _BACKTICK, init, apply
from stats_common import coded, column, is_missing, keep_rows, label, numbers, per_value, result, row_codes, table

from qstudio.table import NUMBER, STRING, Batch, Field, Schema


def _lines(lines):
    return Batch(Schema([Field("line", STRING)]), {"line": np.array([str(x) for x in lines], dtype=object)})


def _fmt(x):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return "–"
    a = abs(x)
    if a >= 1e6:
        return f"{x:,.0f}"
    return f"{x:,.0f}" if a >= 100 else f"{x:.1f}" if a >= 10 else f"{x:.2f}" if a >= 0.1 else f"{x:.3g}"


def _pct(x):
    return "–" if x is None or (isinstance(x, float) and math.isnan(x)) else f"{x:.0f}%"


def where_rows(T, where):
    """The row indexes that match every {column: value} of where."""
    keep = np.ones(T.num_rows, dtype=bool)
    for c, v in (where or {}).items():
        column(T, c, "where")
        keep &= np.array(per_value(lambda x: not is_missing(x) and label(x) == label(v), T[c]))
    return np.nonzero(keep)[0]


def periods(order, by, a, b):
    """The two values of `by` (in the order they appear) to compare: the ones asked, else the first and the last."""
    if len(order) < 2:
        raise ValueError(f"by: '{by}' needs at least two values to compare")
    a = order[0] if a in (None, "") else label(a)
    b = order[-1] if b in (None, "") else label(b)
    for v in (a, b):
        if v not in order:
            raise ValueError(f"'{v}' is not a value of '{by}'. Values: {', '.join(order[:12])}")
    return a, b


def split_total(c, value, parts, by, a, b):
    names = list(dict.fromkeys(k[1] for k in c))
    if not by:
        tot = sum(c[("", p)][0] for p in names)
        rows = sorted(([p, c[("", p)][0], c[("", p)][0] / tot * 100 if tot else math.nan] for p in names), key=lambda r: -abs(r[1]))
        lines = [f"Total of {value}: {_fmt(tot)}, split over {len(names)} part(s) of {parts}:"]
        lines += [f"- {p}: {_fmt(x)} ({_pct(s)} of the total)" for p, x, s in rows[:15]]
        if len(rows) > 15:
            lines.append(f"- and {len(rows) - 15} smaller part(s)")
        return lines, result([("part", STRING), ("value", NUMBER), ("share_pct", NUMBER)], rows)
    get = lambda per, p: c.get((per, p), [0.0])[0]
    t0, t1 = sum(get(a, p) for p in names), sum(get(b, p) for p in names)
    d = t1 - t0
    rows = [[p, get(a, p), get(b, p), get(b, p) - get(a, p), (get(b, p) - get(a, p)) / d * 100 if d else math.nan] for p in names]
    rows.sort(key=lambda r: -abs(r[3]))
    what = f"of {parts}" if parts else ""
    lines = [f"Total of {value}: {_fmt(t0)} at {by} = {a}, {_fmt(t1)} at {by} = {b}: a change of {_fmt(d)}"
             f"{f' ({d / abs(t0) * 100:+.1f}%)' if t0 else ''}."]
    if parts:
        lines.append(f"The change per part {what}, largest first (the parts add up to the change):")
        lines += [f"- {p}: {_fmt(x0)} → {_fmt(x1)}, {_fmt(dd)} ({_pct(s)} of the change)" for p, x0, x1, dd, s in rows[:15]]
        if len(rows) > 15:
            lines.append(f"- and {len(rows) - 15} smaller part(s)")
    return lines, result([("part", STRING), ("from_value", NUMBER), ("to_value", NUMBER), ("change", NUMBER), ("share_pct", NUMBER)], rows)


def split_rate(c, value, parts, by, a, b, weight):
    """Shift-share: the change of a weighted mean, per group a rate effect and a mix effect."""
    if not (by and parts):
        raise ValueError("a mean or a rate with weight needs by (the two periods or rows) and parts (the groups)")
    names = list(dict.fromkeys(k[1] for k in c))
    W = {per: sum(c.get((per, p), [0, 0, 0])[1] for p in names) for per in (a, b)}
    if not W[a] or not W[b]:
        raise ValueError(f"weight: '{weight}' adds up to 0 in one of the periods")
    rate = lambda per, p: (c[(per, p)][2] / c[(per, p)][1]) if c.get((per, p), [0, 0, 0])[1] else math.nan
    share = lambda per, p: c.get((per, p), [0, 0, 0])[1] / W[per]
    R = {per: sum(c.get((per, p), [0, 0, 0])[2] for p in names) / W[per] for per in (a, b)}
    rows = []
    for p in names:
        r0, r1, s0, s1 = rate(a, p), rate(b, p), share(a, p), share(b, p)
        r0, r1 = (r1 if math.isnan(r0) else r0), (r0 if math.isnan(r1) else r1)  # a group in one period only
        re = (s0 + s1) / 2 * (r1 - r0)
        me = (r0 + r1) / 2 * (s1 - s0)
        rows.append([p, r0, r1, s0 * 100, s1 * 100, re, me, re + me])
    d = R[b] - R[a]
    for r in rows:
        r.append(r[7] / d * 100 if d else math.nan)
    rows.sort(key=lambda r: -abs(r[7]))
    rate_eff, mix_eff = sum(r[5] for r in rows), sum(r[6] for r in rows)
    lines = [f"Overall {value} (weighted by {weight}): {_fmt(R[a])} at {by} = {a}, {_fmt(R[b])} at {by} = {b}: a change of {_fmt(d)}.",
             f"Rate effect (the groups' own {value} changed): {_fmt(rate_eff)}; mix effect (the weights of the groups changed): {_fmt(mix_eff)}.",
             f"Per {parts}, largest first (rate effect + mix effect = its part of the change):"]
    lines += [f"- {r[0]}: {value} {_fmt(r[1])} → {_fmt(r[2])}, weight {r[3]:.1f}% → {r[4]:.1f}%; rate effect {_fmt(r[5])}, mix effect {_fmt(r[6])}, "
              f"{_pct(r[8])} of the change" for r in rows[:15]]
    cols = [("part", STRING), ("from_rate", NUMBER), ("to_rate", NUMBER), ("from_weight_pct", NUMBER), ("to_weight_pct", NUMBER),
            ("rate_effect", NUMBER), ("mix_effect", NUMBER), ("change", NUMBER), ("share_pct", NUMBER)]
    return lines, result(cols, rows)


def expr_inputs(expr, names):
    """The columns an expression reads, in the order they appear."""
    subs = {}

    def sub(m):
        k = f"__c{len(subs)}__"
        subs[k] = m.group(1)
        return k
    tree = ast.parse(_BACKTICK.sub(sub, expr.strip()), mode="eval")
    out = []
    for n in ast.walk(tree):
        if isinstance(n, ast.Name):
            c = subs.get(n.id, n.id)
            if c in names and c not in out:
                out.append(c)
    return out


def split_expression(schema, found, expr, name, by, a, b):
    if not by:
        raise ValueError("a computed column needs by, from and to: the two rows to compare")
    ia, ib = found[a], found[b]
    if len(ia) != 1 or len(ib) != 1:
        raise ValueError(f"by: '{by}' = {a} and = {b} must each be one row (found {len(ia)} and {len(ib)}); narrow them with where")
    T, ia, ib = Batch.concat([ia[0], ib[0]]), 0, 1
    ins = [c for c in expr_inputs(expr, schema.names) if c != name]
    if not ins:
        raise ValueError("the expression reads no column")
    state = init({"name": name or "__value__", "expr": expr}, schema)
    rows_ = [ib] + [ib] * len(ins) + [ia]
    cols = {n: np.array([T[n][i] for i in rows_], dtype=T[n].dtype) for n in T.schema.names}
    for j, c in enumerate(ins):  # row 1 + j: the to row with input c set back to its from value
        cols[c][1 + j] = T[c][ia]
    out = apply(state, Batch(T.schema, cols))[state["name"]]
    if not np.issubdtype(np.asarray(out).dtype, np.number):
        raise ValueError("the expression gives text; only a number can be split into contributions")
    y1, y0 = float(out[0]), float(out[-1])
    d = y1 - y0
    rows = []
    for j, c in enumerate(ins):
        part = y1 - float(out[1 + j])
        x0, x1 = T[c][ia], T[c][ib]
        rows.append([c, float(x0) if T.schema[c].type == NUMBER else math.nan, float(x1) if T.schema[c].type == NUMBER else math.nan,
                     part, part / d * 100 if d else math.nan])
    rest = d - sum(r[3] for r in rows)
    rows.sort(key=lambda r: -abs(r[3]))
    rows.append(["(together)", math.nan, math.nan, rest, rest / d * 100 if d else math.nan])
    lines = [f"{name or 'The expression'} = {expr}: {_fmt(y0)} at {by} = {a}, {_fmt(y1)} at {by} = {b}: a change of {_fmt(d)}.",
             "Every input set back to its earlier value, one at a time (its part of the change):"]
    lines += [f"- {r[0]}: {_fmt(r[1])} → {_fmt(r[2])}, part {_fmt(r[3])} ({_pct(r[4])} of the change)" for r in rows[:-1]]
    lines.append(f"- what the inputs do together (product, ratio): {_fmt(rest)} ({_pct(rows[-1][4])})")
    return lines, result([("input", STRING), ("from_value", NUMBER), ("to_value", NUMBER), ("contribution", NUMBER), ("share_pct", NUMBER)], rows)


class Cells:
    """Per (period, part): the sum of value and weight and the weighted sum (for a rate)."""

    def __init__(self, by, parts, value, weight):
        self.by, self.parts, self.value, self.weight, self.at = by, parts, value, weight, {}

    def add(self, b):
        v = numbers(b, self.value)
        w = numbers(b, self.weight) if self.weight else np.ones(len(v))
        ok = ~np.isnan(v) & ~np.isnan(w)
        v, w = v[ok], w[ok]
        if not len(v):
            return
        keys = [np.array(per_value(label, b[c][ok]), dtype=object) if c else np.full(len(v), none, dtype=object) for c, none in ((self.by, ""), (self.parts, "(all)"))]
        code = row_codes(keys)
        first = np.unique(code, return_index=True)[1]
        sums = [np.bincount(code, weights=x).tolist() for x in (v, w, v * w)]
        for i, k in enumerate(zip(keys[0][first], keys[1][first])):
            c = self.at.setdefault(k, [0.0, 0.0, 0.0])
            for j, s in enumerate(sums):
                c[j] += s[i]


async def run(params, ctx, inputs=None):
    data = table(inputs, "stats.explain_contribution")
    where = params.get("where")
    by = params.get("by") or ""
    parts = params.get("parts") or ""
    expr = str(params.get("expr") or "").strip()
    value, weight = params.get("value"), params.get("weight") or ""
    for c, what in ((by, "by"), (parts, "parts")):
        if c:
            column(data, c, what)
    if not expr:
        column(data, value, "value", numeric=True)
        if weight:
            column(data, weight, "weight", numeric=True)
    n, order, cells = 0, {}, Cells(by, parts, value, weight)
    async for b in data:
        b = keep_rows(b, where_rows(b, where)) if where else b
        n += b.num_rows
        if by:
            order.update(dict.fromkeys(label(v) for v in coded(b[by])[0] if not is_missing(v)))
        if not expr:
            cells.add(b)
    if not n:
        raise ValueError("where: no row matches")
    a = b = None
    if by:
        a, b = periods(list(order), by, params.get("from"), params.get("to"))
    if expr:
        found = {a: [], b: []} if by else {}
        if by:
            async for t in data:  # the two rows to compare
                t = keep_rows(t, where_rows(t, where)) if where else t
                lab = np.array(per_value(label, t[by]), dtype=object)
                for v, rows_ in found.items():
                    for i in np.flatnonzero(np.equal(lab, v).astype(bool)):
                        rows_.append(keep_rows(t, [i]) if not rows_ else None)
        lines, tab = split_expression(data.schema, found, expr, str(params.get("name") or ""), by, a, b)
    elif weight:
        lines, tab = split_rate(cells.at, value, parts, by, a, b, weight)
    elif not by and not parts:
        raise ValueError("give parts (the groups that make the total) or by, from and to (the two rows or periods to compare)")
    else:
        lines, tab = split_total(cells.at, value, parts, by, a, b)
    ctx.note(lines=len(lines), rows=tab.num_rows)
    return {"text": _lines(lines), "contributions": tab}
