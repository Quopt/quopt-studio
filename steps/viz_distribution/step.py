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
"""viz.distribution — histogram, box plot, density and normal Q-Q plot.

Kind `blocks`. Computes the four tables for every group (NumPy and the
standard library only, so nothing extra is loaded); the page draws the one
chosen in *type*. Bins: Freedman-Diaconis width 2·IQR·n^(-1/3), or Sturges'
1 + log2(n) bins when the IQR is 0. Quartiles: NumPy's default (linear).
Whiskers: the most extreme values within 1.5·IQR of the box (Tukey).
Density: a Gaussian kernel with Scott's bandwidth sd·n^(-1/5), as SciPy's
gaussian_kde. Q-Q: Blom's plotting positions (i - 3/8) / (n + 1/4).
"""
import math
from statistics import NormalDist

import numpy as np

from block_common import group_keys
from qstudio.keytable import Numbering, quantiles, quantiles_of
from qstudio.table import NUMBER, STRING
from rank_common import at_places, parts_of
from stats_common import column, label, numbers, result, table

GRID = 120
QQ_MAX = 400


def edges_for(n, lo, hi, q1, q3, bins=None):
    """The edges of the bars for n values from lo to hi; without bins the rule of Freedman and Diaconis."""
    if hi == lo:
        return np.array([lo - 0.5, lo + 0.5])
    if not bins:
        if q3 > q1:
            w = 2 * (q3 - q1) * n ** (-1 / 3)
            bins = int(min(200, max(1, math.ceil((hi - lo) / w))))
        else:
            bins = int(math.ceil(1 + math.log2(n)))
    return np.linspace(lo, hi, int(bins) + 1)


async def run(params, ctx, inputs=None):
    data = table(inputs, "viz.distribution")
    c = column(data, params.get("column"), "column", numeric=True)
    kind = params.get("type", "histogram")
    if kind not in ("histogram", "box", "density", "qq"):
        raise ValueError("type must be histogram, box, density or qq")
    gb = params.get("group_by") or ""
    if gb:
        column(data, gb, "group by")
    groups = Numbering()
    # Everything follows from the different values per group with their counts, in order.
    values, figures = ctx.store.key_table([NUMBER, NUMBER], ["sum"]), ctx.store.key_table([NUMBER], ["var", "min", "max"])
    one = bool(gb) and params.get("bins") is None  # the same bars in every group, so they compare
    whole = ctx.store.key_table([NUMBER], ["sum"]) if one else None
    async for b in data:
        x = numbers(b, c)
        g = groups.codes(group_keys(b, [gb])).astype(float) if gb and b.num_rows else np.zeros(b.num_rows)
        ok = np.isfinite(x)
        x, g = x[ok], g[ok]
        n = np.ones(len(x))
        values.add([g, x], [n])
        figures.add([g], [n, x, np.zeros(len(x)), x, x])
        if one:
            whole.add([x], [n])
    names = [label(k[0]) for k in groups.keys] if gb else [""]
    G = {}
    for (g,), vals in figures.blocks():
        for i, n, mean, ss, lo, hi in zip(g.astype(int).tolist(), *[v.tolist() for v in vals]):
            G[i] = {"n": int(n), "mean": mean, "sd": math.sqrt(ss / (n - 1)) if n > 1 else 0.0, "lo": lo, "hi": hi}
    for (g,), _, q in quantiles(values, 1, [.25, .5, .75]):
        for i, v in zip(g.astype(int).tolist(), q.tolist()):
            G[i]["q"] = v
    shared = None
    if one and G:
        q1, q3 = quantiles_of(whole, [.25, .75])
        shared = edges_for(sum(f["n"] for f in G.values()), min(f["lo"] for f in G.values()), max(f["hi"] for f in G.values()), q1, q3)
    picks = {}
    for i, f in G.items():
        q1, _, q3 = f["q"]
        n, h = f["n"], f["sd"] * f["n"] ** (-1 / 5) if f["sd"] > 0 else 1.0
        f["edges"] = shared if shared is not None else edges_for(n, f["lo"], f["hi"], q1, q3, params.get("bins"))
        f["counts"] = np.zeros(len(f["edges"]) - 1)
        f["fence"] = (q1 - 1.5 * (q3 - q1), q3 + 1.5 * (q3 - q1))
        f["inside"] = [0.0, math.inf, -math.inf]
        f["h"], f["grid"], f["density"] = h, np.linspace(f["lo"] - 3 * h, f["hi"] + 3 * h, GRID), np.zeros(GRID)
        if n >= 3:
            picks[i] = np.unique(np.round(np.linspace(0, n - 1, min(n, QQ_MAX))).astype(int))
    for i, x, n, _ in parts_of(values):
        f = G[i]
        f["counts"] += np.histogram(x, bins=f["edges"], weights=n)[0]
        inside = (x >= f["fence"][0]) & (x <= f["fence"][1])
        if inside.any():
            f["inside"] = [f["inside"][0] + float(n[inside].sum()), min(f["inside"][1], float(x[inside][0])), max(f["inside"][2], float(x[inside][-1]))]
        for s in range(0, len(x), 1 << 13):
            f["density"] += np.exp(-0.5 * ((f["grid"][:, None] - x[None, s:s + (1 << 13)]) / f["h"]) ** 2) @ n[s:s + (1 << 13)]
    points = at_places(values, picks)
    hist, box, dens, qq = [], [], [], []
    for i in sorted(G):
        g, f = names[i], G[i]
        n, e, sd = f["n"], f["edges"], f["sd"]
        for k, count in enumerate(f["counts"].tolist()):
            w = e[k + 1] - e[k]
            hist.append([g, float(e[k]), float(e[k + 1]), count, 100 * count / n, count / (n * w)])
        many, least, most = f["inside"]
        box.append([g, float(n), f["mean"], sd, f["lo"], *f["q"], f["hi"], least, most, float(n - many)])
        dens += [[g, float(a), float(b)] for a, b in zip(f["grid"], f["density"] / (n * f["h"] * math.sqrt(2 * math.pi)))]
        if n >= 3:
            nd = NormalDist()
            qq += [[g, float(f["mean"] + sd * nd.inv_cdf((p + 1 - 0.375) / (n + 0.25))), float(v)] for p, v in zip(picks[i].tolist(), points[i])]
    if hasattr(ctx, "note"):
        ctx.note(type=kind, groups=len(box), column=c)
    G = ("group", STRING)
    return {"histogram": result([G, ("lower", NUMBER), ("upper", NUMBER), ("count", NUMBER), ("percent", NUMBER), ("density", NUMBER)], hist),
            "box": result([G, ("n", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("min", NUMBER), ("q1", NUMBER), ("median", NUMBER), ("q3", NUMBER),
                           ("max", NUMBER), ("lower_whisker", NUMBER), ("upper_whisker", NUMBER), ("outliers", NUMBER)], box),
            "density": result([G, ("x", NUMBER), ("density", NUMBER)], dens),
            "qq": result([G, ("expected", NUMBER), ("observed", NUMBER)], qq)}
