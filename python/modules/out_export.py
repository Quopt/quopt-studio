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
"""out.export — write a table as a file to download: Excel (.xlsx) or CSV (kind `blocks`).

The table is read in blocks; the file is the only thing that is kept (an
Excel sheet holds 1,048,575 rows below its header). The step passes on
the file: its name, type, size and the bytes in base64, in one row or, for a
large file, in one row per 24 MB. The page shows it as a download button; nothing leaves the browser.

Excel files are written by our own writer (qstudio.xlsx, standard library
only): a bold header row that stays in view, numbers as numbers, text as
text, missing values as empty cells. CSV files are UTF-8 with a byte-order
mark, so Excel opens accented letters correctly, and missing values as empty
fields. The same table always gives the same bytes.
"""
import base64
import csv
import io
import math
import re

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from qstudio.xlsx import Workbook

PIECE = 24 << 20  # bytes of the file per row of the result; a multiple of 3, so that the base64 texts join
MIME = {"xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "csv": "text/csv"}


def _cells(T):
    cols = []
    for f in T.schema.fields:
        a = T[f.name]
        if f.type == NUMBER:
            cols.append([None if (v is None or math.isnan(v)) else (int(v) if float(v).is_integer() and abs(v) < 1e15 else float(v)) for v in np.asarray(a, dtype=float).tolist()])
        else:
            cols.append([None if v is None else str(v) for v in a])
    return [list(r) for r in zip(*cols)] if cols else []


def _filename(name, fmt):
    n = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "_", str(name or "export")).strip(" .") or "export"
    n = re.sub(r"\.(xlsx|csv)$", "", n, flags=re.I)
    return f"{n[:100]}.{fmt}"


async def run(params, ctx, inputs):
    T = inputs.get("data")
    if T is None:
        raise ValueError("Export needs a table as input")
    fmt = params.get("format", "xlsx")
    if fmt not in MIME:
        raise ValueError("format must be 'xlsx' or 'csv'")
    cols, n = list(T.schema.names), 0
    pieces = ctx.store.keep(Schema([Field("base64", STRING)]))  # the file, PIECE bytes a row
    size, wait = 0, []

    def put(data, end=False):
        nonlocal size, wait
        size += len(data)
        wait.append(data)
        if end or sum(map(len, wait)) >= PIECE:
            data = b"".join(wait)
            cuts = range(0, max(len(data), 1) if not pieces.num_rows else len(data), PIECE)
            for i in cuts:
                part = data[i:i + PIECE]
                if len(part) < PIECE and not end:
                    wait = [part]
                    return
                pieces.add(Batch(pieces.schema, {"base64": np.array([base64.b64encode(part).decode("ascii")], dtype=object)}))
            wait = []

    if fmt == "xlsx":
        src = [s for s in (params.get("sources") or []) if isinstance(s, dict) and s.get("title")]
        book = Workbook([params.get("sheet") or "Data", *(["Sources"] if src else [])])
        book.sheet(cols)
        async for b in T:
            for s in _parts(b):
                book.add(_cells(s))
            n += b.num_rows
        if src:  # CC BY and similar licences: the file names its sources (A28)
            book.sheet(["data set", "licence", "attribution", "source", "terms"])
            book.add([[s.get("title", ""), s.get("licence", ""), s.get("attribution", ""), s.get("source", ""), s.get("terms", "")] for s in src])
        put(book.finish(), end=True)
    else:
        def lines(rows):
            out = io.StringIO()
            csv.writer(out, delimiter=params.get("delimiter", ","), lineterminator="\r\n").writerows(rows)
            return out.getvalue()

        put(("\ufeff" + lines([cols])).encode("utf-8"))
        async for b in T:
            for s in _parts(b):
                put(lines([["" if v is None else v for v in r] for r in _cells(s)]).encode("utf-8"))
            n += b.num_rows
        put(b"", end=True)
    name = _filename(params.get("filename"), fmt)
    ctx.note(file=name, bytes=size, rows=n, columns=len(cols))
    schema = Schema([Field("name", STRING), Field("mime", STRING), Field("bytes", NUMBER), Field("rows", NUMBER), Field("base64", STRING)])

    def same(b):
        k = b.num_rows
        return Batch(schema, {"name": np.full(k, name, dtype=object), "mime": np.full(k, MIME[fmt], dtype=object), "bytes": np.full(k, float(size)), "rows": np.full(k, float(n)), "base64": b["base64"]})

    return {"file": pieces.map(schema, lambda: same)}


def _parts(b):
    for i in range(0, b.num_rows, 1 << 15):
        yield Batch(b.schema, {k: a[i:i + (1 << 15)] for k, a in b.columns.items()})
