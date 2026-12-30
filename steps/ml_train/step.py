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

Kind `blocks`. Algorithms: linear (linear or logistic regression
without penalty), tree, forest (random forest, scikit-learn) and boosting
(gradient boosting). The rows are split at random (stratified by class for
classification) unless a split column from data.split says which rows are
train and which test. Outputs: model (the model as a table, for Score new
data, Evaluate model and Explain model), predictions (every row with its
split, actual value and prediction), metrics (train against test: a large
gap is overfitting) and importance (per feature).
"""
import numpy as np

from block_common import schema_with
from qstudio.sorter import aligned
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, columns, per_value, result, table, with_columns
from ml_common import ALGORITHMS, Learning, Scores, encoded_names, export, fit_linear, fit_trees, load, pred_columns, predict


def split_rows(rows, share, seed, by_class, n):
    """1 per row of the test set, 0 for the others: a byte per row, because a draw has to know every row."""
    if not 0 <= share < 1:
        raise ValueError("test share: from 0 (no test set) to below 1")
    test, rng = np.zeros(n, dtype=np.int8), np.random.default_rng(seed)
    if share == 0:
        return test
    y = np.empty(n, dtype=np.int32)  # the class; -1: no outcome
    at = 0
    for b in rows:
        y[at:at + b.num_rows] = np.where(np.isnan(b["y"]), -1, b["y"] if by_class else 0)
        at += b.num_rows
    for k in range(int(y.max(initial=-1)) + 1):  # stratified: each class keeps its share in both sets
        g = np.flatnonzero(y == k)
        if len(g):
            g = rng.permutation(g)
            test[g[:int(round(share * len(g)))]] = 1
    return test


async def run(params, ctx, inputs=None):
    data = table(inputs, "ml.train")
    target = params.get("target")
    feats = columns(data, params.get("features"), "features")
    if target in feats:
        raise ValueError("features: the target cannot also be a feature")
    alg = params.get("algorithm", "forest")
    if alg not in ALGORITHMS:
        raise ValueError(f"algorithm must be one of {', '.join(ALGORITHMS)}")
    seed, sc, sides = int(params.get("seed", 1)), params.get("split_column"), set()
    if sc:
        column(data, sc, "split column")

    def side(b):
        v = per_value(lambda x: str(x).strip().lower(), b[sc])
        sides.update(v)
        return np.array([x == "test" for x in v], dtype=float)

    L = await Learning(data, feats, target, params.get("task", "auto")).read(ctx.store, side if sc else None)
    if sc and not {"test", "train"} <= sides:
        raise ValueError(f"split column: '{sc}' must hold the values train and test (as Split data makes)")
    task, classes = L.task, L.classes
    if not sc:
        test, marked, at = split_rows(L, float(params.get("test_share", 0.25)), seed, task == "classification", L.n), ctx.store.keep(L.rows.schema), 0
        for b in L:
            marked.add(Batch(b.schema, {**b.columns, "mark": test[at:at + b.num_rows].astype(float)}))
            at += b.num_rows
        L.rows = marked

    def train():
        for b in L:
            got = b.filter((b["mark"] == 0) & ~np.isnan(b["y"]))
            if got.num_rows:
                yield got

    n_train = sum(b.num_rows for b in train())
    if n_train < 5:
        raise ValueError(f"fewer than 5 training rows with a target value ({n_train})")
    spec = L.fit(train, drop_first=alg == "linear")
    if alg == "linear":
        m = fit_linear(train, L, len(classes) if classes else None)
        raw = np.abs(m.coef).sum(axis=0) * m.sd  # standardised size of each coefficient
    else:
        depth = int(params["max_depth"]) if params.get("max_depth") else {"tree": 5, "boosting": 3}.get(alg)
        m = fit_trees(train, L, len(classes) if classes else None, alg, ctx.store, seed, depth, params.get("trees", 100), params.get("learning_rate", 0.1))
        raw = m.importance
    model = export(m, task, alg, target, classes, spec)
    meta = load(model)
    new = [(n, t) for n, t, _ in pred_columns(meta, np.zeros(0), np.zeros((0, len(classes or []))))]
    kept = ctx.store.keep(Schema([Field(n, NUMBER) for n in ("mark", "pred", *[f"P{i}" for i in range(len(classes or []))])]))
    scores = [("train", Scores(ctx.store, meta)), ("test", Scores(ctx.store, meta))]
    for b in L:
        pred, P = predict(meta, L.matrix(b))
        kept.add(Batch(kept.schema, {"mark": b["mark"], "pred": pred.astype(float), **({} if P is None else {f"P{i}": P[:, i] for i in range(P.shape[1])})}))
        for i, (_, s) in enumerate(scores):
            mine = b["mark"] == i
            s.add(b["y"][mine], pred[mine], None if P is None else P[mine])
    rows = [[name, k, v] for name, s in scores if s.n for k, v in s.rows()]
    imp = {}
    for n, v in zip(encoded_names(spec), raw):
        imp[n.split("=")[0] if n not in feats else n] = imp.get(n.split("=")[0] if n not in feats else n, 0.0) + float(v)
    tot = sum(imp.values()) or 1.0
    importance = sorted(([f, imp.get(f, 0.0) / tot] for f in feats), key=lambda r: -r[1])
    sets = np.array(["train", "test"], dtype=object)

    def start():
        take = aligned(kept)

        def add(b):
            r = take(b.num_rows)
            P = np.column_stack([r[f"P{i}"] for i in range(len(classes))]) if classes else None
            return with_columns(b, [("split", STRING, sets[r["mark"].astype(np.intp)]), *pred_columns(meta, r["pred"], P)])

        return add

    ctx.note(task=task, algorithm=alg, train_rows=n_train, test_rows=scores[1][1].n)
    return {"model": model, "predictions": data.map(schema_with(data.schema, [("split", STRING), *new]), start),
            "metrics": result([("set", STRING), ("metric", STRING), ("value", NUMBER)], rows),
            "importance": result([("feature", STRING), ("importance", NUMBER)], importance)}
