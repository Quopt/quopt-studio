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
"""ml.train — train a regression or classification model on part of the rows
and test it on the rest.

Kind combine. Algorithms (scikit-learn): linear (linear or logistic
regression without penalty), tree, forest (random forest) and boosting
(gradient boosting). The rows are split at random (stratified by class for
classification) unless a split column from data.split says which rows are
train and which test. Outputs: model (the model as a table, for Score new
data, Evaluate model and Explain model), predictions (every row with its
split, actual value and prediction), metrics (train against test: a large
gap is overfitting) and importance (per feature).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, keep_rows, result, table, with_columns
from ml_common import ALGORITHMS, encode, encode_fit, encoded_names, export, load, make, metrics, pred_columns, predict, target_of


def split_rows(T, params, y, task, seed):
    """Boolean mask of the test rows."""
    sc = params.get("split_column")
    if sc:
        column(T, sc, "split column")
        v = [str(x).strip().lower() for x in T[sc].tolist()]
        test = np.array([x == "test" for x in v])
        if not test.any() or not any(x == "train" for x in v):
            raise ValueError(f"split column: '{sc}' must hold the values train and test (as Split data makes)")
        return test
    share = float(params.get("test_share", 0.25))
    if not 0 <= share < 1:
        raise ValueError("test share: from 0 (no test set) to below 1")
    rng = np.random.default_rng(seed)
    test = np.zeros(len(y), dtype=bool)
    if share == 0:
        return test
    groups = [np.nonzero(y == k)[0] for k in np.unique(y[~np.isnan(y)])] if task == "classification" else [np.nonzero(~np.isnan(y))[0]]
    for g in groups:  # stratified: each class keeps its share in both sets
        g = rng.permutation(g)
        test[g[:int(round(share * len(g)))]] = True
    return test


def combine(params, ctx, inputs=None):
    T = table(inputs, "ml.train")
    target = params.get("target")
    feats = columns(T, params.get("features"), "features")
    if target in feats:
        raise ValueError("features: the target cannot also be a feature")
    alg = params.get("algorithm", "forest")
    if alg not in ALGORITHMS:
        raise ValueError(f"algorithm must be one of {', '.join(ALGORITHMS)}")
    seed = int(params.get("seed", 1))
    task, y, classes = target_of(T, target, params.get("task", "auto"))
    test = split_rows(T, params, y, task, seed)
    train = ~test & ~np.isnan(y)
    if train.sum() < 5:
        raise ValueError(f"fewer than 5 training rows with a target value ({int(train.sum())})")
    spec = encode_fit(keep_rows(T, np.nonzero(train)[0]), feats, drop_first=alg == "linear")
    X, _ = encode(T, spec)
    m = make(task, alg, seed, params.get("max_depth"), params.get("trees", 100), params.get("learning_rate", 0.1))
    m.fit(X[train], y[train].astype(int) if task == "classification" else y[train])
    M = export(m, task, alg, target, classes, spec, X)
    meta = load(M)
    pred, P = predict(meta, X)
    rows = []
    for name, mask in (("train", train), ("test", test & ~np.isnan(y))):
        if mask.any():
            rows += [[name, k, v] for k, v in metrics(meta, y[mask], pred[mask], P[mask] if P is not None else None)]
    names = encoded_names(spec)
    if alg == "linear":
        sd = X[train].std(axis=0)
        raw = np.abs(np.atleast_2d(m.coef_)).sum(axis=0) * sd  # standardised size of each coefficient
    else:
        raw = m.feature_importances_
    imp = {}
    for n, v in zip(names, raw):
        imp[n.split("=")[0] if n not in feats else n] = imp.get(n.split("=")[0] if n not in feats else n, 0.0) + float(v)
    tot = sum(imp.values()) or 1.0
    importance = sorted(([f, imp.get(f, 0.0) / tot] for f in feats), key=lambda r: -r[1])
    split = np.array(["test" if t else "train" for t in test], dtype=object)
    out = with_columns(T, [("split", STRING, split), *pred_columns(meta, pred, P)])
    ctx.note(task=task, algorithm=alg, train_rows=int(train.sum()), test_rows=int((test & ~np.isnan(y)).sum()))
    return {"model": M, "predictions": out,
            "metrics": result([("set", STRING), ("metric", STRING), ("value", NUMBER)], rows),
            "importance": result([("feature", STRING), ("importance", NUMBER)], importance)}
