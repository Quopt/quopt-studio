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
"""io.json_source — read JSON (a file or the answer of a web API) into a table.

Kind source. The records are the list at the record path, or found by
themselves: a top-level list, or the one list under a usual key (value,
data, results, items, records …). Nested objects become columns named
parent.child; lists of plain values become text joined with "; "; deeper
structures stay as JSON text. JSON lines (one object per line) work too.
An API that pages its answer is followed by the page (next links), which
stores all pages as one file before this step reads it.
"""
from json_common import read_records, records_at
from source_common import blocks, once


def scan(params, ctx):
    where, flat = (params.get("record_path") or "").strip(), params.get("flatten", True)
    parts, size = once(ctx, "json", [params["path"], where, flat], lambda store: read_records(ctx, params["path"], lambda doc: records_at(doc, where), store, flat))
    schema = parts.schema()
    return schema, blocks(ctx, parts, schema, 1 << 18, size) if parts.num_rows else iter(())
