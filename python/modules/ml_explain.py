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
"""ml.explain — which features drive a trained model, and how.

Kind combine; inputs model (from ml.train) and data. Permutation importance
(Breiman 2001; Fisher, Rudin & Dominici 2019): shuffle one feature at a time
and measure how much the score (R² or accuracy) drops, averaged over repeats.
Partial dependence (Friedman 2001): set a feature to each value of a grid for
every row and average the prediction (for classification the probability of
the class of interest).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import is_missing, label, numbers, result, table
from ml_common import encode, load, predict, score


def combine(params, ctx, inputs=None):
    meta = load(table(inputs, "ml.explain", "model"))
    T = table(inputs, "ml.explain", "data")
    spec = meta["features"]
    names = [s["name"] for s in spec]
    chosen = list(params.get("features") or names)
    for f in chosen:
        if f not in names:
            raise ValueError(f"features: '{f}' is not a feature of the model ({', '.join(names)})")
    X, _ = encode(T, spec)
    n = len(X)
    if n > 5000:  # importance and dependence on a sample keep the step quick
        keep = np.sort(np.random.default_rng(0).choice(n, 5000, replace=False))
        X, rows = X[keep], keep
    else:
        rows = np.arange(n)
    tg = meta["target"]
    cls = meta["task"] == "classification"
    if tg in T.schema:
        if cls:
            idx = {c: i for i, c in enumerate(meta["classes"])}
            yv = [None if is_missing(v) else label(v) for v in T[tg].tolist()]
            y = np.array([np.nan if v is None or v not in idx else idx[v] for v in yv])[rows]
        else:
            y = numbers(T, tg)[rows]
    else:
        y = None
    cols = {}  # the encoded columns per feature
    j = 0
    for s in spec:
        w = 1 if s["kind"] == "number" else len(s["levels"])
        cols[s["name"]] = list(range(j, j + w))
        j += w
    repeats = int(params.get("repeats", 5))
    rng = np.random.default_rng(int(params.get("seed", 1)))
    imp = []
    if y is not None:
        base = score(meta, y, *predict(meta, X))
        for f in chosen:
            drops = []
            for _ in range(repeats):
                Xp = X.copy()
                perm = rng.permutation(len(X))
                Xp[:, cols[f]] = X[perm][:, cols[f]]
                drops.append(base - score(meta, y, *predict(meta, Xp)))
            imp.append([f, float(np.mean(drops)), float(np.std(drops, ddof=1)) if repeats > 1 else None, base])
        imp.sort(key=lambda r: -r[1])
    else:
        ctx.note(importance="the data lacks the target column, so permutation importance is skipped")
    k = meta["classes"].index(params["class"]) if cls and params.get("class") in (meta["classes"] or []) else (1 if cls and len(meta["classes"]) == 2 else 0)
    grid_n = int(params.get("grid", 20))
    pd_rows = []
    for f in chosen:
        s = spec[names.index(f)]
        if s["kind"] == "number":
            x = X[:, cols[f][0]]
            grid = np.unique(np.quantile(x, np.linspace(0.05, 0.95, grid_n)))
            for g in grid:
                Xg = X.copy()
                Xg[:, cols[f][0]] = g
                pr, P = predict(meta, Xg)
                pd_rows.append([f, label(float(g)), float(g), float(np.mean(P[:, k]) if cls else np.mean(pr))])
        else:
            for lv in ([s["first"]] if s.get("first") not in s["levels"] else []) + s["levels"]:
                Xg = X.copy()
                Xg[:, cols[f]] = 0.0
                if lv in s["levels"]:
                    Xg[:, cols[f][s["levels"].index(lv)]] = 1.0
                pr, P = predict(meta, Xg)
                pd_rows.append([f, lv, None, float(np.mean(P[:, k]) if cls else np.mean(pr))])
    what = f"probability of {meta['classes'][k]}" if cls else "prediction"
    return {"importance": result([("feature", STRING), ("importance", NUMBER), ("sd", NUMBER), ("base_score", NUMBER)], imp),
            "dependence": result([("feature", STRING), ("value", STRING), ("value_number", NUMBER), ("mean_" + ("probability" if cls else "prediction"), NUMBER)], pd_rows),
            "about": result([("statistic", STRING), ("value", STRING)], [["dependence shows", what], ["rows used", str(len(X))]])}
