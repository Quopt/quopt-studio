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
"""Statistics from rows in blocks (qstudio/rows.py): the design matrix, least squares
and covariances of a table that never has to be in memory whole. Not a step itself.

- Terms: the columns of a design matrix, as stats_common.design makes them.
- Triangle: least squares by QR, block after block (the R of all rows is the R of
  [R so far; next block]). As accurate as a QR of the whole matrix.
- Moments: means and cross products about the mean (Chan, Golub and LeVeque 1983).
- robust(): covariances with robust, clustered or HAC errors, from sums over blocks.
"""
import numpy as np

from block_common import ROW, group_keys, new_segments
from qstudio.keytable import KeyTable
from qstudio.sorter import aligned
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, is_missing, label, numbers, weights

CELLS = 1 << 19  # a design matrix is made for at most this many numbers at a time


class Levels:
    """The labels of a column, numbered in the order they appear; -1 is a missing value."""

    def __init__(self):
        self.place = {}

    def codes(self, a):
        if a.dtype == object:
            vals = a.tolist()
            here = {v: self._place(v) for v in dict.fromkeys(vals)}
            return np.fromiter(map(here.__getitem__, vals), dtype=np.intp, count=len(vals))
        u, inv = np.unique(a, return_inverse=True)
        return np.array([self._place(v) for v in u.tolist()], dtype=np.intp)[inv] if len(u) else np.zeros(0, dtype=np.intp)

    def _place(self, v):
        return -1 if is_missing(v) else self.place.setdefault(label(v), len(self.place))

    def sorted(self):
        """(labels in sorted order, per number its place in that order, and at the end -1 for missing)."""
        names = sorted(self.place)
        rank = np.full(len(names) + 1, -1, dtype=np.intp)
        rank[[self.place[n] for n in names]] = np.arange(len(names))
        return names, rank


class Terms:
    """The predictors of a model. While the rows come by, read(b) gives a number per
    predictor (for a categorical one the number of its label); after close(), matrix()
    makes the design matrix from those numbers."""

    def __init__(self, data, predictors, categorical=(), reference=None, constant=True, what="p"):
        cats = set(categorical or [])
        self.reference, self.constant = reference or {}, constant
        self.predictors = list(predictors)
        for p in self.predictors:
            column(data, p, "predictors")
        self.levels = [Levels() if p in cats or data.schema[p].type == STRING else None for p in self.predictors]
        self.fields = [Field(f"{what}{i}", NUMBER) for i in range(len(self.predictors))]
        self.keys = [f.name for f in self.fields]
        self.columns = self.predictors  # the columns of the table it reads

    def read(self, b):
        """({name: numbers per row}, keep): keep marks the rows without a missing value."""
        out, keep = {}, np.ones(b.num_rows, dtype=bool)
        for p, lv, k in zip(self.predictors, self.levels, self.keys):
            a = numbers(b, p) if lv is None else lv.codes(b[p]).astype(float)
            keep &= ~np.isnan(a) if lv is None else a >= 0
            out[k] = a
        return out, keep

    def close(self):
        self.names = ["(constant)"] if self.constant else []
        self.plan = []
        for p, lv, k in zip(self.predictors, self.levels, self.keys):
            if lv is None:
                self.plan.append((k, None))
                self.names.append(p)
                continue
            levels, rank = lv.sorted()
            if len(levels) < 2:
                raise ValueError(f"predictors: '{p}' has fewer than two values, so it cannot explain anything")
            ref = label(self.reference[p]) if p in self.reference else levels[0]
            if ref not in levels:
                raise ValueError(f"reference: '{ref}' is not a value of '{p}'. Values: {', '.join(levels[:12])}")
            place = np.arange(len(levels)) - (np.arange(len(levels)) > levels.index(ref))
            place[levels.index(ref)] = -1  # the reference has no column
            self.plan.append((k, (place[rank[:-1]], len(levels) - 1)))
            self.names += [f"{p}={v}" for v in levels if v != ref]
        self.width = len(self.names)
        return self

    def matrix(self, b, extra=0):
        """The design matrix of a block with the columns of read(); extra: room for that many columns at the end."""
        n = b.num_rows
        X = np.zeros((n, self.width + extra))
        j = 0
        if self.constant:
            X[:, 0] = 1
            j = 1
        for k, cat in self.plan:
            a = b[k]
            if cat is None:
                X[:, j] = a
                j += 1
                continue
            at = cat[0][a.astype(np.intp)]
            some = np.flatnonzero(at >= 0)
            X[some, j + at[some]] = 1
            j += cat[1]
        return X

    def over(self, kept, extra=0):
        """[(block, design matrix)] over kept rows, in blocks small enough for the matrix."""
        for b in kept:
            for s in pieces(b, self.width + extra):
                yield s, self.matrix(s, extra)


def pieces(b, width):
    """A block in parts that make a matrix of at most CELLS numbers."""
    step = max(64, CELLS // max(1, width))
    if b.num_rows <= step:
        yield b
        return
    for i in range(0, b.num_rows, step):
        yield Batch(b.schema, {k: a[i:i + step] for k, a in b.columns.items()})


class Triangle:
    """The R of a QR decomposition of all rows added, and with it everything least squares needs."""

    def __init__(self, width):
        self.R, self.n = np.zeros((0, width)), 0
        self.waiting = []
        self.rows = 0

    def add(self, M):
        """Rows of the matrix; for a regression the outcome is the last column(s)."""
        if len(M):
            self.n += len(M)
            self.rows += len(M)
            self.waiting.append(M)
            if self.rows > 4 * M.shape[1] + 256:
                self._reduce()

    def _reduce(self):
        if self.waiting:
            self.R = np.linalg.qr(np.concatenate([self.R, *self.waiting]), mode="r")
            self.waiting, self.rows = [], 0

    def matrix(self):
        self._reduce()
        return self.R

    def rank(self, k):
        """The rank of the first k columns, as np.linalg.matrix_rank finds it on all rows."""
        s = np.linalg.svd(self.matrix()[:, :k], compute_uv=False)
        return int((s > (s.max() if len(s) else 0) * max(self.n, k) * np.finfo(float).eps).sum())

    def solve(self, k, at=None):
        """(b, inverse of X'X, residual sum of squares) of column `at` (the first after the k predictors) on the first k columns."""
        R, at = self.matrix(), k if at is None else at
        return solve(R[:, :k], R[:, at])


def solve(X, y):
    P = np.linalg.pinv(X)
    b = P @ y
    return b, P @ P.T, float(np.sum((y - X @ b) ** 2))


class Moments:
    """Weighted means and cross products of deviations of the columns of a matrix."""

    def __init__(self, width):
        self.n, self.w = 0, 0.0
        self.mean, self.S = np.zeros(width), np.zeros((width, width))

    def add(self, X, w=None):
        if not len(X):
            return
        W = float(len(X)) if w is None else float(w.sum())
        self.n += len(X)
        if not W > 0:
            return
        base = X[0]  # about a row of the block: large numbers keep their digits
        D = X - base
        d = (D.sum(axis=0) if w is None else w @ D) / W
        D = D - d
        m = base + d
        self.S += D.T @ (D if w is None else D * w[:, None])
        total = self.w + W
        e = m - self.mean
        if self.w:
            self.S += np.outer(e, e) * (self.w * W / total)
        self.mean = self.mean + e * (W / total)
        self.w = total

    def var(self, ddof=1):
        with np.errstate(divide="ignore", invalid="ignore"):
            return np.diag(self.S) / (self.w - ddof)

    def corr(self):
        with np.errstate(divide="ignore", invalid="ignore"):
            s = np.sqrt(np.diag(self.S))
            R = np.clip(self.S / s[:, None] / s[None, :], -1, 1)
        np.fill_diagonal(R, np.where(s > 0, 1.0, np.nan))
        return R


# ------------------------------------------------------------------ the rows of a model
ERRORS = ("ordinary", "HC0", "HC1", "HC2", "HC3", "clustered", "HAC")


class Model:
    """The rows a regression uses, kept in blocks: y, w, the numbers of its terms, and extra columns."""

    def __init__(self, terms, rows, total, errors, clusters, lags):
        self.terms, self.rows, self.total, self.errors, self.clusters, self.lags = terms, rows, total, errors, clusters, lags
        self.names, self.k, self.n = terms.names, terms.width, rows.num_rows

    def __iter__(self):
        """(block, X) with b["y"], b["w"] beside the terms."""
        return self.terms.over(self.rows)

    def scores(self, u):
        """What robust() wants, from u(b, X): the factor of X per row in the score."""
        for b, X in self:
            yield X * u(b, X)[:, None], [b[c] for c in self.clusters]


async def prepare(data, params, ctx, step, outcome, extra=(), before=None):
    """The rows of a regression: those with every value and a weight above 0.
    outcome(b): the outcome per row (NaN: missing). extra: {name: read(b)} numbers to keep, that
    must be there. before: called when all rows are read, for a check of the outcome."""
    preds = list(params.get("predictors") or [])
    if not preds:
        raise ValueError("predictors: choose at least one column")
    terms = Terms(data, preds, params.get("categorical"), params.get("reference"), params.get("_constant", True))
    if params.get("weight"):
        column(data, params["weight"], "weight", numeric=True)
    errors = params.get("errors", "ordinary")
    if errors not in ERRORS:
        raise ValueError(f"errors must be one of {', '.join(ERRORS)}")
    cl = []
    if errors == "clustered":
        cl = list(params.get("cluster") or [])
        if not cl or len(cl) > 2:
            raise ValueError("cluster: choose one or two columns that form the clusters")
        for c in cl:
            column(data, c, "cluster")
    extra = dict(extra)
    schema = Schema([Field("y", NUMBER), Field("w", NUMBER), Field(ROW, NUMBER), *terms.fields, *[Field(e, NUMBER) for e in extra],
                     *[Field(f"g{i}", data.schema[c].type) for i, c in enumerate(cl)]])
    kept, total = ctx.store.keep(schema), 0
    low, high = None, None
    async for b in data:
        y, w = outcome(b), weights(b, params.get("weight"))
        cols, keep = terms.read(b)
        keep &= ~np.isnan(y) & (w > 0)
        for e, c in extra.items():
            cols[e] = c(b)
            keep &= ~np.isnan(cols[e])
        for i, g in enumerate(group_keys(b, cl)):
            cols[f"g{i}"] = g
            keep &= ~np.isnan(g) if g.dtype != object else np.not_equal(g, None).astype(bool)
        got = Batch(schema, {"y": y, "w": w, ROW: np.arange(total, total + b.num_rows, dtype=float), **cols}).filter(keep)
        kept.add(got)
        total += b.num_rows
    if before:
        before()
    terms.close()
    m = Model(terms, kept, total, errors, [f"g{i}" for i in range(len(cl))], int(params.get("lags", 1)))
    if m.n <= m.k:
        raise ValueError(f"{step}: {m.n} rows with every value, too few for {m.k} terms")
    m.plain = Triangle(m.k + 1)  # [X y] without the weights
    for b, X in terms.over(kept, extra=1):
        X[:, -1] = b["y"]
        m.plain.add(X)
        lo, hi = X.min(axis=0), X.max(axis=0)
        low, high = (lo, hi) if low is None else (np.minimum(low, lo), np.maximum(high, hi))
    for j, n in enumerate(m.names):
        if n != "(constant)" and high[j] - low[j] == 0:
            raise ValueError(f"predictors: '{n}' has the same value in every row used, so it explains nothing")
    m.low, m.high = low, high
    if m.plain.rank(m.k) < m.k:
        raise ValueError("predictors: some predictors are exact combinations of others (perfect collinearity); leave one out")
    return m


# ------------------------------------------------------------------ covariances
def by_cluster(store, scores, k, columns=None):
    """(S'S, clusters) with S the sums of the scores per cluster. columns: which of the cluster columns form one."""
    table = None
    for U, g in scores:
        g = g if columns is None else [g[i] for i in columns]
        if table is None:
            table = KeyTable(store, [STRING if c.dtype == object else NUMBER for c in g], ["sum"] * k)
        if len(U):
            table.add(g, list(U.T))
    S, G = np.zeros((k, k)), 0
    for vals in table.unordered() if table is not None else []:
        V = np.column_stack(vals)
        S += V.T @ V
        G += len(V)
    return S, G


def robust(store, scores, bread, n, errors, clusters=1, lags=1):
    """(covariance, clusters or None): bread x (sum over rows, clusters or lags of the scores) x bread.
    scores(): a new round of (score per row and term, the cluster columns)."""
    k = len(bread)
    if errors == "clustered":
        def one(columns):
            S, G = by_cluster(store, scores(), k, columns)
            return bread @ S @ bread.T * (G / (G - 1.0) * ((n - 1.0) / float(n - k))) if G > 1 else np.full((k, k), np.nan), G
        if clusters == 1:
            return one([0])
        (a, ga), (b, gb), (ab, _) = one([0]), one([1]), one([0, 1])
        return a + b - ab, min(ga, gb)
    S, before = np.zeros((k, k)), np.zeros((0, k))
    if errors != "HAC":
        for U, _ in scores():
            S += U.T @ U
        return bread @ S @ bread.T, None
    for U, _ in scores():
        A = np.concatenate([before, U])
        at = len(before)
        S += U.T @ U
        for lag in range(1, lags + 1):
            here = np.arange(max(at, lag), len(A))
            s = A[here].T @ A[here - lag]
            S += (1 - lag / (lags + 1.0)) * (s + s.T)
        before = A[len(A) - lags:] if lags and len(A) > lags else A if lags else before
    return bread @ S @ bread.T, None


class Estimates:
    """Coefficients with their covariance; df None: the normal distribution."""

    def __init__(self, b, V, df=None):
        from scipy import stats

        self.params, self.V, self.df = np.asarray(b), np.asarray(V), df
        self.dist = stats.norm if df is None else stats.t(df)
        with np.errstate(divide="ignore", invalid="ignore"):
            self.bse = np.sqrt(np.diag(self.V))
            self.tvalues = self.params / self.bse
        self.pvalues = 2 * self.dist.sf(np.abs(self.tvalues))

    def conf_int(self, alpha):
        q = self.dist.ppf(1 - alpha / 2)
        return np.column_stack([self.params - q * self.bse, self.params + q * self.bse])


# ------------------------------------------------------------------ models that need several rounds
def newton(fit, start, n, maxiter, tol=1e-8, ridge=1e-10):
    """Newton's method as statsmodels does it (on the mean per row). fit(b) gives (log-likelihood, score, Hessian)
    from one round over the rows. Returns (b, log-likelihood, Hessian) at the end."""
    b, last = np.array(start, dtype=float), None
    for _ in range(maxiter):
        _, g, H = fit(b)
        H = H / n
        H[np.diag_indices(len(b))] -= ridge
        try:
            last, b = b, b - np.linalg.solve(H, g / n)
        except np.linalg.LinAlgError:
            break
        if not np.any(np.abs(b - last) > tol):
            break
    ll, _, H = fit(b)
    return b, ll, H


def climb(fit, start, maxiter=500):
    """The maximum of a likelihood that may be difficult: Newton steps, made shorter where they do not help."""
    b, damp = np.array(start, dtype=float), 0.0
    ll, g, H = fit(b)
    for _ in range(maxiter):
        A = -(H + H.T) / 2
        size = np.abs(np.diag(A)).max() or 1.0
        low = np.linalg.eigvalsh(A)[0]
        while True:
            step = np.linalg.solve(A + np.eye(len(b)) * (max(0.0, -low * 1.01 + 1e-8 * size) + damp * size), g) if low <= 1e-12 * size or damp else np.linalg.solve(A, g)
            with np.errstate(all="ignore"):
                got = fit(b + step)
            if np.isfinite(got[0]) and got[0] >= ll - 1e-12 * abs(ll):
                break
            damp = damp * 10 if damp else 1e-4
            if damp > 1e12:
                return b, ll, H, False
        done = float(g @ step) < 1e-14 * (1 + abs(ll)) or np.abs(step).max() < 1e-11
        b, (ll, g, H) = b + step, got
        damp = damp / 10 if damp > 1e-8 else 0.0
        if done:
            return b, ll, H, True
    return b, ll, H, False


def logit_parts(blocks, answers, k):
    """fit(b) for newton(): a logit (answers 2) or multinomial logit (more). blocks(): a new round of (X, y, w or None),
    y the number of the answer; b holds k coefficients per answer after the first."""
    m = answers - 1

    def fit(b):
        B = np.asarray(b).reshape(m, k)
        ll, g, H = 0.0, np.zeros((m, k)), np.zeros((m * k, m * k))
        for X, y, w in blocks():
            eta = np.column_stack([np.zeros(len(X)), X @ B.T])
            top = eta.max(axis=1, keepdims=True)
            e = np.exp(eta - top)
            s = e.sum(axis=1, keepdims=True)
            P = e / s
            y = y.astype(np.intp)
            lp = eta[np.arange(len(y)), y] - top[:, 0] - np.log(s[:, 0])
            w = np.ones(len(y)) if w is None else w
            ll += float(w @ lp)
            for a in range(m):
                g[a] += X.T @ (w * ((y == a + 1) - P[:, a + 1]))
                for c in range(a, m):
                    v = w * P[:, a + 1] * ((a == c) - P[:, c + 1])
                    part = X.T @ (X * v[:, None])
                    H[a * k:(a + 1) * k, c * k:(c + 1) * k] -= part
                    if a != c:
                        H[c * k:(c + 1) * k, a * k:(a + 1) * k] -= part.T
        return ll, g.ravel(), H

    return fit


def probit_parts(blocks, k):
    """fit(b) for newton(): a probit; blocks() as for logit_parts."""
    from scipy import stats

    def fit(b):
        ll, g, H = 0.0, np.zeros(k), np.zeros((k, k))
        for X, y, w in blocks():
            q = 2 * y - 1
            z = q * (X @ b)
            lam = np.exp(stats.norm.logpdf(z) - stats.norm.logcdf(z))
            w = np.ones(len(y)) if w is None else w
            ll += float(w @ stats.norm.logcdf(z))
            g += X.T @ (w * q * lam)
            H -= X.T @ (X * (w * lam * (lam + z))[:, None])
        return ll, g, H

    return fit


class Glm:
    """A generalised linear model by iteratively reweighted least squares, one round over the rows per step,
    with the start and the stop of statsmodels. link: logit, probit or log (Poisson); m: the Model of prepare()."""

    def __init__(self, m, link, offset=None, maxiter=100, tol=1e-8):
        from scipy import special, stats

        self.m, self.link, self.offset = m, link, offset
        self.pdf, self.cdf, self.ppf, self.gammaln = stats.norm.pdf, special.ndtr, special.ndtri, special.gammaln
        k, eps = m.k, np.finfo(float).eps
        self.eps = eps
        mean = 0.0
        if link == "log":
            mean = sum(float(b["y"].sum()) for b in m.rows) / m.n
        beta, dev, bread = None, np.inf, None
        turn = np.linalg.inv(m.plain.matrix()[:k, :k])
        for step in range(maxiter + 1):
            A, now = np.zeros((k + 1, k + 1)), 0.0
            for b, X in m:
                y, w, off = b["y"], b["w"], b[offset] if offset else 0.0
                if beta is None:
                    mu = (y + mean) / 2 if link == "log" else (y + 0.5) / 2
                    eta = np.log(mu) if link == "log" else np.log(mu / (1 - mu)) if link == "logit" else self.ppf(mu)
                else:
                    eta = X @ beta + off
                    mu = self.mean(eta)
                now += self.deviance(y, mu, w)
                if link == "log":
                    slope, v = 1 / mu, mu
                else:
                    p = np.clip(mu, eps, 1 - eps)
                    v = p * (1 - p)
                    slope = 1 / v if link == "logit" else 1 / self.pdf(self.ppf(p))
                W = w / (slope ** 2 * v)
                z = eta + slope * (y - mu) - off
                U = np.column_stack([X @ turn, z])  # columns that hardly depend on each other: the products keep their digits
                A += U.T @ (U * W[:, None])
            if beta is not None and abs(dev - now) <= tol or step == maxiter:
                break
            dev = now
            inv = np.linalg.inv(A[:k, :k])
            beta, bread = turn @ (inv @ A[:k, k]), turn @ inv @ turn.T
        self.b, self.inv, self.dev = beta, bread, now
        self.N = sum(float(b["w"].sum()) for b in m.rows)

    def mean(self, eta):
        if self.link == "log":
            return np.exp(eta)
        return self.cdf(eta) if self.link == "probit" else 1 / (1 + np.exp(-eta))

    def deviance(self, y, mu, w):
        if self.link == "log":
            some = y > 0
            return 2 * float(w[some] @ (y[some] * np.log(y[some] / mu[some]))) - 2 * float(w @ (y - mu))
        return -2 * self.ll(y, mu, w)

    def ll(self, y, mu, w):
        if self.link == "log":
            with np.errstate(divide="ignore", invalid="ignore"):
                return float(w @ (np.where(y > 0, y * np.log(np.where(y > 0, mu, 1.0)), 0.0) - mu - self.gammaln(y + 1)))
        p = np.clip(mu, self.eps, 1 - self.eps)
        return float(w @ (y * np.log(p) + (1 - y) * np.log(1 - p)))

    def fitted(self):
        """[(block, X, linear predictor, mean)]"""
        for b, X in self.m:
            eta = X @ self.b + (b[self.offset] if self.offset else 0.0)
            yield b, X, eta, self.mean(eta)

    def covariance(self, store):
        m = self.m
        if m.errors == "ordinary":
            return self.inv
        k, H = m.k, np.zeros((m.k, m.k))

        def score(b, X, eta, mu):
            """Per row the factor of X in the score, and minus the second derivative to the linear predictor."""
            y = b["y"]
            if self.link != "probit":
                return y - mu, mu if self.link == "log" else mu * (1 - mu)
            q = 2 * y - 1
            lam = self.pdf(eta) / np.maximum(self.cdf(q * eta), 1e-300)
            return q * lam, lam * (lam + q * eta)

        for b, X, eta, mu in self.fitted():
            H += X.T @ (X * (b["w"] * score(b, X, eta, mu)[1])[:, None])
        root = (lambda w: w) if m.errors == "clustered" else np.sqrt
        rows = lambda: ((X * (root(b["w"]) * score(b, X, eta, mu)[0])[:, None], [b[c] for c in m.clusters]) for b, X, eta, mu in self.fitted())
        return robust(store, rows, np.linalg.inv(H), m.n, m.errors, len(m.clusters), m.lags)[0]


class Runs:
    """Rows in order of a key (kept rows or a sorter's), and the means of a matrix per run of rows with the same key.
    rows(): a new round of (block, key columns, matrix). Going over it gives (block, matrix, size of the run, means
    of the run) per row; .runs is a round over the runs: (sizes, means)."""

    def __init__(self, store, rows, width):
        self.rows, self.names = rows, [f"m{j}" for j in range(width)]
        self.kept = store.keep(Schema([Field("n", NUMBER)] + [Field(c, NUMBER) for c in self.names]))
        self.width, open_, last = width, None, None

        def close(S):
            with np.errstate(divide="ignore", invalid="ignore"):
                self.kept.add(Batch(self.kept.schema, {"n": S[:, 0], **{c: S[:, j + 1] / S[:, 0] for j, c in enumerate(self.names)}}))

        for _, keys, M in rows():
            new = new_segments(keys, len(M), last)
            last = [k[-1] for k in keys]
            at = np.flatnonzero(new)
            at = at if len(at) and at[0] == 0 else np.r_[0, at]
            S = np.add.reduceat(np.column_stack([np.ones(len(M)), M]), at, axis=0)
            if open_ is not None:
                if new[0]:
                    S = np.concatenate([open_, S])
                else:
                    S[0] += open_[0]
            if len(S) > 1:
                close(S[:-1])
            open_ = S[-1:]
        if open_ is not None:
            close(open_)
        self.count = self.kept.num_rows

    @property
    def runs(self):
        for b in self.kept:
            yield b["n"], np.column_stack([b[c] for c in self.names]) if self.width else np.zeros((b.num_rows, 0))

    def __iter__(self):
        take, last, now = aligned(self.kept), None, None
        for b, keys, M in self.rows():
            new = new_segments(keys, len(M), last)
            last = [k[-1] for k in keys]
            got = take(int(new.sum()))
            A = np.column_stack([got["n"], *[got[c] for c in self.names]])
            if now is not None:
                A = np.concatenate([now, A])
            code = np.cumsum(new) - (now is None)
            now = A[-1:]
            A = A[code]
            yield b, M, A[:, 0], A[:, 1:]
