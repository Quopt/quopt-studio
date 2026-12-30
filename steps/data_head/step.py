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
"""data.head — the first n rows of the data, in file order.

Kind `streaming`, not mergeable: "first" depends on the order of the
batches, so the rows cannot be combined from Workers that read different
parts. Only the first n rows are kept in memory (ADR-0003); later batches
are only counted, so the run report still shows the total number of rows.
"""
from qstudio.table import Batch


def init(params, schema):
    return {"n": int(params["n"]), "schema": schema, "head": [], "rows": 0, "total": 0}


def update(state, batch):
    state["total"] += batch.num_rows
    if state["rows"] < state["n"] and batch.num_rows:
        part = batch.head(state["n"] - state["rows"])
        state["head"].append(part)
        state["rows"] += part.num_rows
    return state


def finalize(state):
    b = Batch.concat(state["head"]) if state["head"] else Batch.from_rows(state["schema"], [])
    return {"table": b}
