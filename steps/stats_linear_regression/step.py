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
"""stats.linear_regression — ordinary (or weighted) least squares.

Kind `blocks`. Ordinary least squares, or weighted with a weight; the figures are those of statsmodels OLS and WLS. The
coefficients table is SPSS's Coefficients table: B, standard error, t, p,
the confidence interval, the standardised beta (B x sd(x) / sd(y)) and the
VIF. Robust errors (HC0-HC3), clustered errors (one or two ways) or HAC
(Newey-West) change the standard errors, not the coefficients. The F test
and R² are always the ordinary ones. Text predictors and those in
categorical become dummy variables against a reference group.
"""
import numpy as np

from block_common import ROW, fields
from fit_common import Estimates, Triangle, prepare, robust
from qstudio.calclog import FirstRows, write_down
from qstudio.table import NUMBER, Batch
from stats_common import column, numbers, result, stat_table, table
from stats_models import COEF_COLS, coef_rows


async def run(params, ctx, inputs=None):
    from scipy import stats

    data = table(inputs, "stats.linear_regression")
    dep = column(data, params.get("dependent"), "dependent", numeric=True)
    if dep in (params.get("predictors") or []):
        raise ValueError("predictors: the dependent column cannot also be a predictor")
    m = await prepare(data, params, ctx, "stats.linear_regression", lambda b: numbers(b, dep))
    n, k = m.n, m.k
    fit, logs, weighted = m.plain, 0.0, any((np.abs(b["w"] - 1) > 1e-8 + 1e-5).any() for b in m.rows)
    if weighted:
        fit = Triangle(k + 1)
        for b, X in m.terms.over(m.rows, extra=1):
            X[:, -1] = b["y"]
            fit.add(X * np.sqrt(b["w"])[:, None])
            logs += float(np.log(b["w"]).sum())
    weight = lambda b: b["w"] if weighted else 1.0
    beta, inv, ssr = fit.solve(k)
    R = fit.matrix()
    spread = (R[1:] ** 2).sum(axis=0)  # the constant is the first column, so these are sums of squares about the mean
    df = n - k
    mse, sst = ssr / df, float(spread[k])
    first = FirstRows(m.names + ["y", "fitted"])
    dw = [0.0, 0.0, None]  # squared residuals, squared steps between them, the last one
    for b, X in m:
        e = b["y"] - X @ beta
        first.add(*X[:31].T, b["y"][:31], X[:31] @ beta, of=len(X))
        dw[0] += float(e @ e)
        dw[1] += float((np.diff(e if dw[2] is None else np.r_[dw[2], e]) ** 2).sum())
        dw[2] = e[-1]
    V, dfr = mse * inv, df
    if m.errors != "ordinary":
        def u(b, X):
            s = weight(b) * (b["y"] - X @ beta)
            if m.errors in ("HC2", "HC3"):
                left = 1 - weight(b) * np.einsum("ij,jk,ik->i", X, inv, X)
                s = s / (np.sqrt(left) if m.errors == "HC2" else left)
            return s
        V, _ = robust(ctx.store, lambda: m.scores(u), inv, n, m.errors, len(m.clusters), m.lags)
        if m.errors == "HC1":
            V = V * (n / df)
        dfr = None  # robust errors go with the normal distribution
    conf = float(params.get("confidence", 0.95))
    rows = coef_rows(Estimates(beta, V, dfr), m.names, conf)
    P = m.plain.matrix()
    alone = np.diag(np.linalg.pinv(P[:, :k]) @ np.linalg.pinv(P[:, :k]).T)
    for i, r in enumerate(rows):
        if r[0] == "(constant)":
            r += [None, None]
            continue
        r += [r[1] * np.sqrt(spread[i] / sst), float((P[1:, i] ** 2).sum() * alone[i]) if k > 2 else 1.0]
    coefs = result(COEF_COLS[:3] + [("t", NUMBER)] + COEF_COLS[4:] + [("beta", NUMBER), ("vif", NUMBER)], rows)
    with np.errstate(divide="ignore", invalid="ignore"):
        r2 = 1 - ssr / np.float64(sst)
        F = (sst - ssr) / (k - 1) / np.float64(mse)
        llf = -n / 2 * (np.log(2 * np.pi) + np.log(np.float64(ssr) / n) + 1) + logs / 2
    fit = stat_table([
        ("R", float(np.sqrt(max(r2, 0)))), ("R²", r2), ("adjusted R²", 1 - (n - 1) / df * (1 - r2)),
        ("standard error of the estimate", float(np.sqrt(mse))),
        ("F", F), ("df model", float(k - 1)), ("df residual", float(df)), ("p (F)", stats.f.sf(F, k - 1, df)),
        ("n", float(n)), ("rows left out", float(m.total - n)), ("AIC", -2 * llf + 2 * k), ("BIC", -2 * llf + np.log(n) * k),
        ("Durbin-Watson", dw[1] / dw[0] if dw[0] else None), ("standard errors: " + m.errors, None)])
    write_down(ctx, lambda: _log(m, P, beta, inv, ssr, sst, first, conf, weighted, dfr))
    schema = fields(("row", NUMBER), ("observed", NUMBER), ("fitted", NUMBER), ("residual", NUMBER), ("standardised_residual", NUMBER))

    def residuals(b):
        for s, X in m.terms.over([b]):
            fitted = X @ beta
            e = s["y"] - fitted
            yield Batch(schema, {"row": s[ROW] + 1, "observed": s["y"], "fitted": fitted, "residual": e, "standardised_residual": e / np.sqrt(mse)})

    return {"coefficients": coefs, "fit": fit, "residuals": m.rows.map(schema, lambda: residuals)}


def _log(m, P, beta, inv, ssr, sst, first, conf, weighted, dfr):
    """The calculation log: the sums behind the line, and per term what its standard error is made of."""
    from scipy import stats

    k, n = m.k, m.n
    S = P[1:].T @ P[1:]  # sums of squares and products about the mean: the constant is the first column
    q = float(stats.t.ppf(0.5 + conf / 2, dfr) if dfr else stats.norm.ppf(0.5 + conf / 2))
    shared = {"n": n, "k": k, "SSR": ssr, "SST": sst, "q": q, "confidence": conf, "weighted": weighted, "errors": m.errors, "simple": k == 2, "normal": dfr is None}
    if k == 2:
        shared.update(mean_x=P[0, 1] / P[0, 0], mean_y=P[0, 2] / P[0, 0], Sxx=S[1, 1], Syy=S[2, 2], Sxy=S[1, 2], b0=beta[0], b1=beta[1])
    rows = first.log()
    rows["terms"] = [{"name": t, "b": beta[i]} for i, t in enumerate(m.names)]
    parts = [{"name": t, "at": {"output": "coefficients", "row": i}, "values": {**shared, "constant": t == "(constant)", "b": beta[i], "c": inv[i, i]}} for i, t in enumerate(m.names)]
    return {"rows": {"read": m.total, "used": n}, "shared_rows": rows, "parts": parts[1:] + parts[:1]}
