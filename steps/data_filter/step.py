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
"""data.filter — keep rows that meet all conditions, and optionally fewer columns.

Kind `transform`: batch in, batch out, no state between batches.

Conditions are structured, not free SQL (decision for SPEC-002 §6): easy to
validate, to show in an editor and for an LLM to fill in. All conditions
must hold (AND). A missing value never satisfies a comparison, also not
`!=`; use `is_missing` / `not_missing` to test for it.
"""
import operator

import numpy as np

from qstudio.table import NUMBER

COMPARE = {"==", "!=", "<", "<=", ">", ">="}
OPS = {"==": operator.eq, "!=": operator.ne, "<": operator.lt, "<=": operator.le, ">": operator.gt, ">=": operator.ge}
SETS = {"in", "not_in"}
MISSING = {"is_missing", "not_missing"}


def init(params, schema):
    conds = []
    for i, c in enumerate(params["where"]):
        col, op = c["column"], c["op"]
        if col not in schema:
            raise ValueError(f"where[{i}]: column '{col}' does not exist. Columns: {schema.names}")
        t = schema[col].type
        if op in MISSING:
            if "value" in c:
                raise ValueError(f"where[{i}]: '{op}' takes no value")
        else:
            if "value" not in c:
                raise ValueError(f"where[{i}]: '{op}' needs a value")
            v = c["value"]
            vals = v if op in SETS else [v]
            if op in SETS and not isinstance(v, list):
                raise ValueError(f"where[{i}]: '{op}' needs a list as value")
            for x in vals:
                ok = isinstance(x, (int, float)) and not isinstance(x, bool) if t == NUMBER else isinstance(x, str)
                if not ok:
                    raise ValueError(f"where[{i}]: column '{col}' is a {t}, value {x!r} does not match")
            if t != NUMBER and op in {"<", "<=", ">", ">="}:
                raise ValueError(f"where[{i}]: '{op}' only works on number columns")
        conds.append((col, op, c.get("value"), t))
    keep = params["columns"] or schema.names
    unknown = [k for k in keep if k not in schema]
    if unknown:
        raise ValueError(f"columns do not exist: {unknown}. Columns: {schema.names}")
    return {"conds": conds, "keep": list(keep), "schema": schema.select(keep)}


def output_schema(state):
    return state["schema"]


def _mask(a, op, v, t):
    if t == NUMBER:
        present = ~np.isnan(a)
    else:
        present = np.array([x is not None for x in a], dtype=bool)
    if op == "is_missing":
        return ~present
    if op == "not_missing":
        return present
    if op in SETS:
        m = np.isin(a, np.array(v, dtype=float if t == NUMBER else object))
        return present & (m if op == "in" else ~m)
    # Only the requested comparison is evaluated: a text column with missing
    # values (None) cannot be ordered against a string (fixed in 1.0.1).
    with np.errstate(invalid="ignore"):
        m = OPS[op](a, v)
    return present & np.asarray(m, dtype=bool)


def apply(state, batch):
    mask = np.ones(batch.num_rows, dtype=bool)
    for col, op, v, t in state["conds"]:
        mask &= _mask(batch[col], op, v, t)
    return batch.filter(mask).select(state["keep"])
