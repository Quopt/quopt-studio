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
"""data.distinct — keep one row per combination of key columns.

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows), because a duplicate may be the last row.

`keys` are the columns that make a row unique (empty: all columns, so only
exact duplicates go). `keep` "first" keeps the first row of each
combination, "last" the last; the kept rows stay in their original order.
Missing values count as equal to each other, as in SQL DISTINCT.
"""
import numpy as np

from qstudio.table import Batch


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("data.distinct needs an input table")
    T = inputs["data"]
    keys = params.get("keys") or T.schema.names
    for c in keys:
        if c not in T.schema:
            raise ValueError(f"keys: column '{c}' does not exist. Columns: {T.schema.names}")
    keep = params.get("keep", "first")
    if keep not in ("first", "last"):
        raise ValueError("keep must be 'first' or 'last'")
    cols = [T[c].tolist() for c in keys]
    rows = [tuple(None if (isinstance(v, float) and v != v) else v for v in r) for r in zip(*cols)]
    seen = {}
    order = range(T.num_rows) if keep == "first" else range(T.num_rows - 1, -1, -1)
    for i in order:
        seen.setdefault(rows[i], i)
    idx = np.array(sorted(seen.values()), dtype=np.int64)
    return {"data": Batch(T.schema, {n: T[n][idx] for n in T.schema.names})}
