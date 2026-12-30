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
functions here walk the trees with the float32 comparison they were grown with.
"""
import json
import math

import numpy as np

from fit_common import Levels, Moments, Triangle, climb, logit_parts, pieces, solve
from qstudio.keytable import KeyTable
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import categories, column, columns, numbers, result

MODEL_COLS = [("part", STRING), ("name", STRING), ("value", STRING), ("tree", NUMBER), ("node", NUMBER), ("left", NUMBER),
              ("right", NUMBER), ("feature", NUMBER), ("threshold", NUMBER), ("values", STRING)]
ALGORITHMS = ("linear", "tree", "forest", "boosting")


# ------------------------------------------------------------------ features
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
            levels, codes = categories(T, s["name"])
            known = set(s["levels"]) | {s.get("first")}
            unknown += sum(int((codes == i).sum()) for i, lv in enumerate(levels) if lv not in known)
            for lv in s["levels"]:
                parts.append((codes == levels.index(lv)).astype(float) if lv in levels else np.zeros(T.num_rows))
    X = np.column_stack(parts) if parts else np.empty((T.num_rows, 0))
    return X, unknown


TASKS = ("auto", "regression", "classification")


class Learning:
    """The rows to learn from, kept as numbers: the features (of a text the number of its label), the outcome
    and a mark. mark(b, y): a number per row, such as which rows are for testing (NaN: leave the row out)."""

    def __init__(self, data, features, target, task):
        self.data, self.features, self.target, self.task = data, columns(data, features, "features"), column(data, target, "target"), task
        self.levels = [None if data.schema[f].type == NUMBER else Levels() for f in self.features]

    async def read(self, store, mark=None):
        text, answers, few = self.data.schema[self.target].type == STRING, Levels(), set()
        schema = Schema([Field(f"f{i}", NUMBER) for i in range(len(self.features))] + [Field("y", NUMBER), Field("mark", NUMBER)])
        kept = store.keep(schema)
        async for b in self.data:
            cols = {f"f{i}": numbers(b, f) if lv is None else lv.codes(b[f]).astype(float) for i, (f, lv) in enumerate(zip(self.features, self.levels))}
            y = answers.codes(b[self.target]).astype(float) if text else numbers(b, self.target)
            if text:
                y[y < 0] = np.nan
            elif len(few) <= 2:
                few.update(np.unique(y[~np.isnan(y)]).tolist())
            m = mark(b) if mark else np.zeros(b.num_rows)
            kept.add(Batch(schema, {**cols, "y": y, "mark": m}).filter(~np.isnan(m)))
        if self.task == "auto":
            self.task = "classification" if text or len(few) <= 2 else "regression"
        self.classes = None
        if self.task == "regression":
            if text:
                raise ValueError(f"target: regression needs a number column; '{self.target}' is text (choose classification)")
        else:
            if not text:
                for b in kept:
                    answers.codes(b["y"])
            self.classes, rank = answers.sorted()
            if len(self.classes) < 2:
                raise ValueError(f"target: '{self.target}' has fewer than two classes")
            coded, rank = store.keep(schema), np.where(rank < 0, np.nan, rank)
            for b in kept:
                c = answers.codes(b["y"]) if not text else np.where(np.isnan(b["y"]), -1, b["y"]).astype(np.intp)
                coded.add(Batch(schema, {**b.columns, "y": rank[c]}))
            kept = coded
        self.rows, self.n = kept, kept.num_rows
        return self

    def __iter__(self):
        return iter(self.rows)

    def fit(self, use, drop_first):
        """The encoding, learnt on the rows of use(): number columns keep their value (a missing value becomes the mean),
        text columns become 0/1 columns per value (without the first value for linear models, which have a constant)."""
        p = len(self.features)
        total, count = np.zeros(p), np.zeros(p)
        seen = [None if lv is None else np.zeros(len(lv.place) + 1) for lv in self.levels]
        for b in use():
            for i, lv in enumerate(self.levels):
                a = b[f"f{i}"]
                if lv is None:
                    ok = ~np.isnan(a)
                    total[i], count[i] = total[i] + a[ok].sum(), count[i] + ok.sum()
                else:
                    seen[i] += np.bincount(a.astype(np.intp) + 1, minlength=len(seen[i]))
        self.spec, self.plan = [], []
        for i, (f, lv) in enumerate(zip(self.features, self.levels)):
            if lv is None:
                self.spec.append({"name": f, "kind": "number", "fill": float(total[i] / count[i]) if count[i] else 0.0})
                self.plan.append((i, None))
                continue
            here = sorted(v for v, c in lv.place.items() if seen[i][c + 1])
            use_ = here[1:] if drop_first and len(here) > 1 else here
            self.spec.append({"name": f, "kind": "category", "levels": use_, "first": here[0] if here else None})
            self.plan += [(i, lv.place[v]) for v in use_]
        self.names, self.binary = encoded_names(self.spec), [c is not None for _, c in self.plan]
        return self.spec

    def matrix(self, b, extra=0):
        X = np.empty((b.num_rows, len(self.plan) + extra))
        for j, (i, code) in enumerate(self.plan):
            a = b[f"f{i}"]
            X[:, j] = np.where(np.isnan(a), self.spec[i]["fill"], a) if code is None else a == code
        return X


# ------------------------------------------------------------------ training
class Fitted:
    """A trained model: coef and constant of a linear one, or the trees with what the features brought."""

    coef = constant = init = rate = importance = None
    per_stage, trees = 1, ()


def fit_linear(use, L, classes):
    """Least squares, or a logistic regression without penalty at its best fit."""
    p, out, about = len(L.plan), Fitted(), Moments(len(L.plan))
    if not classes:
        tri, mean = Triangle(p + 2), Moments(p + 1)
        for b in use():
            X = L.matrix(b, extra=1)
            X[:, -1] = b["y"]
            mean.add(X)
            tri.add(np.column_stack([np.ones(len(X)), X]))
        R = tri.matrix()[1:, 1:]  # the columns minus their means
        b, _, _ = solve(R[:, :p], R[:, p])
        out.coef, out.constant, out.sd = b[None], np.array([mean.mean[p] - mean.mean[:p] @ b]), np.sqrt(np.diag(mean.S)[:p] / mean.n)
        return out
    for b in use():
        about.add(L.matrix(b))
    out.sd = np.sqrt(np.diag(about.S) / about.n)
    size = np.where(out.sd > 0, out.sd, 1.0)

    def blocks():
        for b in use():
            for s in pieces(b, p + 1):
                yield np.column_stack([np.ones(s.num_rows), (L.matrix(s) - about.mean) / size]), s["y"], None

    b, *_ = climb(logit_parts(blocks, classes, p + 1), np.zeros((classes - 1) * (p + 1)))
    B = b.reshape(classes - 1, p + 1)
    B[:, 1:] /= size
    B[:, 0] -= B[:, 1:] @ about.mean
    if classes > 2:  # every class its own line; together they come to 0
        B = np.concatenate([np.zeros((1, p + 1)), B])
        B = B - B.mean(axis=0)
    out.coef, out.constant = B[:, 1:], B[:, 0]
    return out


def fit_trees(use, L, classes, algorithm, store, seed, depth, trees, rate, rows=None):
    """tree and boosting grow from rows in blocks (ml_grow.py), forest in scikit-learn with all rows in memory as
    float32. depth None: grow until the leaves are pure. rows: the Rows of an earlier call with the same use()."""
    from ml_grow import Boosting, Rows, grow

    out = Fitted()
    if algorithm == "forest":
        from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor

        n, at = sum(b.num_rows for b in use()), 0
        X, y = np.empty((n, len(L.plan)), dtype=np.float32), np.empty(n)
        for b in use():
            X[at:at + b.num_rows], y[at:at + b.num_rows] = L.matrix(b), b["y"]
            at += b.num_rows
        m = (RandomForestClassifier if classes else RandomForestRegressor)(n_estimators=int(trees), max_depth=depth, random_state=seed)
        m.fit(X, y.astype(int) if classes else y)
        out.trees, out.importance = [_forest_tree(e.tree_, classes) for e in m.estimators_], m.feature_importances_
        return out
    rows = rows or Rows(store, lambda: ((L.matrix(b), b["y"]) for b in use()), L.binary)
    if algorithm == "tree":
        tree, _ = grow(rows, lambda: (y for _, y in rows), classes or 0, depth)
        gain = tree.importance(rows.p)
        out.trees, out.importance = [tree], gain / gain.sum() if gain.sum() > 0 else gain
        return out
    b = Boosting(rows, classes or 0, int(trees), depth, float(rate))
    out.trees, out.importance, out.init, out.per_stage, out.rate = b.trees, b.importance, b.init, b.per_stage, float(rate)
    return out


class _forest_tree:  # noqa: N801
    """A tree of scikit-learn with the names of ml_grow.Tree."""

    def __init__(self, t, classes):
        self.left, self.right, self.feature, self.threshold = t.children_left, t.children_right, t.feature, t.threshold
        v = t.value[:, 0, :] if classes else t.value[:, :, 0]
        self.value = v / v.sum(axis=1, keepdims=True) if classes else v


def export(m, task, algorithm, target, classes, spec):
    """The trained model as model-table rows."""
    meta = {"task": task, "algorithm": algorithm, "target": target, "classes": classes, "features": spec, "format": 1}
    rows = []
    if algorithm == "linear":
        rows.append(["coef", "(constant)", "", None, None, None, None, None, None, ";".join(repr(float(x)) for x in m.constant)])
        for j, n in enumerate(encoded_names(spec)):
            rows.append(["coef", n, "", None, None, None, None, j, None, ";".join(repr(float(x)) for x in m.coef[:, j])])
    if algorithm == "boosting":
        meta["rate"], meta["init"], meta["per_stage"] = m.rate, [float(x) for x in m.init], m.per_stage
    for t, tree in enumerate(m.trees):
        for i, (l, r, f, c, v) in enumerate(zip(tree.left.tolist(), tree.right.tolist(), tree.feature.tolist(), tree.threshold.tolist(), tree.value.tolist())):
            rows.append(["node", "", "", t, i, l, r, f, c, ";".join(map(repr, v))])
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
class Scores:
    """How well predictions fit, added up block by block. rows(): [(metric, value)]."""

    def __init__(self, store, meta):
        self.cls, self.classes = meta["task"] == "classification", meta["classes"]
        if self.cls:
            K = len(self.classes)
            self.seen, self.log = np.zeros((K, K)), 0.0  # actual x predicted
            self.by_score = KeyTable(store, [NUMBER], ["sum", "sum"]) if K == 2 else None  # rows of the first and the second class
        else:
            self.y, self.sums = Moments(1), np.zeros(4)

    def add(self, y, pred, P):
        ok = ~np.isnan(y)
        if not ok.all():
            y, pred, P = y[ok], pred[ok], None if P is None else P[ok]
        if not self.cls:
            e, nz = pred - y, y != 0
            self.y.add(y[:, None])
            self.sums += [np.abs(e).sum(), (e ** 2).sum(), np.abs(e[nz] / y[nz]).sum(), nz.sum()]
            return
        K, y = len(self.classes), y.astype(np.intp)
        self.seen += np.bincount(y * K + pred.astype(np.intp), minlength=K * K).reshape(K, K)
        self.log += float(np.log(np.clip(P[np.arange(len(y)), y], 1e-15, 1)).sum())
        if K == 2:
            self.by_score.add([P[:, 1]], [1.0 - y, 1.0 * y])

    def auc(self):
        """Area under the ROC curve: the chance a random positive scores above a random negative (ties count half)."""
        n0, n1 = self.seen.sum(axis=1)
        if not n1 or not n0:
            return float("nan")
        pairs = below = 0.0
        for (_,), (a, b) in self.by_score.blocks():
            under = below + np.cumsum(a) - a
            pairs += float(b @ (under + a / 2))
            below = under[-1] + a[-1]
        return float(pairs / (n1 * n0))

    @property
    def n(self):
        return int(self.seen.sum()) if self.cls else self.y.n

    def rows(self):
        n = self.n or float("nan")
        if not self.cls:
            (a, s, r, nz), ss = self.sums.tolist(), float(self.y.S[0, 0])
            return [("n", self.n), ("r_squared", 1 - s / ss if ss else float("nan")), ("mae", a / n), ("rmse", math.sqrt(s / n)), ("mape", 100 * r / nz if nz else float("nan"))]
        hit, own, said = np.diag(self.seen), self.seen.sum(axis=1), self.seen.sum(axis=0)
        with np.errstate(divide="ignore", invalid="ignore"):
            rec, prec = hit / own, np.where(said > 0, hit / said, 0.0)
            f1 = np.where((prec + rec > 0) & (own > 0), 2 * prec * rec / (prec + rec), 0.0)
        out = [("n", self.n), ("accuracy", float(hit.sum() / n)), ("balanced_accuracy", float(np.nanmean(rec)) if self.n else float("nan"))]
        if len(self.classes) == 2:
            out += [("precision", float(prec[1])), ("recall", float(rec[1])), ("f1", float(f1[1])), ("auc", self.auc())]
        else:
            out += [("precision_macro", float(np.mean(prec))), ("recall_macro", float(np.nanmean(rec)) if self.n else float("nan")), ("f1_macro", float(np.mean(f1)))]
        return [*out, ("log_loss", -self.log / n)]

    def score(self):
        """One number where higher is better: R² for regression, accuracy for classification."""
        if self.cls:
            return float(np.trace(self.seen) / self.seen.sum()) if self.n else float("nan")
        ss = float(self.y.S[0, 0])
        return 1 - float(self.sums[1]) / ss if ss else float("nan")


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
