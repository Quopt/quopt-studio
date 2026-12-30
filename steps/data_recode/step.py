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
"""data.recode — map values to new values, or number ranges to classes.

Kind `transform`: batch in, batch out, no state between batches.

Rules are tried in order: first the `mapping` (value to value), then the
`ranges` (min <= value < max; an empty min or max is open). The first rule
that fits gives the new value. A value no rule fits keeps its own value
(`else` "keep"), becomes missing ("missing") or gets `else_value` ("value").
A missing value stays missing unless a mapping entry has an empty `from`.

The result goes into `into`, a new column, or replaces `column` when `into`
is empty. It is a number column when every value it can hold is a number,
else a text column (numbers then written as text, 3 not 3.0).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import per_value


def _num(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return None


def _text(v):
    if v is None:
        return None
    if isinstance(v, float):
        if math.isnan(v):
            return None
        return str(int(v)) if v.is_integer() and abs(v) < 2**53 else repr(v)
    return str(v)


def init(params, schema):
    col = params.get("column")
    if col not in schema:
        raise ValueError(f"column '{col}' does not exist. Columns: {schema.names}")
    src = schema[col].type
    mapping = params.get("mapping") or []
    ranges = params.get("ranges") or []
    other = params.get("else", "keep")
    if other not in ("keep", "missing", "value"):
        raise ValueError("else must be 'keep', 'missing' or 'value'")
    if not mapping and not ranges:
        raise ValueError("give at least one rule: a mapping (value to value) or a range (from, to) with its class")
    if ranges and src != NUMBER:
        raise ValueError(f"ranges need a number column; '{col}' holds text. Use a mapping, or change its type first (Change column types)")
    for i, r in enumerate(ranges):
        lo, hi = r.get("min"), r.get("max")
        if lo is None and hi is None:
            raise ValueError(f"ranges[{i}]: give a min, a max or both")
        if lo is not None and hi is not None and not lo < hi:
            raise ValueError(f"ranges[{i}]: min {lo} must be below max {hi}")
    targets = [m.get("to") for m in mapping] + [r.get("to") for r in ranges]
    if other == "value":
        if params.get("else_value") is None:
            raise ValueError("else is 'value': give else_value, the value for everything no rule fits")
        targets.append(params["else_value"])
    numeric = all(t is None or _num(t) is not None for t in targets) and (other != "keep" or src == NUMBER)
    out_type = NUMBER if numeric else STRING
    into = (params.get("into") or "").strip() or col
    if into != col and into in schema:
        raise ValueError(f"a column '{into}' exists already; choose another name for the result, or leave 'into' empty to replace '{col}'")
    fields = [Field(f.name, out_type) if f.name == col and into == col else f for f in schema.fields]
    if into != col:
        fields.append(Field(into, out_type))
    conv = (lambda v: np.nan if v is None else _num(v)) if numeric else _text
    exact = {}
    missing_to = ("none",)
    for m in mapping:
        f = m.get("from")
        if f is None or (isinstance(f, str) and f == ""):
            missing_to = ("to", conv(m.get("to")))
            continue
        key = _num(f) if src == NUMBER else _text(f)
        if key is None:
            raise ValueError(f"mapping: '{f}' is not a number, and '{col}' is a number column")
        exact.setdefault(key, conv(m.get("to")))
    rules = [((-math.inf if r.get("min") is None else float(r["min"])), (math.inf if r.get("max") is None else float(r["max"])), conv(r.get("to"))) for r in ranges]
    return {"col": col, "into": into, "src": src, "exact": exact, "rules": rules, "else": other,
            "else_value": conv(params.get("else_value")) if other == "value" else None,
            "missing_to": missing_to, "conv": conv, "numeric": numeric, "schema": Schema(fields)}


def output_schema(state):
    return state["schema"]


def _numbers(state, a):
    """Numbers to numbers: a mask per rule, the rule that goes first written last."""
    out = a.astype(float) if state["else"] == "keep" else np.full(len(a), state["else_value"] if state["else"] == "value" else np.nan, dtype=float)
    for lo, hi, to in reversed(state["rules"]):
        out[(a >= lo) & (a < hi)] = to
    for key, to in state["exact"].items():
        out[a == key] = to
    out[np.isnan(a)] = state["missing_to"][1] if state["missing_to"][0] == "to" else np.nan
    return out


def _one(state, v):
    present = not (v is None or (isinstance(v, float) and math.isnan(v)))
    if not present:
        return state["missing_to"][1] if state["missing_to"][0] == "to" else (np.nan if state["numeric"] else None)
    key = float(v) if state["src"] == NUMBER else _text(v)
    if key in state["exact"]:
        return state["exact"][key]
    if state["src"] == NUMBER:
        for lo, hi, to in state["rules"]:
            if lo <= key < hi:
                return to
    if state["else"] == "missing":
        return np.nan if state["numeric"] else None
    if state["else"] == "value":
        return state["else_value"]
    return state["conv"](v)


def apply(state, batch):
    a = batch[state["col"]]
    if state["numeric"] and state["src"] == NUMBER:
        arr = _numbers(state, a)
    else:
        arr = np.array(per_value(lambda v: _one(state, v), a), dtype=float if state["numeric"] else object)
    cols = {n: batch[n] for n in batch.schema.names}
    cols[state["into"]] = arr
    return Batch(state["schema"], cols)
