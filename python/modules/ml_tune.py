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

Kind combine. The test rows of a split column from data.split are left out of
the search, so the test set stays unseen. Output results: each combination
with its mean and standard deviation of the score over the folds, ranked;
output best: the best settings, to copy into Train prediction model.
"""
import itertools

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, keep_rows, result, table
from ml_common import ALGORITHMS, encode, encode_fit, make, target_of

GRID = {"max_depth": [2, 3, 5, 8, None], "trees": [50, 100, 300], "learning_rate": [0.03, 0.1, 0.3]}


def combine(params, ctx, inputs=None):
    from sklearn.model_selection import KFold, StratifiedKFold, cross_val_score

    T = table(inputs, "ml.tune")
    feats = columns(T, params.get("features"), "features")
    alg = params.get("algorithm", "forest")
    if alg not in ALGORITHMS or alg == "linear":
        raise ValueError("algorithm: tune tree, forest or boosting (a linear model has no settings to tune)")
    seed = int(params.get("seed", 1))
    sc = params.get("split_column")
    if sc:
        column(T, sc, "split column")
        T = keep_rows(T, np.array([i for i, v in enumerate(T[sc].tolist()) if str(v).strip().lower() != "test"], dtype=int))
    task, y, classes = target_of(T, params.get("target"), params.get("task", "auto"))
    ok = ~np.isnan(y)
    T, y = keep_rows(T, np.nonzero(ok)[0]), y[ok]
    spec = encode_fit(T, feats, drop_first=False)
    X, _ = encode(T, spec)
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
    if len(combos) > 200:
        raise ValueError(f"{len(combos)} combinations is too many; use random search with a budget")
    folds = int(params.get("folds", 5))
    cv = (StratifiedKFold if task == "classification" else KFold)(n_splits=folds, shuffle=True, random_state=seed)
    yy = y.astype(int) if task == "classification" else y
    rows = []
    for c in combos:
        m = make(task, alg, seed, None, c.get("trees", 100), c.get("learning_rate", 0.1))
        m.set_params(max_depth=c["max_depth"])  # None: grow until the leaves are pure
        s = cross_val_score(m, X, yy, cv=cv, scoring="r2" if task == "regression" else "accuracy")
        rows.append([c.get("max_depth"), c.get("trees"), c.get("learning_rate"), float(s.mean()), float(s.std(ddof=1)), folds])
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
