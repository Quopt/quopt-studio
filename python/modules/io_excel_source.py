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
"""io.excel_source — read one sheet of an Excel workbook (.xlsx) (kind `source`).

An .xlsx file is a zip archive, so it cannot be read in blocks like a CSV
file: the sheet is read whole (an Excel sheet holds at most about a million
rows) and then passed on in batches of `batch_rows` rows. The reader is our
own (qstudio.xlsx, standard library only), so it runs in the browser
without an extra package.

The header is row `header_row` (1 = the first row); rows above it are
skipped, as are fully empty rows. A column is "number" when every non-empty
value is a number, otherwise "text": numbers in a text column become text
without a trailing ".0". Dates become ISO text (2024-03-31). Values listed in
`missing_values` and empty cells become missing. Empty header cells get the
name column_<n>; repeated names get a suffix (_2, _3).
"""
import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from qstudio.xlsx import read_sheet


def _as_text(v):
    if v is None:
        return None
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 1e15 else repr(v)
    return str(v)


def _names(cells):
    out, seen = [], {}
    for j, c in enumerate(cells):
        n = _as_text(c)
        n = n.strip() if n else ""
        n = n or f"column_{j + 1}"
        k = seen.get(n, 0)
        seen[n] = k + 1
        out.append(n if k == 0 else f"{n}_{k + 1}")
    return out


def scan(params, ctx):
    f = ctx.open_file(params["path"])
    data = f.read()
    close = getattr(f, "close", None)
    if close:
        close()
    rows = read_sheet(data, params.get("sheet", ""))
    h = int(params.get("header_row", 1)) - 1
    if h >= len(rows):
        raise ValueError(f"the sheet has {len(rows)} rows, so row {h + 1} cannot be the header")
    header = _names(rows[h])
    body = [r for r in rows[h + 1:] if any(v is not None and v != "" for v in r)]
    missing = {float(m) for m in params.get("missing_values", [])}
    wanted = params.get("columns") or header
    unknown = [c for c in wanted if c not in header]
    if unknown:
        raise ValueError(f"columns not in the sheet: {unknown}. Columns: {header}")
    fields, cols = [], {}
    for n in wanted:
        j = header.index(n)
        vals = [r[j] if j < len(r) else None for r in body]
        vals = [None if v == "" or (isinstance(v, float) and v in missing) else v for v in vals]
        present = [v for v in vals if v is not None]
        if present and all(isinstance(v, float) for v in present):
            fields.append(Field(n, NUMBER))
            cols[n] = np.array([np.nan if v is None else v for v in vals], dtype=float)
        else:
            fields.append(Field(n, STRING))
            cols[n] = np.array([_as_text(v) for v in vals], dtype=object)
    schema = Schema(fields)
    size = max(1, int(params.get("batch_rows", 50000)))

    def batches():
        total = len(body)
        for start in range(0, max(total, 1), size):
            end = min(total, start + size)
            ctx.report(bytes_done=len(data) if end >= total else int(len(data) * end / max(total, 1)), bytes_total=len(data), rows=end)
            yield Batch(schema, {n: cols[n][start:end] for n in wanted})

    return schema, batches()
