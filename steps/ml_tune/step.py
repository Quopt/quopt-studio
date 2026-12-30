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
"""ml.tune — search the settings (hyperparameters) of a model by k-fold
cross-validation on the training data: grid search tries every combination,
random search a fixed budget of them (Bergstra & Bengio 2012).

Kind `blocks`. The test rows of a split column from data.split are left out of
the search, so the test set stays unseen. Output results: each combination
with its mean and standard deviation of the score over the folds, ranked;
output best: the best settings, to copy into Train prediction model.
"""
import itertools

import numpy as np

from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, columns, per_value, result, table
from ml_common import ALGORITHMS, Learning, Scores, fit_trees, predict
from ml_grow import Rows

GRID = {"max_depth": [2, 3, 5, 8, None], "trees": [50, 100, 300], "learning_rate": [0.03, 0.1, 0.3]}


async def run(params, ctx, inputs=None):
    from sklearn.model_selection import KFold, StratifiedKFold

    data = table(inputs, "ml.tune")
    feats = columns(data, params.get("features"), "features")
    alg = params.get("algorithm", "forest")
    if alg not in ALGORITHMS or alg == "linear":
        raise ValueError("algorithm: tune tree, forest or boosting (a linear model has no settings to tune)")
    seed, sc = int(params.get("seed", 1)), params.get("split_column")
    if sc:
        column(data, sc, "split column")

    def side(b):
        return np.array(per_value(lambda v: np.nan if str(v).strip().lower() == "test" else 0.0, b[sc]), dtype=float)

    L = await Learning(data, feats, params.get("target"), params.get("task", "auto")).read(ctx.store, side if sc else None)
    task, classes = L.task, L.classes
    grid = {"max_depth": list(params.get("max_depth_values") or GRID["max_depth"])}
    if alg != "tree":
        grid["trees"] = [int(v) for v in (params.get("trees_values") or GRID["trees"])]
    if alg == "boosting":
        grid["learning_rate"] = [float(v) for v in (params.get("learning_rate_values") or GRID["learning_rate"])]
    grid["max_depth"] = [None if v in (None, 0, "", "none") else int(v) for v in grid["max_depth"]]
    combos = [dict(zip(grid, c)) for c in itertools.product(*grid.values())]
    budget = int(params.get("budget", 20))
    if params.get("search", "grid") == "random" and budget < len(combos):
        pick = np.random.default_rng(seed).choice(len(combos), budget, replace=False)
        combos = [combos[i] for i in sorted(pick)]
    folds = int(params.get("folds", 5))
    cv = (StratifiedKFold if task == "classification" else KFold)(n_splits=folds, shuffle=True, random_state=seed)
    y, at = np.empty(L.n, dtype=np.int32 if classes else np.int8), 0
    for b in L:
        n = int((~np.isnan(b["y"])).sum())
        y[at:at + n] = b["y"][~np.isnan(b["y"])] if classes else 0
        at += n
    y = y[:at]
    fold = np.empty(at, dtype=np.int32)  # the fold of every row with an outcome
    for i, (_, rows) in enumerate(cv.split(np.zeros((at, 1), dtype=np.int8), y)):
        fold[rows] = i
    parts, at = ctx.store.keep(L.rows.schema), 0
    for b in L:
        b = b.filter(~np.isnan(b["y"]))
        parts.add(Batch(b.schema, {**b.columns, "mark": fold[at:at + b.num_rows].astype(float)}))
        at += b.num_rows
    spec = L.fit(lambda: iter(parts), drop_first=False)
    scores = np.zeros((len(combos), folds))
    for f in range(folds):
        def train():
            return (g for g in (b.filter(b["mark"] != f) for b in parts) if g.num_rows)

        ready = Rows(ctx.store, lambda: ((L.matrix(b), b["y"]) for b in train()), L.binary) if alg != "forest" else None
        for i, c in enumerate(combos):
            m = fit_trees(train, L, len(classes) if classes else None, alg, ctx.store, seed, c["max_depth"], c.get("trees", 100), c.get("learning_rate", 0.1), ready)
            meta = {"task": task, "algorithm": alg, "classes": classes, "rate": m.rate, "init": m.init, "per_stage": m.per_stage,
                    "trees": {t: (v.left, v.right, v.feature, v.threshold, v.value) for t, v in enumerate(m.trees)}}
            S = Scores(ctx.store, meta)
            for b in parts:
                b = b.filter(b["mark"] == f)
                if b.num_rows:
                    S.add(b["y"], *predict(meta, L.matrix(b)))
            scores[i, f] = S.score()
    rows = [[c.get("max_depth"), c.get("trees"), c.get("learning_rate"), float(s.mean()), float(s.std(ddof=1)), folds] for c, s in zip(combos, scores)]
    order = sorted(range(len(rows)), key=lambda i: -rows[i][3])
    for r, i in enumerate(order):
        rows[i].append(r + 1)
    rows = [rows[i] for i in order]
    best = rows[0]
    metric = "r_squared" if task == "regression" else "accuracy"
    return {"results": result([("max_depth", NUMBER), ("trees", NUMBER), ("learning_rate", NUMBER), (f"mean_{metric}", NUMBER), ("sd", NUMBER), ("folds", NUMBER), ("rank", NUMBER)], rows),
            "best": result([("setting", STRING), ("value", STRING)], [["algorithm", alg], ["max_depth", "none" if best[0] is None else str(best[0])],
                                                                      ["trees", "" if best[1] is None else str(best[1])], ["learning_rate", "" if best[2] is None else str(best[2])],
                                                                      [f"mean_{metric}", f"{best[3]:.4f}"], ["combinations tried", str(len(rows))]])}
