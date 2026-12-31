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

Kind `combine`. Region codes are made uniform: GM + 4 digits for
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
writes on the map. These columns are added to the output only when they are used.
"""
import re

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, numbers, result, table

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


def combine(params, ctx, inputs=None):
    T = table(inputs, "viz.map")
    rc = column(T, params.get("region"), "region")
    vc = column(T, params.get("value"), "value", numeric=True)
    level = params.get("level", "municipality")
    if level not in PREFIX and level not in ("country", "state"):
        raise ValueError("level must be country, state, municipality, province or corop")
    if params.get("show", "colours") not in ("colours", "circles"):
        raise ValueError("show must be colours or circles")
    extra = [(n, column(T, params[n], n)) for n in ("moment", "group") if params.get(n)]
    lc = column(T, params["label"], "label") if params.get("label") else None
    # the moment keeps the name of its column, so a time bar over that column finds it
    names = [c if n == "moment" and c not in ("region", "value", "class", "class_label", "group", "label") else n for n, c in extra]
    if params.get("group") and params.get("show", "colours") != "circles":
        raise ValueError("group: only circles can show several values per region; set show to circles")
    k = int(params.get("n_classes", 5))
    x = numbers(T, vc)
    codes = [None if is_missing(r) else norm_code(r, level) for r in T[rc].tolist()]
    more = [[None if is_missing(v) else v for v in T[c].tolist()] for _, c in extra]
    clears = bool(params.get("moment"))  # over time an empty value means: nothing here any more
    seen, texts = {}, {}
    words = [None if is_missing(v) else label(v) for v in T[lc].tolist()] if lc else [None] * len(codes)
    for c, v, text, *m in zip(codes, x.tolist(), words, *more):
        if c is None or not (np.isfinite(v) or clears and v != v) or clears and m[0] is None:
            continue
        key = (c, *m)
        if key in seen:
            at = "".join(f", {n} {label(w)}" for (n, _), w in zip(extra, m))
            raise ValueError(f"region: {c}{at} occurs twice; a map needs one value per region{' and ' + ' and '.join(n for n, _ in extra) if extra else ''} (Group and aggregate first)")
        seen[key] = v
        if lc:
            texts[key] = text
    vals = np.array([v for v in seen.values() if v == v])
    if not len(vals):
        raise ValueError(f"value: no region has a number in '{vc}'")
    e = edges(vals, params.get("classes", "quantiles"), k)
    n = max(1, len(e) - 1)
    # a value belongs to the first class whose upper bound it does not exceed
    which = np.minimum(n - 1, np.searchsorted(e[1:], vals, side="left")) if n > 1 else np.zeros(len(vals), dtype=int)
    members = [vals[which == i] for i in range(n)]
    keep = [i for i in range(n) if len(members[i])]
    renum = {i: j for j, i in enumerate(keep)}
    labels = [f"{fmt(min(members[i]))} – {fmt(max(members[i]))}" if min(members[i]) != max(members[i]) else fmt(float(members[i][0])) for i in keep]
    at = iter(which.tolist())
    rows = []
    for (c, *m), v in seen.items():
        j = renum[next(at)] if v == v else None
        rows.append([c, v, *((float("nan"), None) if j is None else (float(j + 1), labels[j])), *m, *([texts[(c, *m)]] if lc else [])])
    classes = [[float(j + 1), float(min(members[i])), float(max(members[i])), float(len(members[i]))] for j, i in enumerate(keep)]
    return {"map": result([("region", STRING), ("value", NUMBER), ("class", NUMBER), ("class_label", STRING), *[(name, T.schema[c].type) for name, (_, c) in zip(names, extra)], *([("label", STRING)] if lc else [])], rows),
            "classes": result([("class", NUMBER), ("lower", NUMBER), ("upper", NUMBER), ("regions", NUMBER)], classes)}
