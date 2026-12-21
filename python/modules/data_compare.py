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
"""data.compare — rows added, removed and changed between two tables.

Kind `combine` with two inputs, left (old) and right (new), matched on the
key. A key that occurs twice in one table is an error (the match would be
ambiguous). Numbers equal within the tolerance are unchanged; a missing
value against a value is a change.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, is_missing, label, result, stat_table


def _key(T, key, i):
    return tuple(label(T[k][i]) if not is_missing(T[k][i]) else "" for k in key)


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "left" not in inputs or "right" not in inputs:
        raise ValueError("data.compare needs two input tables, left and right")
    L, R = inputs["left"], inputs["right"]
    key = list(params.get("key") or [])
    columns(L, key, "key")
    columns(R, key, "key")
    cols = list(params.get("columns") or [c for c in L.schema.names if c in R.schema and c not in key])
    for c in cols:
        if c not in L.schema or c not in R.schema:
            raise ValueError(f"columns: '{c}' is not in both tables")
    tol = float(params.get("tolerance") or 0)
    def index(T, name):
        d = {}
        for i in range(T.num_rows):
            k = _key(T, key, i)
            if k in d:
                raise ValueError(f"key: {', '.join(k)} occurs twice in the {name} table; choose a key that identifies one row")
            d[k] = i
        return d
    li, ri = index(L, "left"), index(R, "right")
    rows, changed = [], set()
    kname = " | ".join(key)
    for k in li:
        if k not in ri:
            rows.append([" | ".join(k), "removed", "", None, None, None])
    for k in ri:
        if k not in li:
            rows.append([" | ".join(k), "added", "", None, None, None])
    for k, i in li.items():
        j = ri.get(k)
        if j is None:
            continue
        for c in cols:
            a, b = L[c][i], R[c][j]
            ma, mb = is_missing(a), is_missing(b)
            if ma and mb:
                continue
            if not ma and not mb and isinstance(a, (float, np.floating)) and isinstance(b, (float, np.floating)):
                if abs(float(a) - float(b)) <= tol:
                    continue
                diff = float(b) - float(a)
            elif not ma and not mb and label(a) == label(b):
                continue
            else:
                diff = None
            changed.add(k)
            rows.append([" | ".join(k), "changed", c, None if ma else label(a), None if mb else label(b), diff])
    summary = stat_table([("rows left", float(L.num_rows)), ("rows right", float(R.num_rows)),
                          ("added", float(sum(1 for r in rows if r[1] == "added"))), ("removed", float(sum(1 for r in rows if r[1] == "removed"))),
                          ("changed", float(len(changed))), ("unchanged", float(len([k for k in li if k in ri and k not in changed])))])
    return {"changes": result([(kname, STRING), ("status", STRING), ("column", STRING), ("left", STRING), ("right", STRING), ("difference", NUMBER)], rows),
            "summary": summary}
