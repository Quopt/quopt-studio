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
"""geo.locate — the municipality, province or COROP region of each point
(coordinates) or postcode.

Kind `blocks`. Coordinates in WGS84 (latitude, longitude) or RD New (x, y in
metres; converted with the Schreutelkamp–Strang van Hees formulas). Each
point is tested against the CBS boundaries of the chosen level and year
(point in polygon, ray casting) — the generalised boundaries of the map
step, so points within about 300 m of a border can land next door. A
postcode column instead uses a postcode table given as the second input
(postcode, region), such as CBS's postcode–municipality table.
"""
import numpy as np

from block_common import beside, fields
from qstudio.table import STRING, Batch
from geo_common import load_regions, rd_to_wgs84, to_box, inside
from stats_common import column, is_missing, label, numbers, per_value, result, table


def in_regions(doc, regions, lat, lon):
    """(codes, names) of the region each point is in, None outside them all."""
    bx, by = to_box(lat, lon, doc["height"])
    codes, names = (np.full(len(lat), None, dtype=object) for _ in range(2))
    todo = np.flatnonzero(~(np.isnan(bx) | np.isnan(by)))  # the points without a region so far
    for r in regions:
        x0, y0, x1, y1 = r["box"]
        near = np.flatnonzero((x0 <= bx[todo]) & (bx[todo] <= x1) & (y0 <= by[todo]) & (by[todo] <= y1))
        near = near[inside(bx[todo[near]], by[todo[near]], r["rings"])]
        codes[todo[near]], names[todo[near]] = r["code"], r["name"]
        todo = np.delete(todo, near)
    return codes, names


async def run(params, ctx, inputs=None):
    data = table(inputs, "geo.locate")
    level = params.get("level", "municipality")
    year = str(params.get("year", "2025"))
    pc = params.get("postcode")
    if pc:
        column(data, pc, "postcode")
        P = (inputs or {}).get("postcodes")
        if P is None or not {"postcode", "region"} <= set(P.schema.names):
            raise ValueError("postcode: connect a postcode table with the columns postcode and region to the input 'postcodes'")
        norm = lambda v: label(v).replace(" ", "").upper()
        look = {}
        async for b in P.select(["postcode", "region"]):
            look.update((norm(a), label(r)) for a, r in zip(b["postcode"].tolist(), b["region"].tolist()))
        nm = {}
        try:
            nm = {r["code"]: r["name"] for r in load_regions(ctx, level, year)[1]}
        except ValueError:
            pass

        def find(v):
            if is_missing(v):
                return None
            k = norm(v)
            return look.get(k) or look.get(k[:4])

        def place(b):
            codes = per_value(find, b[pc])
            return codes, [nm.get(c) if c else None for c in codes]
    else:
        sys_ = params.get("coordinates", "wgs84")
        xc = column(data, params.get("x"), "x (longitude or RD x)", numeric=True)
        yc = column(data, params.get("y"), "y (latitude or RD y)", numeric=True)
        if sys_ not in ("wgs84", "rd"):
            raise ValueError("coordinates must be wgs84 or rd")
        x0 = y0 = np.inf
        x1 = y1 = -np.inf
        async for b in data:
            x, y = numbers(b, xc), numbers(b, yc)
            x0, x1 = np.fmin.reduce(x, initial=x0), np.fmax.reduce(x, initial=x1)
            y0, y1 = np.fmin.reduce(y, initial=y0), np.fmax.reduce(y, initial=y1)
        if x0 <= x1 and y0 <= y1:
            if sys_ == "rd" and (x0 < 0 or x1 > 300000 or y0 < 289000 or y1 > 629000):
                raise ValueError("coordinates: these are not RD New metres (x 0–300,000, y 289,000–629,000); choose wgs84?")
            if sys_ == "wgs84" and (max(abs(y0), abs(y1)) > 90 or max(abs(x0), abs(x1)) > 180):
                raise ValueError("coordinates: latitude and longitude in degrees expected; are these RD metres?")
        doc, regions = load_regions(ctx, level, year)

        def place(b):
            x, y = numbers(b, xc), numbers(b, yc)
            return in_regions(doc, regions, *(rd_to_wgs84(x, y) if sys_ == "rd" else (y, x)))
    found = ctx.store.keep(fields((f"{level}_code", STRING), (f"{level}_name", STRING)))
    n_ok = 0
    async for b in data:
        codes, names = (np.array(a, dtype=object) for a in place(b))
        n_ok += int(np.not_equal(codes, None).sum())
        found.add(Batch(found.schema, {f"{level}_code": codes, f"{level}_name": names}))
    n = found.num_rows
    ctx.note(located=n_ok, rows=n, level=level, year=year)
    return {"data": beside(data, found), "summary": result([("statistic", STRING), ("value", STRING)],
                                                           [["rows", str(n)], ["located", str(n_ok)], ["not located", str(n - n_ok)], ["boundaries", f"CBS {level} {year}, CC BY 4.0"]])}
