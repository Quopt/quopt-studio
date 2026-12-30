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
"""stats.iv_regression — two-stage least squares (2SLS) with instrumental
variables, and its diagnostics.

y = X β + u, where some columns of X (endogenous) are correlated with u.
Instruments Z (the exogenous predictors plus the excluded instruments) are
correlated with X but not with u. 2SLS: X̂ = Z (Z'Z)⁻¹ Z'X, β = (X̂'X)⁻¹ X̂'y;
residuals use X, not X̂. Diagnostics:
  - first stage per endogenous variable: the F-test of the excluded
    instruments and their partial R²; F below 10 signals weak instruments
    (Staiger & Stock 1997; Stock & Yogo 2005);
  - Sargan's test of overidentifying restrictions: n R² of the 2SLS
    residuals on Z, χ² with (instruments − endogenous) degrees of freedom;
  - Wu–Hausman test of endogeneity: the first-stage residuals added to the
    OLS regression (control function), F-test of their coefficients.
Errors: classical or robust (HC1)."""
import numpy as np

from fit_common import Terms, Triangle, pieces
from econ_common import COEF_COLS, classical, coef_rows, ols, se_of
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, columns, numbers, result, table


async def run(params, ctx, inputs=None):
    from scipy import stats

    data = table(inputs, "Use instrumental variables")
    dep = column(data, params.get("dependent"), "dependent", numeric=True)
    endo = columns(data, params.get("endogenous"), "endogenous")
    inst = columns(data, params.get("instruments"), "instruments")
    exo = list(params.get("exogenous") or [])
    if set(endo) & set(inst) or set(endo) & set(exo) or set(inst) & set(exo):
        raise ValueError("a column can be only one of endogenous, instruments and exogenous")
    if len(inst) < len(endo):
        raise ValueError(f"{len(inst)} instruments for {len(endo)} endogenous variables: give at least as many instruments (the model is not identified)")
    errors = params.get("errors", "robust")
    if errors not in ("classical", "robust"):
        raise ValueError("errors must be classical or robust")
    tw, te, tz = Terms(data, exo, what="w"), Terms(data, endo, constant=False, what="e"), Terms(data, inst, constant=False, what="z")
    rows = ctx.store.keep(Schema([Field("y", NUMBER), *tw.fields, *te.fields, *tz.fields]))
    async for b in data:
        y = numbers(b, dep)
        cols, keep = {"y": y}, ~np.isnan(y)
        for t in (tw, te, tz):
            got, ok = t.read(b)
            cols.update(got)
            keep &= ok
        rows.add(Batch(rows.schema, cols).filter(keep))
    for t in (tw, te, tz):
        t.close()
    wn, en, zn = tw.names, te.names, tz.names
    names = wn + en
    n, k = rows.num_rows, len(names)
    nw, ne, nz = len(wn), len(en), len(zn)
    if n <= nw + nz + 1:
        raise ValueError(f"{n} complete rows: too few")

    def blocks():
        for b in rows:
            for s in pieces(b, k + nz + 1):
                yield np.column_stack([tw.matrix(s), te.matrix(s), tz.matrix(s), s["y"]])

    tri = Triangle(k + nz + 1)
    for M in blocks():
        tri.add(M)
    # The triangle has the same cross products as the rows, so least squares on it is least squares on them.
    R = tri.matrix()
    at_z = np.r_[np.arange(nw), np.arange(k, k + nz)]
    X, Z, W, y = R[:, :k], R[:, at_z], R[:, :nw], R[:, -1]
    first_stage = np.linalg.pinv(Z.T @ Z) @ (Z.T @ X)
    Xh = Z @ first_stage
    inv = np.linalg.pinv(Xh.T @ X)
    b = inv @ Xh.T @ y
    e = y - X @ b
    bo, eo, invo, _ = ols(X, y)
    if errors == "classical":
        V = inv * float(e @ e) / (n - k)
        Vo = classical(eo, invo, n, k)
    else:
        A = np.linalg.pinv(Xh.T @ Xh)
        meat, meat_o = np.zeros((k, k)), np.zeros((k, k))
        for M in blocks():
            D = M[:, at_z] @ first_stage * (M[:, -1] - M[:, :k] @ b)[:, None]
            meat += D.T @ D
            D = M[:, :k] * (M[:, -1] - M[:, :k] @ bo)[:, None]
            meat_o += D.T @ D
        V = A @ meat @ A * n / (n - k)
        Vo = invo @ meat_o @ invo * n / max(n - k, 1)
    coef = coef_rows(names, b, se_of(V), df=n - k)
    coef_ols = coef_rows(names, bo, se_of(Vo), df=n - k)
    first, resid_fs = [], []
    for j, nm in enumerate(en):
        xj = X[:, nw + j]
        _, ef, _, _ = ols(Z, xj)
        _, er, _, _ = ols(W, xj)
        rss_u, rss_r = float(ef @ ef), float(er @ er)
        F = ((rss_r - rss_u) / nz) / (rss_u / (n - Z.shape[1]))
        p = float(stats.f.sf(F, nz, n - Z.shape[1]))
        first.append([nm, float(F), nz, n - Z.shape[1], p, 1 - rss_u / rss_r if rss_r > 0 else None, "yes" if F < 10 else "no"])
        resid_fs.append(ef)
    tests = []
    over = Z.shape[1] - k
    if over > 0:
        _, es, _, _ = ols(Z, e)
        r2 = 1 - float(es @ es) / float((e[1:] ** 2).sum())  # without the constant's row: about the mean
        S = n * r2
        tests.append(["Sargan overidentification", float(S), over, None, float(stats.chi2.sf(S, over))])
    Xc = np.column_stack([X, np.column_stack(resid_fs)])
    _, ec, _, _ = ols(Xc, y)
    rss_u, rss_r = float(ec @ ec), float(eo @ eo)
    F = ((rss_r - rss_u) / ne) / (rss_u / (n - Xc.shape[1]))
    tests.append(["Wu-Hausman endogeneity", float(F), ne, n - Xc.shape[1], float(stats.f.sf(F, ne, n - Xc.shape[1]))])
    if hasattr(ctx, "note"):
        ctx.note(rows=n, endogenous=ne, instruments=nz)
    return {
        "coefficients": result(COEF_COLS, coef),
        "ols": result(COEF_COLS, coef_ols),
        "first_stage": result([("endogenous", STRING), ("F", NUMBER), ("df1", NUMBER), ("df2", NUMBER), ("p", NUMBER), ("partial_r2", NUMBER), ("weak", STRING)], first),
        "tests": result([("test", STRING), ("statistic", NUMBER), ("df1", NUMBER), ("df2", NUMBER), ("p", NUMBER)], tests),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["n", n], ["coefficients", k], ["instruments_excluded", nz], ["overidentifying_restrictions", over]]),
    }
