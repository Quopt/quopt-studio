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
"""Shared by the geo steps (A21): RD New to WGS84, the boundary files of
viz.map (app/geo/<level>_<year>.json, CBS CC BY 4.0) and point in polygon.

The boundary files hold each region as SVG paths in a 1000-wide view box:
x = (lon·cos 52.2° − x0) / (x1 − x0) · 1000, y = (y1 − lat) / (y1 − y0) · H
(python/tools/make_geo.py), generalised with Douglas–Peucker, so a point
within about 300 m of a border may land in the neighbouring region.
"""
import json
import math
import re

import numpy as np

K = math.cos(math.radians(52.2))
BOX = (3.2 * K, 50.7, 7.3 * K, 53.6)
W = 1000
R_EARTH = 6371.0088  # mean earth radius in km (IUGG)

# RD New (EPSG:28992) to WGS84, the approximation of Schreutelkamp & Strang van
# Hees (2001), accurate to about a metre within the Netherlands.
KPQ = [(0, 1, 3235.65389), (2, 0, -32.58297), (0, 2, -0.24750), (2, 1, -0.84978), (0, 3, -0.06550), (2, 2, -0.01709),
       (1, 0, -0.00738), (4, 0, 0.00530), (2, 3, -0.00039), (4, 1, 0.00033), (1, 1, -0.00012)]
LPQ = [(1, 0, 5260.52916), (1, 1, 105.94684), (1, 2, 2.45656), (3, 0, -0.81885), (1, 3, 0.05594), (3, 1, -0.05607),
       (0, 1, 0.01199), (3, 2, -0.00256), (1, 4, 0.00128), (0, 2, 0.00022), (2, 0, -0.00022), (5, 0, 0.00026)]


def rd_to_wgs84(x, y):
    dx, dy = (np.asarray(x, dtype=float) - 155000) * 1e-5, (np.asarray(y, dtype=float) - 463000) * 1e-5
    lat = 52.15517440 + sum(k * dx ** p * dy ** q for p, q, k in KPQ) / 3600
    lon = 5.38720621 + sum(k * dx ** p * dy ** q for p, q, k in LPQ) / 3600
    return lat, lon


def to_box(lat, lon, H):
    return (np.asarray(lon) * K - BOX[0]) / (BOX[2] - BOX[0]) * W, (BOX[3] - np.asarray(lat)) / (BOX[3] - BOX[1]) * H


def load_regions(ctx, level, year):
    path = f"app/geo/{level}_{year}.json"
    try:
        f = ctx.open_file(path)
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"no boundaries for {level} {year} ({e})") from e
    raw = f.read()
    doc = json.loads(raw.decode("utf-8") if isinstance(raw, bytes) else raw)
    regions = []
    for r in doc["regions"]:
        rings = []
        for part in re.findall(r"M([^MZ]+)Z", r["d"]):
            pts = np.array([[float(a) for a in p.split(",")] for p in part.split("L")])
            if len(pts) >= 3:
                rings.append(pts)
        if rings:
            allp = np.vstack(rings)
            regions.append({"code": r["code"], "name": r["name"], "rings": rings, "box": (*allp.min(axis=0), *allp.max(axis=0))})
    return doc, regions


def inside(px, py, rings):
    """Per point (arrays px, py): even-odd ray casting over all rings (holes count as outside)."""
    out = np.zeros(len(px), dtype=bool)
    for ring in rings:
        x, y = ring[:, 0], ring[:, 1]
        x2, y2 = np.roll(x, -1), np.roll(y, -1)
        slope = np.where(y2 != y, y2 - y, 1e-12)
        block = max(1, 1_000_000 // len(ring))  # points x sides per block
        for b in range(0, len(px), block):
            qx, qy = px[b:b + block, None], py[b:b + block, None]
            cross = ((y > qy) != (y2 > qy)) & (qx < (x2 - x) * (qy - y) / slope + x)
            out[b:b + block] ^= np.count_nonzero(cross, axis=1) % 2 == 1
    return out


def haversine(lat1, lon1, lat2, lon2):
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dphi, dl = p2 - p1, np.radians(np.asarray(lon2) - np.asarray(lon1))
    a = np.sin(dphi / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2
    return 2 * R_EARTH * np.arcsin(np.sqrt(np.minimum(1.0, a)))
