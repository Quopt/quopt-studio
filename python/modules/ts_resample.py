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

Kind combine. Each value column is aggregated per new period with the chosen
function: sum for flows (sales, births), last for stocks (population on 1
January is the last of the previous year's stock), mean for rates. Periods
without data between the first and the last get a row when fill is chosen:
zero, the previous value, or a straight line between neighbours.
"""
from datetime import date

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, group_index, numbers, result, table
from ts_common import times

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


def combine(params, ctx, inputs=None):
    T = table(inputs, "ts.resample")
    tcol = column(T, params.get("time"), "time")
    vals = columns(T, params.get("values"), "values", numeric=True)
    to = params.get("to", "year")
    if to not in RANK:
        raise ValueError(f"to must be one of {', '.join(RANK)}")
    fn = params.get("function", "sum")
    if fn not in FUNCS:
        raise ValueError(f"function must be one of {', '.join(FUNCS)}")
    fill = params.get("fill", "none")
    kind, ords = times(T[tcol].tolist())
    if kind == "number":
        raise ValueError("time: resampling needs dates or periods (2024-03-15, 2024-03, 2024Q1, 2024), not plain numbers")
    if RANK[to] < RANK[kind] or (kind == "month" and to == "week") or (kind == "quarter" and to in ("week", "month")):
        raise ValueError(f"to: a {kind} series can only go to a longer period, not to {to}")
    groups = list(params.get("group_by") or [])
    data = {v: numbers(T, v) for v in vals}
    step = 7 if to == "week" else 1
    rows = []
    for key, idx in group_index(T, groups).items():
        per = np.array([to_period(kind, o, to) for o in ords[idx]])
        order = np.argsort(ords[idx], kind="stable")
        buckets = {}
        for i in order:
            buckets.setdefault(int(per[i]), []).append(idx[i])
        span = range(min(buckets), max(buckets) + 1, step) if fill != "none" else sorted(buckets)
        out = []
        for p in span:
            ix = buckets.get(p)
            if ix is None:
                out.append([p, None, 0])
                continue
            agg = []
            for v in vals:
                x = data[v][ix]
                x = x[~np.isnan(x)]
                agg.append(float(len(x)) if fn == "count" else (None if not len(x) else float({"sum": np.sum, "mean": np.mean, "min": np.min, "max": np.max,
                                                                                              "last": lambda a: a[-1], "first": lambda a: a[0]}[fn](x))))
            out.append([p, agg, len(ix)])
        if fill != "none":  # empty periods: zero, previous or linear
            for k, v in enumerate(vals):
                ys = np.array([np.nan if r[1] is None or r[1][k] is None else r[1][k] for r in out])
                if fill == "zero":
                    ys = np.where(np.isnan(ys), 0.0, ys)
                elif fill == "previous":
                    for i in range(1, len(ys)):
                        if np.isnan(ys[i]):
                            ys[i] = ys[i - 1]
                elif fill == "linear":
                    ok = ~np.isnan(ys)
                    xs = np.arange(len(ys))
                    ys = np.interp(xs, xs[ok], ys[ok])
                for r, y in zip(out, ys):
                    r.append(None if np.isnan(y) else float(y))
            rows += [[*map(str, key), label(to, r[0]), *r[3:], r[2]] for r in out]
        else:
            rows += [[*map(str, key), label(to, r[0]), *r[1], r[2]] for r in out]
    return {"data": result([*[(g, STRING) for g in groups], (tcol, STRING), *[(v, NUMBER) for v in vals], ("rows", NUMBER)], rows)}
