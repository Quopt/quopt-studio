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
"""geo.distance — distances between points: per row, to the nearest
facility, or how many facilities lie within a radius.

Kind `blocks`, inputs from (the points) and to (optional: facilities). Points
in WGS84 degrees or RD New metres. Methods: haversine (great-circle distance
on a sphere of radius 6,371.0088 km; within 0.5 % of the ellipsoid) or
straight (Euclidean in RD New metres; for WGS84 an equirectangular
projection at the points' mean latitude, fine over short distances).
Modes: pairs (the distance between two coordinate pairs in one row),
nearest (each point's nearest facility, its label and distance) and within
(the number of facilities within radius km), the usual accessibility
indicators (CBS 'nabijheid voorzieningen').
"""
import numpy as np

from block_common import beside, fields, rowwise
from fit_common import Moments
from qstudio.table import NUMBER, STRING, Batch
from geo_common import R_EARTH, haversine, rd_to_wgs84
from stats_common import column, label, numbers, result, table, with_columns


def place(b, xc, yc, sys_):
    """(lat, lon, x, y) of the rows of a block; x and y only for RD."""
    x, y = numbers(b, xc), numbers(b, yc)
    return (*rd_to_wgs84(x, y), x, y) if sys_ == "rd" else (y, x, None, None)


def check(xc, yc, data, what):
    return column(data, xc, f"{what} x (longitude or RD x)", numeric=True), column(data, yc, f"{what} y (latitude or RD y)", numeric=True)


def dist(method, a, b):
    lat1, lon1, x1, y1 = a
    lat2, lon2, x2, y2 = b
    if method == "haversine":
        return haversine(lat1, lon1, lat2, lon2)
    if x1 is not None and x2 is not None:
        return np.hypot(np.asarray(x2) - x1, np.asarray(y2) - y1) / 1000
    phi = np.radians((np.asarray(lat1) + np.asarray(lat2)) / 2)
    return R_EARTH * np.hypot(np.radians(np.asarray(lon2) - lon1) * np.cos(phi), np.radians(np.asarray(lat2) - lat1))


def degrees(lat, sys_, what):
    if sys_ == "wgs84" and (np.abs(lat) > 90).any():
        raise ValueError(f"{what}: latitudes above 90: are these RD metres? Set coordinates to rd")


async def run(params, ctx, inputs=None):
    data = table(inputs, "geo.distance", "from")
    sys_ = params.get("coordinates", "wgs84")
    if sys_ not in ("wgs84", "rd"):
        raise ValueError("coordinates must be wgs84 or rd")
    method = params.get("method", "haversine")
    if method not in ("haversine", "straight"):
        raise ValueError("method must be haversine or straight")
    mode = params.get("mode", "nearest")
    xc, yc = check(params.get("x"), params.get("y"), data, "from")
    if mode == "pairs":
        tx, ty = check(params.get("to_x"), params.get("to_y"), data, "to")
        between = lambda b: dist(method, place(b, xc, yc, sys_), place(b, tx, ty, sys_))
        m, most, n = Moments(1), np.nan, 0
        async for b in data:
            degrees(numbers(b, yc), sys_, "from")
            degrees(numbers(b, ty), sys_, "to")
            d = between(b)
            n += b.num_rows
            m.add(d[~np.isnan(d)][:, None])
            most = np.fmax.reduce(d, initial=most)
        ctx.note(mode=mode, rows=n)
        return {"data": rowwise(data, lambda b: with_columns(b, [("distance_km", NUMBER, between(b))])),
                "summary": result([("statistic", STRING), ("value", NUMBER)], [["mean_km", float(m.mean[0]) if m.n else None], ["max_km", float(most)]])}
    if mode not in ("nearest", "within"):
        raise ValueError("mode must be pairs, nearest or within")
    F = (inputs or {}).get("to")
    if F is None:
        raise ValueError("connect the facilities (schools, stations, GPs) to the input 'to'")
    fx, fy = check(params.get("to_x") or params.get("x"), params.get("to_y") or params.get("y"), F, "to")
    lab = params.get("to_label")
    if lab:
        column(F, lab, "to label")
    to = await F.keep(list(dict.fromkeys([fx, fy, *([lab] if lab else [])])))
    for f in to:
        degrees(numbers(f, fy), sys_, "to")
    radius = float(params.get("radius", 1.0))
    into = fields(("nearest", STRING), ("nearest_km", NUMBER)) if mode == "nearest" else fields((f"within_{radius:g}_km", NUMBER))
    found, m, most, near, n = ctx.store.keep(into), Moments(1), np.nan, 0, 0
    async for b in data:
        A = place(b, xc, yc, sys_)
        degrees(A[0], sys_, "from")
        n += b.num_rows
        best, which, cnt = np.full(b.num_rows, np.inf), np.full(b.num_rows, None, dtype=object), np.zeros(b.num_rows)
        known = np.flatnonzero(~(np.isnan(A[0]) | np.isnan(A[1])))
        at = 0
        for f in to:  # every point against every facility, in squares of both
            names = np.array([label(v) for v in f[lab].tolist()], dtype=object) if lab else np.array([str(at + i + 1) for i in range(f.num_rows)], dtype=object)
            at += f.num_rows
            B = place(f, fx, fy, sys_)
            for s in range(0, f.num_rows, 4096):
                part = tuple(None if v is None else v[s:s + 4096] for v in B)
                step = max(1, 1_000_000 // len(part[0]))
                for k in range(0, len(known), step):
                    i = known[k:k + step]
                    d = dist(method, tuple(None if v is None else v[i, None] for v in A), part)
                    cnt[i] += np.sum(d <= radius, axis=1)
                    d = np.where(np.isnan(d), np.inf, d)
                    j = d.argmin(axis=1)
                    d = d[np.arange(len(i)), j]
                    closer = d < best[i]
                    best[i[closer]], which[i[closer]] = d[closer], names[s:s + 4096][j[closer]]
        best = np.where(np.isinf(best), np.nan, best)
        m.add(best[~np.isnan(best)][:, None])
        most, near = np.fmax.reduce(best, initial=most), near + int(np.sum(best <= radius))
        found.add(Batch(into, {"nearest": which, "nearest_km": best} if mode == "nearest" else {into.names[0]: cnt}))
    summ = [["mean_nearest_km", float(m.mean[0]) if m.n else None], ["max_nearest_km", float(most)], [f"share_within_{radius:g}_km", near / n if n else None]]
    ctx.note(mode=mode, points=n, facilities=to.num_rows)
    return {"data": beside(data, found), "summary": result([("statistic", STRING), ("value", NUMBER)], summ)}
