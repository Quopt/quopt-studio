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
"""data.select — keep, drop, rename and reorder columns.

Kind `transform`: batch in, batch out, no state between batches.

`columns` lists columns in the order they should appear. Each entry keeps the
column (default) or drops it (`keep: false`) and may give it a new name.
Columns that are not listed follow in their original order when `others` is
"keep" (the default), or are left out when it is "drop". Two columns may not
end up with the same name.
"""
from qstudio.table import Batch, Field, Schema


def init(params, schema):
    entries = params.get("columns") or []
    others = params.get("others", "keep")
    if others not in ("keep", "drop"):
        raise ValueError("others must be 'keep' or 'drop'")
    seen, order, names = set(), [], {}
    for i, e in enumerate(entries):
        col = e.get("column")
        if col not in schema:
            raise ValueError(f"columns[{i}]: column '{col}' does not exist. Columns: {schema.names}")
        if col in seen:
            raise ValueError(f"columns[{i}]: column '{col}' is listed twice")
        seen.add(col)
        if e.get("keep", True):
            new = (e.get("rename") or "").strip() or col
            order.append(col)
            names[col] = new
    if others == "keep":
        for col in schema.names:
            if col not in seen:
                order.append(col)
                names[col] = col
    if not order:
        raise ValueError("no columns left: keep at least one column")
    out = [names[c] for c in order]
    dup = sorted({n for n in out if out.count(n) > 1})
    if dup:
        raise ValueError(f"two columns would be called {dup[0]!r}; choose another name")
    fields = [Field(names[c], schema[c].type) for c in order]
    return {"order": order, "names": names, "schema": Schema(fields)}


def output_schema(state):
    return state["schema"]


def apply(state, batch):
    return Batch(state["schema"], {state["names"][c]: batch[c] for c in state["order"]})
