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
"""viz.chart: charts of a table, drawn by the page.

Small multiples (line, step, area, bar, scatter) draw one chart per column;
the other types draw one chart of all shown columns (see TYPES). Types that
put the rows on a category axis (bars, parts of a whole, heatmap, pyramid,
waterfall) may have text on the x axis; the others need a numeric x.

The module only prepares the data: the x column and every numeric column,
thinned evenly to at most max_points rows (first and last row kept). Which
columns are shown right away is params.primary; the page can show any other
column on demand from the same result, without another run.

Dates (owner, 2026-12-23): a text x column that holds dates or periods
(2025-01-31, 31-1-2025, 20250131, 2025-03, 2025-Q1, 2025MM03) goes on a time
axis for every type that needs numbers; the rows are put in time order. `per`
makes one point per value of x or per day, week, month, quarter or year, with
`calc` saying how the rows of one point are put together. For a band or a
floating bar without low and high, `per` also adds the lowest and the highest
value of each point as <column>_min and <column>_max. A table with years and
quarters as rows beside its months shows one kind of period: the others are totals.

`moment` (owner, 2026-12-24): a column such as year. The chart shows the rows of one
moment, the last one or that of the time bar of the notebook; all rows go to the page.
`outline` = first draws the first moment as an outline (pyramid). names, colours, legend
and axis_start are read by the page only.
"""
import datetime as dt
import re

import numpy as np

from data_dates import parse
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import per_value, row_groups


def thin(n, max_points):
    """Row indices: all rows if n <= max_points, else max_points evenly spread."""
    if n <= max_points:
        return np.arange(n)
    return np.unique(np.round(np.linspace(0, n - 1, max_points)).astype(int))


# Types whose x is a category: text is fine. The others draw x on a number line.
TEXT_X = {"bar", "column", "stacked_bar", "floating_bar", "combo", "radar", "pie", "doughnut", "polar", "heatmap", "pyramid", "waterfall", "pictogram"}
SMALL = {"line", "step", "area", "bar", "scatter"}
TYPES = {"line", "step", "area", "scatter", "lines", "stacked_area", "band", "bubble"} | TEXT_X


PERIODS = ("day", "week", "month", "quarter", "year")
CALC = {"sum": np.sum, "mean": np.mean, "min": np.min, "max": np.max, "median": np.median}


def as_date(v):
    """parse() of data.dates, and the compact form 20250131 that many APIs write."""
    if isinstance(v, (float, np.floating)) and float(v).is_integer():
        v = int(v)
    s = str(v).strip()
    if re.fullmatch(r"(1[5-9]|20|21)\d{6}", s):
        try:
            d = dt.date(int(s[:4]), int(s[4:6]), int(s[6:]))
        except ValueError:
            return None
        return ("day", d, d)
    return parse(v)


def dates_of(values):
    """Every value as a period, None for an empty one; None when a value is no date."""
    out = per_value(lambda v: None if v is None or v == "" or v != v else as_date(v), values)
    filled = [v for v in values if not (v is None or v == "" or v != v)]
    return out if filled and sum(p is not None for p in out) == len(filled) else None


LENGTH = ("month", "quarter", "year")


def one_kind(dates, per=None):
    """The same dates with only one kind of period: a table of a statistics office has the year and
    the quarters as rows beside the months, and these are totals of the same figures. The kind of
    `per` when it is there, else the longest that fits in it, else the shortest. The rest becomes None."""
    kinds = [k for k in LENGTH if any(p and p[0] == k for p in dates)]
    years = {p[1].year for p in dates if p and p[0] == kinds[0]} if len(kinds) > 1 else set()
    if not any(p and p[0] in kinds[1:] and p[1].year in years for p in dates):
        return dates
    fits = [k for k in kinds if per in LENGTH and LENGTH.index(k) <= LENGTH.index(per)]
    keep = fits[-1] if fits else kinds[0]
    return [p if p and p[0] not in set(kinds) - {keep} else None for p in dates]


def period_text(p, per=None):
    """A period as text that sorts in time order: 2025, 2025-Q1, 2025-03, 2025-W05 or 2025-03-31."""
    kind, d = per or p[0], p[1]
    if kind == "year":
        return f"{d.year:04d}"
    if kind == "quarter":
        return f"{d.year:04d}-Q{(d.month - 1) // 3 + 1}"
    if kind == "month":
        return f"{d.year:04d}-{d.month:02d}"
    if kind == "week":
        y, w, _ = d.isocalendar()
        return f"{y:04d}-W{w:02d}"
    return d.isoformat()


def one_per(keys, cols, calc, spread):
    """One row per key, in the order of first appearance; empty values do not count."""
    groups = {k: rows for (k,), rows in row_groups([keys]) if k is not None}
    out = {n: [] for n in cols}
    for n in spread:
        out[f"{n}_min"], out[f"{n}_max"] = [], []
    for ii in groups.values():
        for n, v in cols.items():
            w = v[ii]
            w = w[~np.isnan(w)]
            out[n].append(float(len(w)) if calc == "count" else float(CALC[calc](w)) if len(w) else np.nan)
            if n in spread:
                out[f"{n}_min"].append(float(w.min()) if len(w) else np.nan)
                out[f"{n}_max"].append(float(w.max()) if len(w) else np.nan)
    return list(groups), {n: np.array(v, dtype=float) for n, v in out.items()}


def check_columns(kind, params, numeric, primary):
    """The columns a type reads, beyond primary: they must be numeric columns of the table."""
    need = []
    if kind == "floating_bar":
        if (not params.get("low") or not params.get("high")) and not params.get("per"):
            raise ValueError("a floating_bar chart needs low and high: the columns with the lower and the upper value")
        need += [c for c in (params.get("low"), params.get("high")) if c]
    if kind == "band":
        need += [c for c in (params.get("low"), params.get("high")) if c]
    if kind == "bubble":
        if not params.get("size"):
            raise ValueError("a bubble chart needs size: the column that sets the size of each dot")
        need.append(params["size"])
    if params.get("moment"):
        if kind in SMALL:
            raise ValueError(f"moment works with one picture of all columns, such as column, pyramid or pictogram; not with {kind}")
        if params.get("per"):
            raise ValueError("moment and per do not go together")
        if not primary:
            raise ValueError("with moment, name the columns to show in primary")
        if params["moment"] != params["x"]:
            need.append(params["moment"])
    need += list(params.get("y2") or []) + list(params.get("bars") or [])
    bad = [c for c in need if c not in numeric]
    if bad:
        raise ValueError(f"columns not in the table or not numeric: {bad}")
    if kind in ("pyramid",) and len(primary) not in (0, 2):
        raise ValueError("a pyramid chart shows two columns back to back (such as men and women): give two primary columns")


def simulate(params, ctx, inputs=None):
    if not inputs or "data" not in inputs:
        raise ValueError("Charts need a table as input")
    b = inputs["data"]
    x = params["x"]
    if x not in b.schema.names:
        raise ValueError(f"x column {x!r} is not in the table (columns: {b.schema.names[:12]}…)")
    numeric = [f.name for f in b.schema.fields if f.type == NUMBER]
    kind = params.get("type", "line")
    if kind not in TYPES:
        raise ValueError(f"type must be one of {', '.join(sorted(TYPES))}")
    per, calc = params.get("per"), params.get("calc") or "mean"
    x_num = x in numeric
    xs = np.asarray(b[x], dtype=float) if x_num else np.array([None if v is None else str(v) for v in np.asarray(b[x], dtype=object)], dtype=object)
    dates = None
    if per in PERIODS or (not x_num and kind not in TEXT_X):
        dates = dates_of(xs.tolist())
        if dates is None and per in PERIODS:
            raise ValueError(f"one point per {per} needs dates, and x column {x!r} holds something else (first value: {xs[0] if len(xs) else None!r})")
        if dates is None:
            raise ValueError(f"x column {x!r} must be numeric or a date for a {kind} chart, and it holds text (bars, parts of a whole, heatmap, pyramid and waterfall can have text on the x axis)")
    primary = list(params.get("primary") or [])
    unknown = [c for c in primary if c not in numeric]
    if unknown:
        raise ValueError(f"primary columns not in the table or not numeric: {unknown}")
    check_columns(kind, params, numeric, primary)
    cols = {n: np.asarray(b[n], dtype=float) for n in numeric if n != x}
    if dates is not None:
        dates = one_kind(dates, per)
    if dates is not None:  # in time order; rows without a date have no place on the axis
        order = sorted((i for i, p in enumerate(dates) if p is not None), key=lambda i: dates[i][1])
        finest = "day" if len({dates[i][0] for i in order}) > 1 else None
        xs = np.array([period_text(dates[i], per if per in PERIODS else finest) for i in order], dtype=object)
        cols = {n: v[order] for n, v in cols.items()}
        x_num = False
    if per:
        spread = [c for c in (primary or list(cols)[:1]) if c in cols] if kind in ("band", "floating_bar") and not (params.get("low") and params.get("high")) else []
        keys = [None if v is None or v != v else v for v in xs.tolist()]
        keys, cols = one_per(keys, cols, calc, spread)
        xs = np.array(keys, dtype=float if x_num else object)
        if x_num:  # a number line runs from low to high
            up = np.argsort(xs, kind="stable")
            xs, cols = xs[up], {n: v[up] for n, v in cols.items()}
    if params.get("moment") and len(xs) > 5000:  # thinning would take groups out of a moment
        raise ValueError(f"a chart with moment takes at most 5,000 rows, and this table has {len(xs):,}")
    idx = np.arange(len(xs)) if params.get("moment") else thin(len(xs), int(params["max_points"]))
    names = [x] + list(cols)
    cols = {n: v[idx] for n, v in cols.items()}
    cols[x] = xs[idx]
    titles, groups = {}, {}
    lab = inputs.get("labels")
    if lab is not None:
        if "name" not in lab.schema.names or "title" not in lab.schema.names:
            raise ValueError("the labels table needs columns name and title")
        titles = {str(n): str(t) for n, t in zip(lab["name"], lab["title"])}
        if "group" in lab.schema.names:
            groups = {str(n): str(g) for n, g in zip(lab["name"], lab["group"])}
    shown = names[1:]
    labels = Batch(Schema([Field("name", STRING), Field("title", STRING), Field("group", STRING)]),
                   {"name": np.array(shown, dtype=object), "title": np.array([titles.get(n, n) for n in shown], dtype=object),
                    "group": np.array([groups.get(n, "") for n in shown], dtype=object)})
    ctx.note(type=kind, primary=primary, columns=len(shown), points=int(len(idx)), **({"dates": True} if dates is not None else {}), rows_in=int(b.num_rows))
    fields = [Field(x, NUMBER if x_num else STRING)] + [Field(n, NUMBER) for n in names[1:]]
    return {"series": Batch(Schema(fields), {n: cols[n] for n in names}), "labels": labels}
