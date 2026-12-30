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
"""viz.dashboard — a page of charts and tables from the pipeline's results,
with filters a reader can use.

Kind combine, no inputs. The page draws the dashboard from the run's results
(the step pane, the notebook, and a file to download); this step checks the
parameters and returns the layout (which item goes where) and the filters as
tables, so the assistant and the notebook can read what the dashboard shows.
Layout: a grid of 1 to 3 columns; an item can span several columns. The
first item is the overview; details follow (Shneiderman 1996).
"""
from qstudio.table import NUMBER, STRING
from stats_common import result


def combine(params, ctx, inputs=None):
    cols = int(params.get("columns", 2))
    if not 1 <= cols <= 3:
        raise ValueError("columns: 1, 2 or 3")
    items = list(params.get("items") or [])
    if not items:
        raise ValueError("items: choose at least one step result to show")
    if len(items) > 12:
        raise ValueError("items: at most 12 on one dashboard; a dashboard with more is hard to read, make a second one")
    rows, r, c = [], 1, 1
    for k, it in enumerate(items, 1):
        st = str(it.get("step") or "").strip()
        if not st:
            raise ValueError(f"item {k}: name the step whose result it shows")
        w = int(it.get("width") or 1)
        if not 1 <= w <= cols:
            raise ValueError(f"item {k}: width from 1 to {cols} columns")
        if c + w - 1 > cols:
            r, c = r + 1, 1
        rows.append([k, st, it.get("output") or "", it.get("caption") or "", r, c, w])
        c += w
        if c > cols:
            r, c = r + 1, 1
    filt = [[f] for f in (params.get("filters") or [])]
    return {"layout": result([("item", NUMBER), ("step", STRING), ("output", STRING), ("caption", STRING), ("row", NUMBER), ("column", NUMBER), ("width", NUMBER)], rows),
            "filters": result([("column", STRING)], filt)}
