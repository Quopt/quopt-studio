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
"""out.export — write a table as a file to download: Excel (.xlsx) or CSV (kind `combine`).

The table is read whole (at most 1,000,000 rows, pipeline.SIM_INPUT_ROWS;
an Excel sheet holds 1,048,575 rows below its header). The step passes on
one row with the file: its name, type, size and the bytes in base64. The
page shows it as a download button; nothing leaves the browser.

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
from qstudio.xlsx import write_workbook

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


def combine(params, ctx, inputs):
    T = inputs.get("data")
    if T is None:
        raise ValueError("Export needs a table as input")
    fmt = params.get("format", "xlsx")
    if fmt not in MIME:
        raise ValueError("format must be 'xlsx' or 'csv'")
    rows = _cells(T)
    cols = list(T.schema.names)
    if fmt == "xlsx":
        sheets = [(params.get("sheet") or "Data", cols, rows)]
        src = [s for s in (params.get("sources") or []) if isinstance(s, dict) and s.get("title")]
        if src:  # CC BY and similar licences: the file names its sources (A28)
            sheets.append(("Sources", ["data set", "licence", "attribution", "source", "terms"],
                           [[s.get("title", ""), s.get("licence", ""), s.get("attribution", ""), s.get("source", ""), s.get("terms", "")] for s in src]))
        data = write_workbook(sheets)
    else:
        out = io.StringIO()
        w = csv.writer(out, delimiter=params.get("delimiter", ","), lineterminator="\r\n")
        w.writerow(cols)
        for r in rows:
            w.writerow(["" if v is None else v for v in r])
        data = ("\ufeff" + out.getvalue()).encode("utf-8")
    name = _filename(params.get("filename"), fmt)
    ctx.note(file=name, bytes=len(data), rows=int(T.num_rows), columns=len(cols))
    schema = Schema([Field("name", STRING), Field("mime", STRING), Field("bytes", NUMBER), Field("rows", NUMBER), Field("base64", STRING)])
    return {"file": Batch(schema, {"name": np.array([name], dtype=object), "mime": np.array([MIME[fmt]], dtype=object),
                                   "bytes": np.array([float(len(data))]), "rows": np.array([float(T.num_rows)]),
                                   "base64": np.array([base64.b64encode(data).decode("ascii")], dtype=object)})}
