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
"""data.cast — change the type of columns: text to numbers or dates, and back.

Kind `transform`: batch in, batch out, no state between batches.

- to number: text such as "1,234.5" (decimal ".") or "1.234,5" (decimal
  ",") becomes 1234.5; spaces and the thousands separator are ignored.
- to text: 3.0 becomes "3", 0.25 stays "0.25".
- to date: text read with `date_format` (Python strptime codes: %d-%m-%Y),
  or ISO 8601 (2024-01-31) and 20240131 when no format is given; a number
  such as 20240131 is read as yyyymmdd. The result is ISO 8601 text, so
  dates sort and compare correctly.
A value that cannot be converted becomes missing (`on_failure` "missing")
or stops the run with the row and the value ("error").
"""
import math
import re
from datetime import datetime

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import per_value

TO = ("number", "text", "date")

def init(params, schema):
    cols = params.get("columns") or []
    if not cols:
        raise ValueError("name at least one column to convert")
    for c in cols:
        if c not in schema:
            raise ValueError(f"column '{c}' does not exist. Columns: {schema.names}")
    to = params.get("to", "number")
    if to not in TO:
        raise ValueError(f"to must be one of {', '.join(TO)}")
    dec = params.get("decimal", ".")
    if dec not in (".", ","):
        raise ValueError("decimal must be '.' or ','")
    fail = params.get("on_failure", "missing")
    if fail not in ("missing", "error"):
        raise ValueError("on_failure must be 'missing' or 'error'")
    fmt = (params.get("date_format") or "").strip()
    if fmt and "%" not in fmt:
        raise ValueError("date_format uses codes such as %d-%m-%Y (day-month-year) or %Y%m%d")
    typ = NUMBER if to == "number" else STRING
    fields = [Field(f.name, typ) if f.name in cols else f for f in schema.fields]
    return {"cols": cols, "to": to, "dec": dec, "fail": fail, "fmt": fmt, "schema": Schema(fields), "in": schema, "seen": 0}

def output_schema(state):
    return state["schema"]

def _to_number(v, dec):
    if isinstance(v, (int, float)):
        return float(v)
    s = re.sub(r"[\s\u00a0']", "", str(v))
    if s == "":
        return math.nan
    s = s.replace(".", "").replace(",", ".") if dec == "," else s.replace(",", "")
    return float(s)  # ValueError when it is no number

def _to_text(v):
    if isinstance(v, float):
        if math.isnan(v):
            return None
        return str(int(v)) if v.is_integer() and abs(v) < 2**53 else repr(v)
    return str(v)

def _to_date(v, fmt):
    if isinstance(v, float):
        if v != int(v):
            raise ValueError("not a whole number")
        v = str(int(v))
    s = str(v).strip()
    if s == "":
        return None
    for f in ([fmt] if fmt else ["%Y-%m-%d", "%Y%m%d", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S"]):
        try:
            d = datetime.strptime(s, f)
            return d.strftime("%Y-%m-%d") if d.hour == d.minute == d.second == 0 else d.strftime("%Y-%m-%dT%H:%M:%S")
        except ValueError:
            continue
    raise ValueError(f"does not match {fmt or 'ISO 8601 (2024-01-31) or yyyymmdd'}")

def _convert(state, v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    try:
        if state["to"] == "number":
            return _to_number(v, state["dec"])
        return _to_text(v) if state["to"] == "text" else _to_date(v, state["fmt"])
    except (ValueError, OverflowError) as e:
        if state["fail"] == "error":
            raise _Failed(v, e) from None
        return None


class _Failed(Exception):
    """The first value that cannot be converted, and why."""


def apply(state, batch):
    cols = {n: batch[n] for n in batch.schema.names}
    for c in state["cols"]:
        if state["to"] == "number" and batch[c].dtype == float:
            cols[c] = batch[c].copy()
            continue
        try:
            out = per_value(lambda v: _convert(state, v), batch[c])
        except _Failed as f:
            v, e = f.args
            i = batch[c].tolist().index(v)
            raise ValueError(f"'{c}', row {state['seen'] + i + 1}: '{v}' cannot become a {state['to']} ({e}). Set on_failure to missing to make such values missing") from None
        cols[c] = np.array(out, dtype=float if state["to"] == "number" else object)
    state["seen"] += batch.num_rows
    return Batch(state["schema"], cols)
