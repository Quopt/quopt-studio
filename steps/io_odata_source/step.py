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
"""io.odata_source — read the answer of an OData service (v4, also v2 and v3)
into a table: CBS, municipalities, provinces and many other governments
publish their data this way.

Kind source. The page fetches the address (with $filter, $select and $top in
it as the service allows) and follows the next links (@odata.nextLink,
odata.nextLink, __next) so all pages are stored as one file; this step reads
the records (value, or d.results) and drops OData's own annotations
(@odata.etag, __metadata …). select keeps only the named columns.
"""
from json_common import read_records, records_at
from source_common import blocks, once


def odata_records(doc):
    if isinstance(doc, dict) and isinstance(doc.get("value"), list):
        return doc["value"]
    if isinstance(doc, dict) and isinstance(doc.get("d"), dict) and isinstance(doc["d"].get("results"), list):
        return doc["d"]["results"]
    if isinstance(doc, dict) and isinstance(doc.get("d"), list):
        return doc["d"]
    return records_at(doc, "")


def is_annotation(k):
    return k.startswith("@") or "@odata." in k or k.startswith("odata.") or k.split(".")[0] in ("__metadata", "__deferred") or k.endswith("__deferred")


def scan(params, ctx):
    keep = list(params.get("select") or [])
    parts, size = once(ctx, "odata", params["path"], lambda store: read_records(ctx, params["path"], odata_records, store))
    schema = parts.schema(drop=lambda k: is_annotation(k) or (bool(keep) and k not in keep))
    missing = [c for c in keep if c not in schema.names]
    if missing and parts.num_rows:
        raise ValueError(f"select: {', '.join(missing)} not in the answer. Fields: {', '.join(parts.schema(drop=is_annotation).names[:30])}")
    return schema, blocks(ctx, parts, schema, 1 << 18, size) if parts.num_rows else iter(())
