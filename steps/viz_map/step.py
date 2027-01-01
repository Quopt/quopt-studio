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
"""viz.map — classes for a choropleth map; the page draws it on the CBS boundaries.

Kind `blocks`. A table of regions is the picture itself and is read whole. Region codes are made uniform: GM + 4 digits for
municipalities, PV + 2 for provinces, CR + 2 for COROP areas ("363",
"0363" and "GM0363  " all become GM0363); anything else is kept as a name,
which the page matches against the region names of the boundary file.
Classes: quantiles (equal numbers of regions), equal intervals, or Jenks's
natural breaks; a value goes to the first class whose upper bound it does
not exceed, empty classes are dropped and the classes table gives the
lowest and highest value in each class. Jenks's natural breaks are the
classes with the smallest sum of squared deviations within them, found by
dynamic programming.

With a `moment` column the data has a row per region and moment, and the map
follows the time bar of a story: the classes are computed over all moments, so
a shade means the same all the way. `hold` keeps the last value of a region
until its next row, so the data only needs the changes; an empty value clears
the region. A `group` column gives a region several values side by side, drawn
as circles of their own colour. A `label` column holds a short text that the page
writes on the map, a `hint` column one that only the hint of the circle or region shows. These columns are added to the output only when they are used.

With `latitude` and `longitude` every row is a place of its own (owner, 2027-01-01): a circle
on that spot, and `region` is only its name. These rows are read in blocks. Places that fall on
the same spot of the map, one unit of its 1,000 wide drawing, become one circle with the highest
value and a count, so what is kept depends on the size of the map and not on the number of rows.
"""
import re

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, numbers, result, table

# Degrees per unit of the drawing, longitude and latitude (python/tools/make_geo.py of the workspace).
SPOT = {"world": (0.36, 0.36), "europe": (0.07, 0.0431), "netherlands": (0.0041, 0.00251)}
PREFIX = {"municipality": ("GM", 4), "province": ("PV", 2), "corop": ("CR", 2)}


def norm_code(v, level):
    s = label(v).strip()
    if level in ("country", "state"):  # NL, NLD, EL or a name: the app matches them on the boundaries' codes and aliases
        return s.upper() if len(s) <= 3 else s
    pre, w = PREFIX[level]
    m = re.fullmatch(r"(?i)(GM|PV|CR)?\s*0*(\d{1,4})", s)
    if m and (m.group(1) is None or m.group(1).upper() == pre):
        return f"{pre}{int(m.group(2)):0{w}d}"
    return s


def jenks(v, k):
    """Upper bounds of k classes with the least within-class sum of squares."""
    v = np.sort(v)
    n = len(v)
    k = min(k, len(np.unique(v)))
    c1, c2 = np.r_[0, np.cumsum(v)], np.r_[0, np.cumsum(v * v)]
    ssd = lambda i, j: (c2[j] - c2[i]) - (c1[j] - c1[i]) ** 2 / (j - i)  # rows i..j-1
    cost = np.full((k + 1, n + 1), np.inf)
    back = np.zeros((k + 1, n + 1), dtype=int)
    cost[0, 0] = 0
    for m in range(1, k + 1):
        for j in range(m, n + 1):
            c = cost[m - 1, m - 1:j] + ssd(np.arange(m - 1, j), j)
            i = int(c.argmin())  # the first of the lowest
            cost[m, j], back[m, j] = c[i], m - 1 + i
    cuts, j = [], n
    for m in range(k, 0, -1):
        cuts.append(v[j - 1])
        j = back[m, j]
    return [float(v[0])] + sorted(float(c) for c in cuts)


def edges(v, method, k):
    lo, hi = float(v.min()), float(v.max())
    if hi == lo:
        return [lo, hi]
    if method == "equal":
        return list(np.linspace(lo, hi, k + 1))
    if method == "quantiles":
        return list(np.unique(np.quantile(v, np.linspace(0, 1, k + 1))))
    if method == "natural_breaks":
        return jenks(v, k)
    raise ValueError("classes must be quantiles, equal or natural_breaks")


def fmt(x):
    return label(float(round(x, 2 if abs(x) < 100 else 0)))


def area_of(params):
    level = params.get("level", "municipality")
    return params.get("area", "europe") if level == "country" else "netherlands"


async def spots(params, data):
    """The places of all rows, one per spot of the map: the highest value there and how many there are."""
    lat, lon = column(data, params.get("latitude"), "latitude", numeric=True), column(data, params.get("longitude"), "longitude", numeric=True)
    if params.get("level", "municipality") == "state":
        raise ValueError("level: a map of states or provinces has no places by latitude and longitude yet; use country, or an area of the Netherlands")
    rc, vc = column(data, params.get("region"), "region"), column(data, params.get("value"), "value", numeric=True)
    more = [column(data, params[n], n) for n in ("moment", "group") if params.get(n)]
    texts = [column(data, params[n], n) if params.get(n) else None for n in ("label", "hint")]
    dx, dy = SPOT[area_of(params)]
    best = {}
    async for b in data:
        v, y, x = numbers(b, vc), numbers(b, lat), numbers(b, lon)
        ok = np.isfinite(v) & np.isfinite(y) & np.isfinite(x) & (np.abs(y) <= 90) & (np.abs(x) <= 360)
        at = np.flatnonzero(ok)
        if not len(at):
            continue
        x = (x[at] + 180) % 360 - 180
        v, y = v[at], y[at]
        # Within the block first, in numpy; then the best of the block against the best so far.
        cells = [np.floor(y / dy).astype(np.int64), np.floor(x / dx).astype(np.int64)]
        for c in more:
            col = np.asarray(b[c])[at]
            _, code = np.unique(col if col.dtype.kind == "f" else np.array([label(w) for w in col.tolist()], dtype=object).astype(str), return_inverse=True)
            cells.append(code.reshape(-1))
        order = np.lexsort([-v, *cells[::-1]])  # the highest value of every spot first; of two as high the first row
        keys = np.stack([c[order] for c in cells])
        first = np.flatnonzero(np.r_[True, (keys[:, 1:] != keys[:, :-1]).any(axis=0)])
        counts = np.diff(np.r_[first, len(order)])
        for i, n in zip(order[first].tolist(), counts.tolist()):
            row = int(at[i])
            m = [None if is_missing(b[c][row]) else b[c][row] for c in more]
            if params.get("moment") and m[0] is None:
                continue
            key = (int(cells[0][i]), int(cells[1][i]), *m)
            old = best.get(key)
            if old and old[1] >= v[i]:
                old[-1] += n
            else:
                name = b[rc][row]
                best[key] = ["" if is_missing(name) else label(name), float(v[i]), *m, *(None if c is None or is_missing(b[c][row]) else label(b[c][row]) for c in texts), float(y[i]), float(x[i]), n + (old[-1] if old else 0)]
    return sorted(best.values(), key=lambda r: (-r[1], -r[-3], r[-2]))  # as high: from north to south


async def run(params, ctx, inputs):
    data = table(inputs, "viz.map")
    if params.get("latitude") or params.get("longitude"):
        return places(params, data, await spots(params, data))
    return regions(params, await data.table())


def places(params, data, kept):
    if not kept:
        raise ValueError(f"value: no row has a number in '{params['value']}' with a latitude and a longitude")
    extra = [(n, params[n]) for n in ("moment", "group") if params.get(n)]
    names = [c if n == "moment" and c not in TAKEN else n for n, c in extra]
    which, labels, classes = classed(np.array([r[1] for r in kept]), params)
    told = [n for n in ("label", "hint") if params.get(n)]
    rows = []
    for r, j in zip(kept, which):
        name, v, *m, text, hint, y, x, n = r
        rows.append([name, v, float(j + 1), labels[j], *m, *({"label": text, "hint": hint}[k] for k in told), y, x, float(n)])
    return {"map": result([("region", STRING), ("value", NUMBER), ("class", NUMBER), ("class_label", STRING), *[(name, data.schema[c].type) for name, (_, c) in zip(names, extra)], *((k, STRING) for k in told),
                           ("latitude", NUMBER), ("longitude", NUMBER), ("places", NUMBER)], rows),
            "classes": result([("class", NUMBER), ("lower", NUMBER), ("upper", NUMBER), ("regions", NUMBER)], classes)}


def classed(vals, params):
    """The class of every value: (class numbers from 0, the text per class, the classes table)."""
    e = edges(vals, params.get("classes", "quantiles"), int(params.get("n_classes", 5)))
    n = max(1, len(e) - 1)
    # a value belongs to the first class whose upper bound it does not exceed
    which = np.minimum(n - 1, np.searchsorted(e[1:], vals, side="left")) if n > 1 else np.zeros(len(vals), dtype=int)
    members = [vals[which == i] for i in range(n)]
    keep = [i for i in range(n) if len(members[i])]
    renum = {i: j for j, i in enumerate(keep)}
    labels = [f"{fmt(min(members[i]))} – {fmt(max(members[i]))}" if min(members[i]) != max(members[i]) else fmt(float(members[i][0])) for i in keep]
    return [renum[i] for i in which.tolist()], labels, [[float(j + 1), float(min(members[i])), float(max(members[i])), float(len(members[i]))] for j, i in enumerate(keep)]


TAKEN = ("region", "value", "class", "class_label", "group", "label", "hint", "latitude", "longitude", "places")


def regions(params, T):
    rc = column(T, params.get("region"), "region")
    vc = column(T, params.get("value"), "value", numeric=True)
    level = params.get("level", "municipality")
    if level not in PREFIX and level not in ("country", "state"):
        raise ValueError("level must be country, state, municipality, province or corop")
    if params.get("show", "colours") not in ("colours", "circles"):
        raise ValueError("show must be colours or circles")
    extra = [(n, column(T, params[n], n)) for n in ("moment", "group") if params.get(n)]
    told = [(n, column(T, params[n], n)) for n in ("label", "hint") if params.get(n)]
    # the moment keeps the name of its column, so a time bar over that column finds it
    names = [c if n == "moment" and c not in TAKEN[:7] else n for n, c in extra]
    if params.get("group") and params.get("show", "colours") != "circles":
        raise ValueError("group: only circles can show several values per region; set show to circles")
    x = numbers(T, vc)
    codes = [None if is_missing(r) else norm_code(r, level) for r in T[rc].tolist()]
    more = [[None if is_missing(v) else v for v in T[c].tolist()] for _, c in extra]
    clears = bool(params.get("moment"))  # over time an empty value means: nothing here any more
    seen, texts = {}, {}
    words = list(zip(*([None if is_missing(v) else label(v) for v in T[c].tolist()] for _, c in told))) if told else [()] * len(codes)
    for c, v, text, *m in zip(codes, x.tolist(), words, *more):
        if c is None or not (np.isfinite(v) or clears and v != v) or clears and m[0] is None:
            continue
        key = (c, *m)
        if key in seen:
            at = "".join(f", {n} {label(w)}" for (n, _), w in zip(extra, m))
            raise ValueError(f"region: {c}{at} occurs twice; a map needs one value per region{' and ' + ' and '.join(n for n, _ in extra) if extra else ''} (Group and aggregate first)")
        seen[key] = v
        texts[key] = text
    vals = np.array([v for v in seen.values() if v == v])
    if not len(vals):
        raise ValueError(f"value: no region has a number in '{vc}'")
    which, labels, classes = classed(vals, params)
    at = iter(which)
    rows = []
    for (c, *m), v in seen.items():
        j = next(at) if v == v else None
        rows.append([c, v, *((float("nan"), None) if j is None else (float(j + 1), labels[j])), *m, *texts[(c, *m)]])
    return {"map": result([("region", STRING), ("value", NUMBER), ("class", NUMBER), ("class_label", STRING), *[(name, T.schema[c].type) for name, (_, c) in zip(names, extra)], *((n, STRING) for n, _ in told)], rows),
            "classes": result([("class", NUMBER), ("lower", NUMBER), ("upper", NUMBER), ("regions", NUMBER)], classes)}
