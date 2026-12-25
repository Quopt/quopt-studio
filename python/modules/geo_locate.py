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

Kind combine. Coordinates in WGS84 (latitude, longitude) or RD New (x, y in
metres; converted with the Schreutelkamp–Strang van Hees formulas). Each
point is tested against the CBS boundaries of the chosen level and year
(point in polygon, ray casting) — the generalised boundaries of the map
step, so points within about 300 m of a border can land next door. A
postcode column instead uses a postcode table given as the second input
(postcode, region), such as CBS's postcode–municipality table.
"""
import numpy as np

from qstudio.table import STRING
from geo_common import load_regions, rd_to_wgs84, to_box, inside
from stats_common import column, is_missing, label, numbers, result, table, with_columns


def combine(params, ctx, inputs=None):
    T = table(inputs, "geo.locate")
    level = params.get("level", "municipality")
    year = str(params.get("year", "2025"))
    pc = params.get("postcode")
    if pc:
        column(T, pc, "postcode")
        P = (inputs or {}).get("postcodes")
        if P is None or not {"postcode", "region"} <= set(P.schema.names):
            raise ValueError("postcode: connect a postcode table with the columns postcode and region to the input 'postcodes'")
        norm = lambda v: label(v).replace(" ", "").upper()
        look = {norm(a): label(b) for a, b in zip(P["postcode"].tolist(), P["region"].tolist())}
        codes = []
        for v in T[pc].tolist():
            if is_missing(v):
                codes.append(None)
                continue
            k = norm(v)
            codes.append(look.get(k) or look.get(k[:4]))
        names = [None] * len(codes)
        try:
            _, regions = load_regions(ctx, level, year)
            nm = {r["code"]: r["name"] for r in regions}
            names = [nm.get(c) if c else None for c in codes]
        except ValueError:
            pass
    else:
        sys_ = params.get("coordinates", "wgs84")
        xc = column(T, params.get("x"), "x (longitude or RD x)", numeric=True)
        yc = column(T, params.get("y"), "y (latitude or RD y)", numeric=True)
        x, y = numbers(T, xc), numbers(T, yc)
        if sys_ == "rd":
            if np.nanmin(x) < 0 or np.nanmax(x) > 300000 or np.nanmin(y) < 289000 or np.nanmax(y) > 629000:
                raise ValueError("coordinates: these are not RD New metres (x 0–300,000, y 289,000–629,000); choose wgs84?")
            lat, lon = rd_to_wgs84(x, y)
        elif sys_ == "wgs84":
            lon, lat = x, y
            if np.nanmax(np.abs(lat)) > 90 or np.nanmax(np.abs(lon)) > 180:
                raise ValueError("coordinates: latitude and longitude in degrees expected; are these RD metres?")
        else:
            raise ValueError("coordinates must be wgs84 or rd")
        doc, regions = load_regions(ctx, level, year)
        bx, by = to_box(lat, lon, doc["height"])
        codes, names = (np.full(T.num_rows, None, dtype=object) for _ in range(2))
        todo = np.flatnonzero(~(np.isnan(bx) | np.isnan(by)))  # the points without a region so far
        for r in regions:
            x0, y0, x1, y1 = r["box"]
            near = np.flatnonzero((x0 <= bx[todo]) & (bx[todo] <= x1) & (y0 <= by[todo]) & (by[todo] <= y1))
            near = near[inside(bx[todo[near]], by[todo[near]], r["rings"])]
            codes[todo[near]], names[todo[near]] = r["code"], r["name"]
            todo = np.delete(todo, near)
    out = with_columns(T, [(f"{level}_code", STRING, codes), (f"{level}_name", STRING, names)])
    n_ok = sum(c is not None for c in codes)
    ctx.note(located=n_ok, rows=T.num_rows, level=level, year=year)
    return {"data": out, "summary": result([("statistic", STRING), ("value", STRING)],
                                           [["rows", str(T.num_rows)], ["located", str(n_ok)], ["not located", str(T.num_rows - n_ok)], ["boundaries", f"CBS {level} {year}, CC BY 4.0"]])}
