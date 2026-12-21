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
"""Shared helpers of the machine-learning steps (Phase 2, A19).

A trained model travels between steps as an ordinary table (output `model` of
ml.train), never as pickled code: meta rows (task, algorithm, target, classes,
the feature encoding), coefficient rows for linear and logistic models, and
node rows for decision trees, random forests and gradient boosting. Anyone can
read it, the assistant can explain it, and scoring needs only NumPy: the
functions here walk the same trees scikit-learn grew, with the same float32
comparison, so the predictions are identical.
"""
import json
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, numbers, result

MODEL_COLS = [("part", STRING), ("name", STRING), ("value", STRING), ("tree", NUMBER), ("node", NUMBER), ("left", NUMBER),
              ("right", NUMBER), ("feature", NUMBER), ("threshold", NUMBER), ("values", STRING)]
ALGORITHMS = ("linear", "tree", "forest", "boosting")


# ------------------------------------------------------------------ features
def encode_fit(T, features, drop_first):
    """The encoding of the features, learnt on the training rows: number
    columns keep their value (a missing value becomes the training mean),
    text columns become 0/1 columns per value (without the first value for
    linear models, which have a constant)."""
    spec = []
    for f in features:
        column(T, f, "features")
        if T.schema[f].type == NUMBER:
            x = numbers(T, f)
            m = float(np.nanmean(x)) if np.isfinite(x).any() else 0.0
            spec.append({"name": f, "kind": "number", "fill": m})
        else:
            levels = sorted({label(v) for v in T[f].tolist() if not is_missing(v)})
            if len(levels) > 200:
                raise ValueError(f"features: '{f}' has {len(levels)} different values; group them first (data.recode) or leave it out")
            spec.append({"name": f, "kind": "category", "levels": levels[1:] if drop_first and len(levels) > 1 else levels, "first": levels[0] if levels else None})
    return spec


def encoded_names(spec):
    out = []
    for s in spec:
        out += [s["name"]] if s["kind"] == "number" else [f"{s['name']}={lv}" for lv in s["levels"]]
    return out


def encode(T, spec):
    """X for the rows of T; unknown text values get 0 in every column of that feature."""
    parts, unknown = [], 0
    for s in spec:
        if s["name"] not in T.schema:
            raise ValueError(f"data: the model needs column '{s['name']}', which this table lacks")
        if s["kind"] == "number":
            if T.schema[s["name"]].type != NUMBER:
                raise ValueError(f"data: '{s['name']}' must be a number column, as when the model was trained")
            x = numbers(T, s["name"])
            parts.append(np.where(np.isnan(x), s["fill"], x))
        else:
            vals = [None if is_missing(v) else label(v) for v in T[s["name"]].tolist()]
            known = set(s["levels"]) | {s.get("first")}
            unknown += sum(1 for v in vals if v is not None and v not in known)
            for lv in s["levels"]:
                parts.append(np.array([1.0 if v == lv else 0.0 for v in vals]))
    X = np.column_stack(parts) if parts else np.empty((T.num_rows, 0))
    return X, unknown


def target_of(T, target, task):
    """(task, y, classes): y as numbers for regression, as class indices for classification."""
    column(T, target, "target")
    if task == "auto":
        vals = [v for v in T[target].tolist() if not is_missing(v)]
        task = "classification" if T.schema[target].type == STRING or len(set(vals)) <= 2 else "regression"
    if task == "regression":
        if T.schema[target].type != NUMBER:
            raise ValueError(f"target: regression needs a number column; '{target}' is text (choose classification)")
        return task, numbers(T, target), None
    labs = [None if is_missing(v) else label(v) for v in T[target].tolist()]
    classes = sorted({v for v in labs if v is not None})
    if len(classes) < 2:
        raise ValueError(f"target: '{target}' has fewer than two classes")
    if len(classes) > 50:
        raise ValueError(f"target: '{target}' has {len(classes)} classes; is it really a category?")
    idx = {c: i for i, c in enumerate(classes)}
    return task, np.array([np.nan if v is None else idx[v] for v in labs]), classes


# ------------------------------------------------------------------ training
def make(task, algorithm, seed, depth=None, trees=100, rate=0.1):
    from sklearn.ensemble import GradientBoostingClassifier, GradientBoostingRegressor, RandomForestClassifier, RandomForestRegressor
    from sklearn.linear_model import LinearRegression, LogisticRegression
    from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
    cls = task == "classification"
    depth = int(depth) if depth else None
    if algorithm == "linear":
        return LogisticRegression(C=np.inf, max_iter=5000) if cls else LinearRegression()
    if algorithm == "tree":
        return (DecisionTreeClassifier if cls else DecisionTreeRegressor)(max_depth=depth or 5, random_state=seed)
    if algorithm == "forest":
        return (RandomForestClassifier if cls else RandomForestRegressor)(n_estimators=int(trees), max_depth=depth, random_state=seed)
    if algorithm == "boosting":
        return (GradientBoostingClassifier if cls else GradientBoostingRegressor)(n_estimators=int(trees), max_depth=depth or 3, learning_rate=float(rate), random_state=seed)
    raise ValueError(f"algorithm must be one of {', '.join(ALGORITHMS)}")


def _nodes(t, k, est, cls_tree):
    tr = est.tree_
    rows = []
    for i in range(tr.node_count):
        v = tr.value[i]
        if cls_tree:
            v = v[0] / v[0].sum() if v[0].sum() else v[0]
        else:
            v = v[:, 0]
        rows.append(["node", "", "", t, i, int(tr.children_left[i]), int(tr.children_right[i]), int(tr.feature[i]),
                     float(tr.threshold[i]), ";".join(repr(float(x)) for x in np.ravel(v))])
    return rows


def export(m, task, algorithm, target, classes, spec, X):
    """The fitted scikit-learn model as model-table rows."""
    meta = {"task": task, "algorithm": algorithm, "target": target, "classes": classes, "features": spec, "format": 1}
    rows = []
    names = encoded_names(spec)
    if algorithm == "linear":
        coef = np.atleast_2d(m.coef_)
        icpt = np.atleast_1d(m.intercept_)
        rows.append(["coef", "(constant)", "", None, None, None, None, None, None, ";".join(repr(float(x)) for x in icpt)])
        for j, n in enumerate(names):
            rows.append(["coef", n, "", None, None, None, None, j, None, ";".join(repr(float(x)) for x in coef[:, j])])
    elif algorithm == "tree":
        rows += _nodes(0, 0, m, task == "classification")
    elif algorithm == "forest":
        for t, est in enumerate(m.estimators_):
            rows += _nodes(t, 0, est, task == "classification")
    else:
        meta["rate"] = float(m.learning_rate)
        meta["init"] = [float(x) for x in np.ravel(m._raw_predict_init(X[:1])[0])]
        K = m.estimators_.shape[1]
        meta["per_stage"] = K
        for s in range(m.estimators_.shape[0]):
            for k in range(K):
                rows += _nodes(s * K + k, k, m.estimators_[s, k], False)
    head = [["meta", k, json.dumps(v, ensure_ascii=False), None, None, None, None, None, None, None] for k, v in meta.items()]
    return result(MODEL_COLS, head + rows)


# ------------------------------------------------------------------ scoring
def load(M):
    """The model table back as a dict (meta, coef, trees)."""
    need = {n for n, _ in MODEL_COLS}
    if not need <= set(M.schema.names):
        raise ValueError("model: connect the model output of Train prediction model (ml.train)")
    part, name, value = M["part"].tolist(), M["name"].tolist(), M["value"].tolist()
    meta = {n: json.loads(v) for p, n, v in zip(part, name, value) if p == "meta"}
    if meta.get("format") != 1:
        raise ValueError("model: unknown model format; train the model again")
    vals = M["values"].tolist()
    coef = [(n, [float(x) for x in v.split(";")]) for p, n, v in zip(part, name, vals) if p == "coef"]
    trees = {}
    tree, node, left, right, feat, thr = (np.asarray(M[c], dtype=float) for c in ("tree", "node", "left", "right", "feature", "threshold"))
    for i, p in enumerate(part):
        if p == "node":
            trees.setdefault(int(tree[i]), []).append((int(node[i]), int(left[i]), int(right[i]), int(feat[i]), thr[i], [float(x) for x in vals[i].split(";")]))
    packed = {}
    for t, rows in trees.items():
        rows.sort()
        packed[t] = (np.array([r[1] for r in rows]), np.array([r[2] for r in rows]), np.array([r[3] for r in rows]),
                     np.array([r[4] for r in rows]), np.array([r[5] for r in rows]))
    meta["coef"], meta["trees"] = coef, packed
    return meta


def _walk(tree, X32):
    left, right, feat, thr, val = tree
    node = np.zeros(len(X32), dtype=int)
    active = left[node] != -1
    while active.any():
        i = np.nonzero(active)[0]
        n = node[i]
        go_left = X32[i, feat[n]] <= thr[n]
        node[i] = np.where(go_left, left[n], right[n])
        active = left[node] != -1
    return val[node]


def predict(meta, X):
    """(prediction, probabilities or None): prediction is a number (regression)
    or a class index (classification); probabilities has one column per class."""
    task, alg = meta["task"], meta["algorithm"]
    cls = task == "classification"
    if alg == "linear":
        b0 = np.array(meta["coef"][0][1])
        B = np.array([c[1] for c in meta["coef"][1:]]).reshape(X.shape[1], -1)
        z = b0 + X @ B
        if not cls:
            return z[:, 0], None
        if z.shape[1] == 1:
            p1 = 1 / (1 + np.exp(-z[:, 0]))
            P = np.column_stack([1 - p1, p1])
        else:
            e = np.exp(z - z.max(axis=1, keepdims=True))
            P = e / e.sum(axis=1, keepdims=True)
        return P.argmax(axis=1), P
    X32 = X.astype(np.float32).astype(np.float64)  # scikit-learn compares in float32
    trees = meta["trees"]
    if alg in ("tree", "forest"):
        V = np.mean([_walk(trees[t], X32) for t in sorted(trees)], axis=0)
        return (V.argmax(axis=1), V) if cls else (V[:, 0], None)
    K, rate = meta["per_stage"], meta["rate"]
    raw = np.tile(np.array(meta["init"]), (len(X), 1)) if K > 1 else np.full((len(X), 1), meta["init"][0])
    for t in sorted(trees):
        raw[:, t % K] += rate * _walk(trees[t], X32)[:, 0]
    if not cls:
        return raw[:, 0], None
    if K == 1:
        p1 = 1 / (1 + np.exp(-raw[:, 0]))
        P = np.column_stack([1 - p1, p1])
    else:
        e = np.exp(raw - raw.max(axis=1, keepdims=True))
        P = e / e.sum(axis=1, keepdims=True)
    return P.argmax(axis=1), P


def predict_table(meta, T):
    X, unknown = encode(T, meta["features"])
    pred, P = predict(meta, X)
    return pred, P, unknown


# ------------------------------------------------------------------ metrics
def auc(y, s):
    """Area under the ROC curve: the chance a random positive scores above a random negative (ties count half)."""
    from scipy.stats import rankdata
    pos = y == 1
    n1, n0 = int(pos.sum()), int((~pos).sum())
    if not n1 or not n0:
        return float("nan")
    r = rankdata(s)
    return float((r[pos].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def regression_metrics(y, p):
    ok = ~np.isnan(y)
    y, p = y[ok], p[ok]
    e = p - y
    ss = float(np.sum((y - y.mean()) ** 2))
    nz = y != 0
    return [("n", len(y)), ("r_squared", 1 - float(np.sum(e ** 2)) / ss if ss else float("nan")), ("mae", float(np.mean(np.abs(e)))),
            ("rmse", float(np.sqrt(np.mean(e ** 2)))), ("mape", 100 * float(np.mean(np.abs(e[nz] / y[nz]))) if nz.any() else float("nan"))]


def classification_metrics(y, pred, P, classes):
    ok = ~np.isnan(y)
    y, pred, P = y[ok].astype(int), pred[ok], P[ok]
    K = len(classes)
    out = [("n", len(y)), ("accuracy", float(np.mean(pred == y)))]
    rec, prec, f1 = [], [], []
    for k in range(K):
        tp = np.sum((pred == k) & (y == k))
        r = tp / np.sum(y == k) if np.sum(y == k) else float("nan")
        pr = tp / np.sum(pred == k) if np.sum(pred == k) else 0.0
        rec.append(r)
        prec.append(pr)
        f1.append(2 * pr * r / (pr + r) if (pr + r) and not math.isnan(r) else 0.0)
    out.append(("balanced_accuracy", float(np.nanmean(rec))))
    if K == 2:
        out += [("precision", float(prec[1])), ("recall", float(rec[1])), ("f1", float(f1[1])), ("auc", auc(y, P[:, 1]))]
    else:
        out += [("precision_macro", float(np.mean(prec))), ("recall_macro", float(np.nanmean(rec))), ("f1_macro", float(np.mean(f1)))]
    pc = np.clip(P[np.arange(len(y)), y], 1e-15, 1)
    out.append(("log_loss", float(-np.mean(np.log(pc)))))
    return out


def metrics(meta, y, pred, P):
    return regression_metrics(y, pred) if meta["task"] == "regression" else classification_metrics(y, pred, P, meta["classes"])


def score(meta, y, pred, P):
    """One number where higher is better: R² for regression, accuracy for classification."""
    m = dict(metrics(meta, y, pred, P))
    return m["r_squared"] if meta["task"] == "regression" else m["accuracy"]


def pred_columns(meta, pred, P, into="prediction"):
    """[(name, type, values)] for with_columns: the prediction, and per class its probability."""
    if meta["task"] == "regression":
        return [(into, NUMBER, pred)]
    cl = meta["classes"]
    cols = [(into, STRING, np.array([cl[int(i)] for i in pred], dtype=object))]
    if len(cl) == 2:
        cols.append((f"probability_{cl[1]}", NUMBER, P[:, 1]))
    else:
        cols += [(f"probability_{c}", NUMBER, P[:, k]) for k, c in enumerate(cl)]
    return cols
