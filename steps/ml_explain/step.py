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

Kind `blocks`; inputs model (from ml.train) and data. Permutation importance
(Breiman 2001; Fisher, Rudin & Dominici 2019): shuffle one feature at a time
and measure how much the score (R² or accuracy) drops, averaged over repeats.
Partial dependence (Friedman 2001): set a feature to each value of a grid for
every row and average the prediction (for classification the probability of
the class of interest).
"""
import numpy as np

from qstudio.keytable import KeyTable, quantiles_of
from qstudio.store import empty
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import label, labels, numbers, result, table
from ml_common import Scores, encode, encoded_names, load, predict


async def run(params, ctx, inputs=None):
    meta = load(await table(inputs, "ml.explain", "model").table())
    T = table(inputs, "ml.explain", "data")
    spec = meta["features"]
    names = [s["name"] for s in spec]
    chosen = list(params.get("features") or names)
    for f in chosen:
        if f not in names:
            raise ValueError(f"features: '{f}' is not a feature of the model ({', '.join(names)})")
    tg = meta["target"]
    cls = meta["task"] == "classification"
    width = len(encoded_names(spec))
    kept = ctx.store.keep(Schema([Field(f"x{j}", NUMBER) for j in range(width)] + [Field("y", NUMBER)]))
    idx = {c: i for i, c in enumerate(meta["classes"] or [])}
    encode(empty(T.schema), spec)  # says which column is not there
    async for b in T:
        X, _ = encode(b, spec)
        if tg not in T.schema:
            y = np.full(b.num_rows, np.nan)
        elif cls:
            y = np.array([np.nan if v is None or v not in idx else idx[v] for v in labels(b, tg)], dtype=float)
        else:
            y = numbers(b, tg)
        kept.add(Batch(kept.schema, {**{f"x{j}": X[:, j] for j in range(width)}, "y": y}))
    n = kept.num_rows

    def rows():
        for b in kept:
            yield np.column_stack([b[f"x{j}"] for j in range(width)]), b["y"]

    def score(put=None):
        """The score of the model. put(X, first row): changes the features first."""
        S, at = Scores(ctx.store, meta), 0
        for X, y in rows():
            at += len(X)
            S.add(y, *predict(meta, X if put is None else put(X, at - len(X))))
        return S.score()

    cols = {}  # the encoded columns per feature
    j = 0
    for s in spec:
        w = 1 if s["kind"] == "number" else len(s["levels"])
        cols[s["name"]] = list(range(j, j + w))
        j += w
    repeats = int(params.get("repeats", 5))
    rng = np.random.default_rng(int(params.get("seed", 1)))
    imp = []
    if tg in T.schema:
        base = score()
        for f in chosen:
            drops, mine = [], cols[f]
            held, at = np.empty((n, len(mine))), 0  # one feature at a time in memory, to shuffle it
            for X, _ in rows():
                held[at:at + len(X)] = X[:, mine]
                at += len(X)
            for _ in range(repeats):
                perm = rng.permutation(n)

                def shuffled(X, start):
                    X[:, mine] = held[perm[start:start + len(X)]]
                    return X

                drops.append(base - score(shuffled))
            imp.append([f, float(np.mean(drops)), float(np.std(drops, ddof=1)) if repeats > 1 else None, base])
        imp.sort(key=lambda r: -r[1])
    else:
        ctx.note(importance="the data lacks the target column, so permutation importance is skipped")
    k = meta["classes"].index(params["class"]) if cls and params.get("class") in (meta["classes"] or []) else (1 if cls and len(meta["classes"]) == 2 else 0)
    grid_n = int(params.get("grid", 20))
    pd_rows = []

    def average(change):
        """The mean prediction when every row is changed first."""
        total = 0.0
        for X, _ in rows():
            pr, P = predict(meta, change(X))
            total += float(P[:, k].sum() if cls else pr.sum())
        return total / n if n else float("nan")

    for f in chosen:
        s, mine = spec[names.index(f)], cols[f]
        if s["kind"] == "number":
            values = KeyTable(ctx.store, [NUMBER], ["sum"])
            for X, _ in rows():
                values.add([X[:, mine[0]]], [np.ones(len(X))])
            for g in np.unique(quantiles_of(values, np.linspace(0.05, 0.95, grid_n))).tolist():
                def one(X):
                    X[:, mine[0]] = g
                    return X

                pd_rows.append([f, label(g), g, average(one)])
        else:
            for lv in ([s["first"]] if s.get("first") not in s["levels"] else []) + s["levels"]:
                def one(X):
                    X[:, mine] = 0.0
                    if lv in s["levels"]:
                        X[:, mine[s["levels"].index(lv)]] = 1.0
                    return X

                pd_rows.append([f, lv, None, average(one)])
    what = f"probability of {meta['classes'][k]}" if cls else "prediction"
    return {"importance": result([("feature", STRING), ("importance", NUMBER), ("sd", NUMBER), ("base_score", NUMBER)], imp),
            "dependence": result([("feature", STRING), ("value", STRING), ("value_number", NUMBER), ("mean_" + ("probability" if cls else "prediction"), NUMBER)], pd_rows),
            "about": result([("statistic", STRING), ("value", STRING)], [["dependence shows", what], ["rows used", str(n)]])}
