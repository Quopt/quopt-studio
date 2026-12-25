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

Kind combine, inputs from (the points) and to (optional: facilities). Points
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

from qstudio.table import NUMBER, STRING
from geo_common import R_EARTH, haversine, rd_to_wgs84
from stats_common import column, label, numbers, result, table, with_columns


def coords(T, xc, yc, sys_, what):
    x = numbers(T, column(T, xc, f"{what} x (longitude or RD x)", numeric=True))
    y = numbers(T, column(T, yc, f"{what} y (latitude or RD y)", numeric=True))
    if sys_ == "rd":
        lat, lon = rd_to_wgs84(x, y)
        return lat, lon, x, y
    if np.nanmax(np.abs(y)) > 90:
        raise ValueError(f"{what}: latitudes above 90: are these RD metres? Set coordinates to rd")
    return y, x, None, None


def dist(method, a, b):
    lat1, lon1, x1, y1 = a
    lat2, lon2, x2, y2 = b
    if method == "haversine":
        return haversine(lat1, lon1, lat2, lon2)
    if x1 is not None and x2 is not None:
        return np.hypot(np.asarray(x2) - x1, np.asarray(y2) - y1) / 1000
    phi = np.radians((np.asarray(lat1) + np.asarray(lat2)) / 2)
    return R_EARTH * np.hypot(np.radians(np.asarray(lon2) - lon1) * np.cos(phi), np.radians(np.asarray(lat2) - lat1))


def combine(params, ctx, inputs=None):
    T = table(inputs, "geo.distance", "from")
    sys_ = params.get("coordinates", "wgs84")
    if sys_ not in ("wgs84", "rd"):
        raise ValueError("coordinates must be wgs84 or rd")
    method = params.get("method", "haversine")
    if method not in ("haversine", "straight"):
        raise ValueError("method must be haversine or straight")
    mode = params.get("mode", "nearest")
    A = coords(T, params.get("x"), params.get("y"), sys_, "from")
    if mode == "pairs":
        Bc = coords(T, params.get("to_x"), params.get("to_y"), sys_, "to")
        d = dist(method, A, Bc)
        out = with_columns(T, [("distance_km", NUMBER, d)])
        ctx.note(mode=mode, rows=T.num_rows)
        return {"data": out, "summary": result([("statistic", STRING), ("value", NUMBER)], [["mean_km", float(np.nanmean(d))], ["max_km", float(np.nanmax(d))]])}
    F = (inputs or {}).get("to")
    if F is None:
        raise ValueError("connect the facilities (schools, stations, GPs) to the input 'to'")
    Bc = coords(F, params.get("to_x") or params.get("x"), params.get("to_y") or params.get("y"), sys_, "to")
    lab = params.get("to_label")
    labels = [label(v) for v in F[lab].tolist()] if lab else [str(i + 1) for i in range(F.num_rows)]
    if lab:
        column(F, lab, "to label")
    n, m = T.num_rows, F.num_rows
    if n * m > 20_000_000:
        raise ValueError(f"{n:,} × {m:,} distances is too many; filter the points or the facilities first")
    near_d = np.full(n, np.nan)
    near_l = np.full(n, None, dtype=object)
    cnt = np.zeros(n)
    radius = float(params.get("radius", 1.0))
    known = np.flatnonzero(~(np.isnan(A[0]) | np.isnan(A[1])))
    block = max(1, 1_000_000 // max(m, 1))  # points x facilities per block
    for b in range(0, len(known), block):
        i = known[b:b + block]
        d = dist(method, tuple(None if v is None else v[i, None] for v in A), Bc)
        some = ~np.isnan(d).all(axis=1)
        i, d = i[some], d[some]
        if not len(i):
            continue
        j = np.where(np.isnan(d), np.inf, d).argmin(axis=1)
        near_d[i], near_l[i] = d[np.arange(len(i)), j], np.array(labels, dtype=object)[j]
        cnt[i] = np.sum(d <= radius, axis=1)
    new = [("nearest", STRING, near_l), ("nearest_km", NUMBER, near_d)] if mode == "nearest" else [(f"within_{radius:g}_km", NUMBER, cnt)]
    if mode not in ("nearest", "within"):
        raise ValueError("mode must be pairs, nearest or within")
    out = with_columns(T, new)
    summ = [["mean_nearest_km", float(np.nanmean(near_d))], ["max_nearest_km", float(np.nanmax(near_d))], [f"share_within_{radius:g}_km", float(np.mean(near_d <= radius))]]
    ctx.note(mode=mode, points=n, facilities=m)
    return {"data": out, "summary": result([("statistic", STRING), ("value", NUMBER)], summ)}
