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
"""Shared helpers of the JSON sources (io.json_source, io.odata_source, A19):
read a file whole, find the list of records, flatten nested objects into
columns, and type each column."""
import json
import math

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

MAX_COLUMNS = 500
LIST_KEYS = ("value", "data", "results", "items", "records", "rows", "features", "objects", "hits")


def read_text(ctx, path):
    f = ctx.open_file(path)
    data = b""
    while True:  # read in blocks: some file objects return at most one block per read
        more = f.read(1 << 20)
        if not more:
            break
        data += more
    close = getattr(f, "close", None)
    if close:
        close()
    return data.decode("utf-8-sig", errors="replace")


def parse(text):
    """A JSON document, or JSON lines (one object per line)."""
    s = text.strip()
    if not s:
        raise ValueError("the file is empty")
    try:
        return json.loads(s)
    except json.JSONDecodeError as e:
        lines = [ln for ln in s.splitlines() if ln.strip()]
        if len(lines) > 1:
            try:
                return [json.loads(ln) for ln in lines]
            except json.JSONDecodeError:
                pass
        raise ValueError(f"this is no valid JSON (line {e.lineno}, column {e.colno}: {e.msg})") from None


def records_at(doc, path):
    """The list of records: at the dotted path, or found (a top-level list, or the one list under a usual key)."""
    if path:
        cur = doc
        for part in path.split("."):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            elif isinstance(cur, list) and part.isdigit() and int(part) < len(cur):
                cur = cur[int(part)]
            else:
                keys = ", ".join(list(cur)[:12]) if isinstance(cur, dict) else type(cur).__name__
                raise ValueError(f"record path: '{part}' is not in the JSON there (it holds: {keys})")
        doc = cur
    else:
        for _ in range(3):  # {"d": {"results": [...]}} (OData v2) needs two steps
            if isinstance(doc, list):
                break
            if isinstance(doc, dict):
                hit = next((doc[k] for k in LIST_KEYS if isinstance(doc.get(k), list)), None)
                if hit is None:
                    lists = [v for v in doc.values() if isinstance(v, list)]
                    dicts = [v for v in doc.values() if isinstance(v, dict)]
                    hit = lists[0] if len(lists) == 1 else (dicts[0] if len(dicts) == 1 and not lists else None)
                if hit is None:
                    break
                doc = hit
    if isinstance(doc, dict):
        doc = [doc]
    if not isinstance(doc, list):
        raise ValueError("record path: the JSON there is no list of records; give the path to the list, for example data.items")
    return doc


def flatten(rec, flat=True, prefix="", depth=0, out=None):
    out = {} if out is None else out
    if not isinstance(rec, dict):
        out[prefix or "value"] = rec
        return out
    for k, v in rec.items():
        name = f"{prefix}.{k}" if prefix else str(k)
        if isinstance(v, dict) and flat and depth < 5:
            flatten(v, flat, name, depth + 1, out)
        elif isinstance(v, list) and all(not isinstance(x, (dict, list)) for x in v):
            out[name] = "; ".join("" if x is None else str(x) for x in v)
        elif isinstance(v, (dict, list)):
            out[name] = json.dumps(v, ensure_ascii=False)
        else:
            out[name] = v
    return out


def to_batch(rows, drop=lambda k: False):
    names = []
    seen = set()
    for r in rows:
        for k in r:
            if k not in seen and not drop(k):
                seen.add(k)
                names.append(k)
    if len(names) > MAX_COLUMNS:
        raise ValueError(f"the records have {len(names)} different fields; give a record path deeper in the JSON, or turn flatten off")
    fields, cols = [], {}
    import numpy as np
    for n in names:
        vals = [r.get(n) for r in rows]
        num = all(v is None or (isinstance(v, (int, float)) and not isinstance(v, bool)) for v in vals) and any(v is not None for v in vals)
        if num:
            fields.append(Field(n, NUMBER))
            cols[n] = np.array([math.nan if v is None else float(v) for v in vals], dtype=float)
        else:
            fields.append(Field(n, STRING))
            cols[n] = np.array([None if v is None else (("true" if v else "false") if isinstance(v, bool) else str(v)) for v in vals], dtype=object)
    return Batch(Schema(fields), cols)
