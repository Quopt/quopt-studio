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
"""psy.norm_table — norm scores per norm group.

Kind `combine`. Percentile rank (mid-point definition, weighted):
PR = 100 × (W below + ½ W equal) / W. Normalised z = Φ⁻¹(PR / 100) (the
area transformation), clipped to PR 0.1–99.9; linear z = (x - mean) / sd
with the weighted mean and sd. T = 50 + 10z, IQ = 100 + 15z,
stanine = round(2z + 5) and sten = floor(2z + 6), both clipped to their
range (the class bounds lie at half sds: stanine 5 is -0.25 < z < 0.25).
"""
import math
from statistics import NormalDist

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, group_index, label, numbers, result, table, weights, with_columns

ND = NormalDist()


def norm_scores(z):
    return {"z": z, "T": 50 + 10 * z, "IQ": 100 + 15 * z, "stanine": min(9, max(1, math.floor(2 * z + 5 + 0.5))), "sten": min(10, max(1, math.floor(2 * z + 6)))}


def combine(params, ctx, inputs=None):
    T = table(inputs, "psy.norm_table")
    sc = column(T, params.get("score"), "score", numeric=True)
    gb = list(params.get("groups") or [])
    if gb:
        columns(T, gb, "groups", min_n=0)
    tr = params.get("transform", "normalised")
    if tr not in ("normalised", "linear"):
        raise ValueError("transform must be normalised or linear")
    minn = int(params.get("min_group") or 100)
    x = numbers(T, sc)
    w = weights(T, params.get("weight"))
    norms, grows = [], []
    person = {k: np.full(T.num_rows, np.nan) for k in ("percentile", "z", "T", "stanine", "sten", "IQ")}
    for key, idx in group_index(T, gb).items():
        g = [label(k) for k in key]
        ok = idx[np.isfinite(x[idx]) & (w[idx] > 0)]
        if not len(ok):
            continue
        v, ww = x[ok], w[ok]
        W = ww.sum()
        mean = float((ww * v).sum() / W)
        n = len(v)
        sd = math.sqrt(float((ww * (v - mean) ** 2).sum() / W) * n / (n - 1)) if n > 1 else 0.0
        grows.append([*g, float(n), float(W), mean, sd, "" if n >= minn else f"only {n} persons; at least {minn} are needed for a usable norm"])
        obs = np.unique(v)
        scores = obs
        if params.get("fill_scores", True) and np.all(obs == np.round(obs)):
            scores = np.arange(obs.min(), obs.max() + 1)
        made = []  # per score its percentile and norm scores
        for s in scores:
            below = float(ww[v < s].sum())
            eq = float(ww[v == s].sum())
            pr = 100 * (below + eq / 2) / W
            if tr == "normalised":
                z = ND.inv_cdf(min(0.999, max(0.001, pr / 100)))
            else:
                z = (s - mean) / sd if sd > 0 else 0.0
            ns = norm_scores(z)
            made.append([pr, *[ns[k] for k in ("z", "T", "stanine", "sten", "IQ")]])
            norms.append([*g, float(s), float(int((v == s).sum())), 100 * (below + eq) / W, pr, ns["z"], ns["T"], float(ns["stanine"]), float(ns["sten"]), ns["IQ"]])
        mine = np.array(made, dtype=float)[np.searchsorted(scores, v)]
        for j, k in enumerate(person):
            person[k][ok] = mine[:, j]
    G = [(c, STRING) for c in gb]
    data = with_columns(T, [(f"{sc}_{k}", NUMBER, v) for k, v in person.items()])
    return {"norms": result(G + [("raw_score", NUMBER), ("n", NUMBER), ("cumulative_pct", NUMBER), ("percentile", NUMBER), ("z", NUMBER), ("T", NUMBER),
                                 ("stanine", NUMBER), ("sten", NUMBER), ("IQ", NUMBER)], norms),
            "data": data,
            "groups": result(G + [("n", NUMBER), ("sum_weights", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("warning", STRING)], grows)}
