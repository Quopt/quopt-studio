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
"""
import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema


def thin(n, max_points):
    """Row indices: all rows if n <= max_points, else max_points evenly spread."""
    if n <= max_points:
        return np.arange(n)
    return np.unique(np.round(np.linspace(0, n - 1, max_points)).astype(int))


# Types whose x is a category: text is fine. The others draw x on a number line.
TEXT_X = {"bar", "column", "stacked_bar", "floating_bar", "combo", "radar", "pie", "doughnut", "polar", "heatmap", "pyramid", "waterfall"}
TYPES = {"line", "step", "area", "scatter", "lines", "stacked_area", "band", "bubble"} | TEXT_X


def check_columns(kind, params, numeric, primary):
    """The columns a type reads, beyond primary: they must be numeric columns of the table."""
    need = []
    if kind == "floating_bar":
        if not params.get("low") or not params.get("high"):
            raise ValueError("a floating_bar chart needs low and high: the columns with the lower and the upper value")
        need += [params["low"], params["high"]]
    if kind == "band":
        need += [c for c in (params.get("low"), params.get("high")) if c]
    if kind == "bubble":
        if not params.get("size"):
            raise ValueError("a bubble chart needs size: the column that sets the size of each dot")
        need.append(params["size"])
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
    if x not in numeric and kind not in TEXT_X:
        raise ValueError(f"x column {x!r} must be numeric for a {kind} chart (bars, parts of a whole, heatmap, pyramid and waterfall can have text on the x axis)")
    primary = list(params.get("primary") or [])
    unknown = [c for c in primary if c not in numeric]
    if unknown:
        raise ValueError(f"primary columns not in the table or not numeric: {unknown}")
    check_columns(kind, params, numeric, primary)
    idx = thin(b.num_rows, int(params["max_points"]))
    names = [x] + [c for c in numeric if c != x]
    cols = {n: np.asarray(b[n], dtype=float)[idx] for n in names if n != x}
    x_num = x in numeric
    cols[x] = np.asarray(b[x], dtype=float)[idx] if x_num else np.array([None if v is None else str(v) for v in np.asarray(b[x], dtype=object)[idx]], dtype=object)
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
    ctx.note(type=kind, primary=primary, columns=len(shown), points=int(len(idx)), rows_in=int(b.num_rows))
    fields = [Field(x, NUMBER if x_num else STRING)] + [Field(n, NUMBER) for n in names[1:]]
    return {"series": Batch(Schema(fields), {n: cols[n] for n in names}), "labels": labels}
