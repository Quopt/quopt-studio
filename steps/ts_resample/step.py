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
"""ts.resample — change the time frequency: days to weeks, months, quarters or
years (and months to quarters or years, quarters to years), per group.

Kind `blocks`. Each value column is aggregated per new period with the chosen
function: sum for flows (sales, births), last for stocks (population on 1
January is the last of the previous year's stock), mean for rates. Periods
without data between the first and the last get a row when fill is chosen:
zero, the previous value, or a straight line between neighbours.
"""
from datetime import date

import numpy as np

from block_common import Times, fields, group_keys
from qstudio.keytable import Numbering, runs_of
from rank_common import whole_runs
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, columns, numbers, table
from stats_common import label as name_of

RANK = {"day": 0, "week": 1, "month": 2, "quarter": 3, "year": 4}
FUNCS = ("sum", "mean", "last", "first", "min", "max", "count")


def to_period(kind, o, to):
    """The ordinal of the new period that holds ordinal o of the given kind."""
    o = int(o)
    if kind == "day":
        d = date.fromordinal(o)
        return {"day": o, "week": o - d.weekday(), "month": d.year * 12 + d.month - 1,
                "quarter": d.year * 4 + (d.month - 1) // 3, "year": d.year}[to]
    if kind == "month":
        return {"month": o, "quarter": (o // 12) * 4 + (o % 12) // 3, "year": o // 12}[to]
    if kind == "quarter":
        return {"quarter": o, "year": o // 4}[to]
    return o  # year to year


def label(to, o):
    if to in ("day", "week"):
        return date.fromordinal(o).isoformat()
    if to == "month":
        return f"{o // 12}-{o % 12 + 1:02d}"
    if to == "quarter":
        return f"{o // 4}Q{o % 4 + 1}"
    return str(o)


async def run(params, ctx, inputs=None):
    data = table(inputs, "ts.resample")
    tcol = column(data, params.get("time"), "time")
    vals = columns(data, params.get("values"), "values", numeric=True)
    to = params.get("to", "year")
    if to not in RANK:
        raise ValueError(f"to must be one of {', '.join(RANK)}")
    fn = params.get("function", "sum")
    if fn not in FUNCS:
        raise ValueError(f"function must be one of {', '.join(FUNCS)}")
    fill = params.get("fill", "none")
    groups = list(params.get("group_by") or [])
    for g in groups:
        column(data, g, "group by")
    read, known = Times(), Numbering()
    # Per group and new period the figures; for the first or last value also per old period, in the order of time.
    ordered = fn in ("first", "last")
    ops = ["sum"] + {"sum": ["sum", "sum"], "mean": ["sum", "sum"], "count": ["sum"], "min": ["min"], "max": ["max"], "first": ["first"], "last": ["first"]}[fn] * len(vals)
    sums = ctx.store.key_table([NUMBER, NUMBER] + ([NUMBER] if ordered else []), ops)
    at = 0

    def check():
        kind = read.kind or "number"
        if kind == "number":
            raise ValueError("time: resampling needs dates or periods (2024-03-15, 2024-03, 2024Q1, 2024), not plain numbers")
        if RANK[to] < RANK[kind] or (kind == "month" and to == "week") or (kind == "quarter" and to in ("week", "month")):
            raise ValueError(f"to: a {kind} series can only go to a longer period, not to {to}")
        return kind

    async for b in data:
        o = read(b[tcol])
        if not len(o):
            continue
        kind = check()
        u, inv = np.unique(o, return_inverse=True)
        per = np.array([to_period(kind, x, to) for x in u], dtype=float)[inv]
        g = known.codes(group_keys(b, groups)).astype(float) if groups else np.zeros(len(o))
        row = np.arange(at, at + len(o), dtype=float) * (-1 if fn == "last" else 1)
        at += len(o)
        figures = [np.ones(len(o))]
        for v in vals:
            x = numbers(b, v)
            there = ~np.isnan(x)
            if fn in ("sum", "mean"):
                figures += [np.where(there, x, 0.0), there.astype(float)]
            else:
                figures += [there.astype(float)] if fn == "count" else [x] if not ordered else [np.where(there, row, np.nan), x]
        sums.add([g, per, *([o if fn == "first" else -o] if ordered else [])], figures)
    check()
    out = ctx.store.keep(fields(*[(g, STRING) for g in groups], (tcol, STRING), *[(v, NUMBER) for v in vals], ("rows", NUMBER)))
    names = list(known.keys) if groups else [()]
    step = 7 if to == "week" else 1

    def write(g, per, cols, n):
        """The periods of one group, the empty ones between them filled in."""
        if fill != "none":
            p = np.arange(per[0], per[-1] + 1, step)
            i = ((per - per[0]) // step).astype(np.intp)
            full = np.full((len(cols) + 1, len(p)), np.nan)
            full[:, i] = [*cols, n]
            cols, n, per = full[:-1], np.nan_to_num(full[-1]), p
            for ys in cols:  # empty periods: zero, previous or linear
                ok = ~np.isnan(ys)
                if fill == "zero":
                    ys[~ok] = 0.0
                elif fill == "previous":
                    last = np.maximum.accumulate(np.where(ok, np.arange(len(ys)), -1))
                    ys[:] = np.where(last >= 0, ys[np.maximum(last, 0)], np.nan)
                elif fill == "linear":
                    xs = np.arange(len(ys))
                    ys[:] = np.interp(xs, xs[ok], ys[ok])
        k = len(per)
        out.add(Batch(out.schema, {**{c: np.full(k, "None" if v is None else name_of(v), dtype=object) for c, v in zip(groups, names[int(g)])},
                                   tcol: np.array([label(to, int(x)) for x in per.tolist()], dtype=object), **dict(zip(vals, cols)), "rows": n}))

    # A group is written when all its periods are there.
    waiting, now = [], None
    for keys, figs in whole_runs(sums.blocks(), 2):
        new, code = runs_of(keys[:2])
        n, cols = np.add.reduceat(figs[0], new), []
        for i in range(len(vals)):
            if fn in ("sum", "mean"):
                s, c = (np.add.reduceat(a, new) for a in figs[1 + 2 * i:3 + 2 * i])
                with np.errstate(divide="ignore", invalid="ignore"):
                    cols.append(np.where(c > 0, s / c if fn == "mean" else s, np.nan))
            elif ordered:  # the first old period with a value
                row, x = figs[1 + 2 * i:3 + 2 * i]
                there = np.flatnonzero(~np.isnan(row))
                c = np.full(len(new), np.nan)
                c[code[there][::-1]] = x[there][::-1]
                cols.append(c)
            else:
                cols.append(figs[1 + i])
        g, per = keys[0][new], keys[1][new]
        starts, _ = runs_of([g])
        for i, j in zip(starts, np.r_[starts[1:], len(g)]):
            if g[i] != now and waiting:
                write(now, *_together(waiting))
                waiting = []
            now = g[i]
            waiting.append((per[i:j], [c[i:j] for c in cols], n[i:j]))
    if waiting:
        write(now, *_together(waiting))
    return {"data": out}


def _together(parts):
    return np.concatenate([p for p, _, _ in parts]), [np.concatenate(c) for c in zip(*[c for _, c, _ in parts])], np.concatenate([n for _, _, n in parts])
