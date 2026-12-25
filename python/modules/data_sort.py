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
"""data.sort — order rows by one or more columns.

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows, pipeline.SIM_INPUT_ROWS), because a sort needs every row before it can
give the first one.

The sort is stable: rows that tie on every sort column keep their original
order. Text is ordered by Unicode code point, so upper case comes before
lower case and accented letters after z, unless `ignore_case` is set (then
"apple" and "Apple" tie). Missing values go last (default) or first,
whatever the direction.
"""
import numpy as np

from qstudio.table import NUMBER, Batch
from stats_common import per_value


def _rank(a, typ, descending, ignore_case, missing):
    """Integer sort key per row: equal values get equal keys."""
    if typ == NUMBER:
        present = ~np.isnan(a)
        uniq, inv = np.unique(a[present], return_inverse=True)
    else:
        present = np.not_equal(a, None)
        vals = per_value(lambda v: str(v).casefold() if ignore_case else str(v), a[present])
        uniq = sorted(set(vals))
        place = {v: i for i, v in enumerate(uniq)}
        inv = np.fromiter(map(place.__getitem__, vals), dtype=np.int64, count=len(vals))
    key = np.zeros(len(a), dtype=np.int64)
    if len(uniq):
        r = inv.astype(np.int64) + 1
        key[present] = (len(uniq) + 1 - r) if descending else r
    big = len(a) + 2
    key[~present] = big if missing == "last" else -big
    return key


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("data.sort needs an input table")
    T = inputs["data"]
    by = params.get("by") or []
    if not by:
        raise ValueError(f"name at least one column to sort by. Columns: {T.schema.names}")
    missing = params.get("missing", "last")
    if missing not in ("first", "last"):
        raise ValueError("missing must be 'first' or 'last'")
    ignore_case = bool(params.get("ignore_case", False))
    keys = []
    for i, b in enumerate(by):
        col = b.get("column")
        if col not in T.schema:
            raise ValueError(f"by[{i}]: column '{col}' does not exist. Columns: {T.schema.names}")
        keys.append(_rank(T[col], T.schema[col].type, bool(b.get("descending", False)), ignore_case, missing))
    order = np.lexsort(keys[::-1]) if T.num_rows else np.array([], dtype=np.int64)  # lexsort: last key is primary; stable
    return {"data": Batch(T.schema, {n: T[n][order] for n in T.schema.names})}
