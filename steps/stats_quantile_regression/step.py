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
"""stats.quantile_regression — effects on the median or other quantiles of the
outcome instead of its mean (Koenker & Bassett 1978), with statsmodels'
QuantReg (BSD-3): the check function ρ_τ(u) = u(τ − 1{u < 0}) is minimised
by iteratively reweighted least squares; standard errors from the sandwich
with a kernel estimate of the density at the quantile (Powell 1991). The
OLS fit is given alongside, and a test of equal slopes across quantiles."""
import math

import numpy as np

from fit_common import Model, Terms, Triangle
from qstudio.keytable import quantiles_of
from econ_common import COEF_COLS, coef_rows
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, columns, numbers, result, table


MIDDLE = 2000  # so many rows near the line, or more, are solved exactly in one go


def check_loss(e, q):
    return float(np.where(e < 0, (q - 1) * e, q * e).sum())


def line(X, y, q, rest=0.0):
    """The coefficients that minimise the check loss: linear programming on the dual (Koenker and Bassett 1978).
    rest: the pull on the line of rows that are not in X, whose side of the line is known. None: no line balances it."""
    from scipy.optimize import linprog

    size, high = np.abs(X).max(axis=0), np.abs(y).max() or 1.0
    size[size == 0] = 1.0
    A = X / size
    for method in ("highs-ds", "highs-ipm"):
        got = linprog(-y / high, A_eq=A.T, b_eq=(1 - q) * A.sum(axis=0) - rest / size, bounds=(0, 1), method=method, options={"time_limit": 60})
        if got.status == 0:
            break
    else:
        return None
    b = -got.eqlin.marginals * high
    on = np.flatnonzero((got.x > 1e-9) & (got.x < 1 - 1e-9))  # the line runs through these rows
    if len(on) == A.shape[1] and np.linalg.matrix_rank(A[on]) == len(on):
        b = np.linalg.solve(A[on], y[on])
    return b / size


def exact(q, m, first):
    """The line of quantile q for all rows, from the line of a few of them (first). Rows far above or below the line count only through
    their sum (Portnoy and Koenker 1997); when one of them turns out to be on the other side it goes round again."""
    size, beta, was_wrong = max(MIDDLE, 50 * m.k, int(3 * m.n ** (2 / 3))), line(first[:, :-1], first[:, -1], q), math.inf
    while True:
        near, far = None, math.inf  # the rows closest to the line
        up, down = np.zeros(m.k + 1), np.zeros(m.k + 1)
        for b, X in m:
            M = np.column_stack([X, b["y"]])
            e = M[:, -1] - X @ beta
            over = M[e > 0].sum(axis=0)
            up += over
            down += M.sum(axis=0) - over
            e = np.abs(e)
            pick = e < far
            M, e = M[pick], e[pick]
            if near is not None:
                M, e = np.concatenate([near[0], M]), np.concatenate([near[1], e])
            if len(M) > 2 * size:
                keep = np.argpartition(e, size)[:size]
                far = float(e[keep].max())
                M, e = M[keep], e[keep]
            near = (M, e)
        M, e = near
        if len(M) > size:
            keep = np.argpartition(e, size)[:size]
            M, e = M[keep], e[keep]
        whole = len(M) == m.n
        if not whole:
            far, above = float(e.max()), M[:, -1] > M[:, :-1] @ beta
            up -= M[above].sum(axis=0)
            down -= M[~above].sum(axis=0)
        before, now = beta, line(M[:, :-1], M[:, -1], q, 0.0 if whole else (q * up - (1 - q) * down)[:-1])
        if now is None:
            if whole:
                raise ValueError(f"no line could be found for quantile {q:g}")
            size *= 2
            continue
        beta = now
        if whole:
            return beta
        wrong = 0
        for b, X in m:
            was, new = b["y"] - X @ before, b["y"] - X @ beta
            wrong += int(((np.abs(was) > far) & (was * new < 0)).sum())
        if not wrong:
            return beta
        # the line is close now, so fewer rows can be on the wrong side of it; when that does not help, more rows
        size = max(MIDDLE, 50 * m.k, 8 * wrong) if wrong < was_wrong / 4 else 2 * size
        was_wrong = wrong


def one(q, m, start, store):
    """Quantile q: (b, standard errors, pseudo R²)."""
    from scipy.stats import norm

    n, k = m.n, m.k
    beta = exact(q, m, start["first"])
    close = 1e-9 * start["sd"]  # the rows the line runs through
    # Hall and Sheather's bandwidth and the density of the residuals at 0
    left = store.key_table([NUMBER], ["sum"])
    for b, X in m:
        left.add([b["y"] - X @ beta], [np.ones(b.num_rows)])
    q1, q3 = quantiles_of(left, [.25, .75])
    z = norm.ppf(q)
    h = n ** (-1 / 3) * norm.ppf(0.975) ** (2 / 3) * (1.5 * norm.pdf(z) ** 2 / (2 * z ** 2 + 1)) ** (1 / 3)
    h = min(start["sd"], (q3 - q1) / 1.34) * (norm.ppf(q + h) - norm.ppf(q - h))
    dens = lost = lost_flat = 0.0
    up, down = np.zeros((k, k)), np.zeros((k, k))
    for b, X in m:
        e = b["y"] - X @ beta
        e[np.abs(e) < close] = 0
        u = e / h
        dens += float((0.75 * (1 - u ** 2) * (np.abs(u) <= 1)).sum())
        up += X[e > 0].T @ X[e > 0]
        down += X[e <= 0].T @ X[e <= 0]
        flat = b["y"] - start[q]
        lost += check_loss(e, q)
        lost_flat += check_loss(flat, q)
    f0 = dens / (n * h)
    inv = np.linalg.pinv(up + down)
    V = inv @ (up * (q / f0) ** 2 + down * ((1 - q) / f0) ** 2) @ inv
    return beta, np.sqrt(np.diag(V)), 1 - lost / lost_flat


async def run(params, ctx, inputs=None):
    from scipy import stats

    data = table(inputs, "Run quantile regression")
    dep = column(data, params.get("dependent"), "dependent", numeric=True)
    preds = columns(data, params.get("predictors"), "predictors")
    qs = params.get("quantiles") or [0.1, 0.25, 0.5, 0.75, 0.9]
    if isinstance(qs, str):
        qs = [float(x) for x in qs.replace(";", ",").split(",") if x.strip()]
    qs = sorted({float(q) for q in qs})
    if not qs or any(not 0 < q < 1 for q in qs):
        raise ValueError("quantiles: give numbers between 0 and 1, such as 0.1, 0.5, 0.9")
    terms = Terms(data, preds, params.get("categorical") or [])
    kept = ctx.store.keep(Schema([Field("y", NUMBER), *terms.fields]))
    outcome = ctx.store.key_table([NUMBER], ["sum"])
    async for b in data:
        y = numbers(b, dep)
        cols, keep = terms.read(b)
        got = Batch(kept.schema, {"y": y, **cols}).filter(keep & ~np.isnan(y))
        kept.add(got)
        outcome.add([got["y"]], [np.ones(got.num_rows)])
    terms.close()
    m = Model(terms, kept, 0, "ordinary", [], 1)
    names, n, k = m.names, m.n, m.k
    if n <= k + 1:
        raise ValueError(f"{n} complete rows for {k} coefficients: too few")
    # A first guess of the lines comes from every so many-th row; exact() then finds the line of all rows from there.
    tri, every, at, first = Triangle(k + 1), max(1, int(n ** (1 / 3))), 0, []
    for b, X in m:
        M = np.column_stack([X, b["y"]])
        tri.add(M)
        first.append(M[-at % every::every])
        at += len(M)
    b, inv, rss = tri.solve(k)
    ols_rows = coef_rows(names, b, np.sqrt(np.diag(inv) * rss / (n - k)), df=n - k)
    # the constant is the first column, so the other rows of the triangle hold the distances to the mean
    start = {"first": np.concatenate(first), "sd": math.sqrt(float((tri.matrix()[1:, k] ** 2).sum()) / n), **dict(zip(qs, quantiles_of(outcome, qs)))}
    rows, summ, fits = [], [], {}
    for q in qs:
        b, se, r2 = fits[q] = one(q, m, start, ctx.store)
        rows += coef_rows(names, b, se, df=n - k, prefix=(q,))
        summ.append([q, float(r2), n])
    # Equal slopes across the lowest and highest quantile (bootstrap-free Wald with independent fits: conservative).
    tests = []
    if len(qs) > 1:
        lo, hi = fits[qs[0]], fits[qs[-1]]
        for j, nm in enumerate(names):
            if nm == "(constant)":
                continue
            d = hi[0][j] - lo[0][j]
            s = math.sqrt(hi[1][j] ** 2 + lo[1][j] ** 2)
            z = d / s if s > 0 else math.nan
            tests.append([nm, qs[0], qs[-1], float(d), float(z), float(2 * stats.norm.sf(abs(z))) if s > 0 else None])
    if hasattr(ctx, "note"):
        ctx.note(quantiles=len(qs), rows=n)
    return {
        "coefficients": result([("quantile", NUMBER)] + COEF_COLS, rows),
        "ols": result(COEF_COLS, ols_rows),
        "slopes_differ": result([("term", STRING), ("quantile_low", NUMBER), ("quantile_high", NUMBER), ("difference", NUMBER), ("z", NUMBER), ("p", NUMBER)], tests),
        "summary": result([("quantile", NUMBER), ("pseudo_r2", NUMBER), ("n", NUMBER)], summ),
    }
