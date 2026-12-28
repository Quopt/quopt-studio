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

The sheet is read row by row (an Excel sheet holds at most about a million
rows); its rows go into the storage of the run, because the type of a column
is only known at the end, and are passed on in batches of at most
`batch_rows` rows. The texts of the workbook stay in memory once each, as
Excel stores them. The reader is our
own (qstudio.xlsx, standard library only), so it runs in the browser
without an extra package.

The header is row `header_row` (1 = the first row); rows above it are
skipped, as are fully empty rows. A column is "number" when every non-empty
value is a number, otherwise "text": numbers in a text column become text
without a trailing ".0". Dates become ISO text (2024-03-31). Values listed in
`missing_values` and empty cells become missing. Empty header cells get the
name column_<n>; repeated names get a suffix (_2, _3).
"""
from qstudio.table import NUMBER, STRING, Field, Schema
from qstudio.xlsx import iter_sheet
from source_common import Parts, blocks, in_parts, once, opened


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
    header, body, size = once(ctx, "excel", [params["path"], params.get("sheet", ""), params.get("header_row", 1), params.get("missing_values", [])], lambda store: _read(params, ctx, store))
    wanted = params.get("columns") or header
    unknown = [c for c in wanted if c not in header]
    if unknown:
        raise ValueError(f"columns not in the sheet: {unknown}. Columns: {header}")
    place = {n: str(header.index(n)) for n in wanted}
    schema = Schema([Field(n, NUMBER if body.kinds.get(j) else STRING) for n, j in place.items()])
    return schema, blocks(ctx, body, schema, max(1, int(params.get("batch_rows", 50000))), size, place)


def _read(params, ctx, store):
    """(the names of the columns, the rows below them with the columns numbered, the size of the file)"""
    f, size = opened(ctx, params["path"])
    h = int(params.get("header_row", 1)) - 1
    header, first, body, width, n = None, [], Parts(store, _as_text), 0, 0
    missing = {float(m) for m in params.get("missing_values", [])}

    def clean(v):
        return None if v == "" or (missing and isinstance(v, float) and v in missing) else v

    for part in in_parts(iter_sheet(f, params.get("sheet", ""))):
        n += len(part)
        width = max(width, *map(len, part))
        if header is None:
            first += part
            if n <= h:
                continue
            header, part, first = first[h], first[h + 1:], []
        rows = [[clean(v) for v in r] + [None] * (width - len(r)) for r in part if any(v is not None and v != "" for v in r)]
        if rows:
            body.add_rows(list(map(str, range(width))), rows)
        ctx.report(rows=body.num_rows)
    f.close()
    if header is None:
        raise ValueError(f"the sheet has {n} rows, so row {h + 1} cannot be the header")
    return _names(header + [None] * (width - len(header))), body, size
