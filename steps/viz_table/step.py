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
"""viz.table — a formatted table for the notebook and reports.

Kind `combine` with one input: the table is read whole, at most `max_rows`
rows are shown (default 200).

`columns` picks and orders the columns (empty: all). `formats` sets, per
column, the decimals, a thousands separator, a percent sign (for a share,
0.25 becomes 25.0 %) and a unit, which goes into the header ("income (k€)"),
not into every cell. `totals` adds a Total row with the sum of every number
column. `highlight` rules mark cells (column, comparison, value, label):
the `highlights` output lists every marked cell with its label, so a screen
reader and a report read why a cell stands out, not only a colour.
The `table` output holds text, ready to show; numbers are right-aligned by
the app because their column is marked in `align`.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

OPS = {">": lambda a, b: a > b, ">=": lambda a, b: a >= b, "<": lambda a, b: a < b, "<=": lambda a, b: a <= b,
       "==": lambda a, b: a == b, "!=": lambda a, b: a != b}


def fmt_number(v, f):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return ""
    x = float(v) * (100 if f.get("percent") else 1)
    d = f.get("decimals")
    if d is None:
        s = repr(round(x, 6)) if not float(x).is_integer() else str(int(x))
        if f.get("thousands", True) and "e" not in s:
            sign, body = ("-", s[1:]) if s.startswith("-") else ("", s)
            whole, _, frac = body.partition(".")
            s = sign + f"{int(whole):,}" + (f".{frac}" if frac else "")
    else:
        s = f"{x:,.{int(d)}f}" if f.get("thousands", True) else f"{x:.{int(d)}f}"
    return s + (" %" if f.get("percent") else "")


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("viz.table needs an input table")
    T = inputs["data"]
    cols = params.get("columns") or T.schema.names
    for c in cols:
        if c not in T.schema:
            raise ValueError(f"column '{c}' does not exist. Columns: {T.schema.names}")
    fm = {}
    for i, f in enumerate(params.get("formats") or []):
        if f.get("column") not in T.schema:
            raise ValueError(f"formats[{i}]: column '{f.get('column')}' does not exist. Columns: {T.schema.names}")
        fm[f["column"]] = f
    rules = params.get("highlight") or []
    for i, h in enumerate(rules):
        if h.get("column") not in T.schema:
            raise ValueError(f"highlight[{i}]: column '{h.get('column')}' does not exist")
        if h.get("op") not in OPS:
            raise ValueError(f"highlight[{i}]: op must be one of {' '.join(OPS)}")
    n = min(T.num_rows, int(params.get("max_rows", 200)))
    header = {c: f"{c} ({fm[c]['unit']})" if fm.get(c, {}).get("unit") else c for c in cols}
    if len(set(header.values())) < len(header):
        raise ValueError("two columns would get the same header")
    num = {c: T.schema[c].type == NUMBER for c in cols}
    out = {}
    for c in cols:
        a = T[c][:n].tolist()
        out[header[c]] = [fmt_number(v, fm.get(c, {})) if num[c] else ("" if v is None else str(v)) for v in a]
    marks = []
    for h in rules:
        c, op, ref = h["column"], OPS[h["op"]], h.get("value")
        for i, v in enumerate(T[c][:n].tolist()):
            if v is None or (isinstance(v, float) and math.isnan(v)):
                continue
            try:
                hit = op(float(v), float(ref)) if num[c] else op(str(v), str(ref))
            except (TypeError, ValueError):
                hit = False
            if hit:
                marks.append([i + 1, header[c], out[header[c]][i], h.get("label") or f"{c} {h['op']} {ref}"])
    if params.get("totals", False) and n:
        first_text = next((c for c in cols if not num[c]), None)
        for c in cols:
            if num[c]:
                out[header[c]].append(fmt_number(float(np.nansum(T[c])), fm.get(c, {})) if not fm.get(c, {}).get("percent") else "")
            else:
                out[header[c]].append("Total" if c == first_text else "")
    fields = [Field(header[c], STRING) for c in cols]
    table = Batch(Schema(fields), {k: np.array(v, dtype=object) for k, v in out.items()})
    hl = Batch.from_rows(Schema([Field("row", NUMBER), Field("column", STRING), Field("value", STRING), Field("why", STRING)]), marks)
    align = Batch.from_rows(Schema([Field("column", STRING), Field("align", STRING)]), [[header[c], "right" if num[c] else "left"] for c in cols])
    return {"table": table, "highlights": hl, "align": align}
