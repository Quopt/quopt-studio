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
"""stats.heckman — Heckman's (1979) two-step correction for sample selection.

The outcome (a wage) is seen only for rows where selected = 1 (people who
work). Step 1: a probit for being selected on Z, with statsmodels (BSD-3).
Step 2: OLS of the outcome on X plus the inverse Mills ratio
λ = φ(Zγ) / Φ(Zγ) among the selected rows. The coefficient of λ is ρσ; a
clearly non-zero one means selection biases ordinary regression. Standard
errors are corrected for the estimated λ (Heckman 1979; Greene 2018, §19.5):
V = σ² (X*'X*)⁻¹ [X*'(I − ρ²Δ)X* + ρ² (X*'ΔZ) V_γ (Z'ΔX*)] (X*'X*)⁻¹ with
δ = λ(λ + Zγ), Δ = diag(δ), σ² = e'e/n + δ̄ β_λ².
The selection equation should contain at least one variable that is not in
the outcome equation (an exclusion restriction); without it the correction
rests on the shape of the normal curve alone."""
import math

import numpy as np

from fit_common import Terms, Triangle, newton, pieces, probit_parts
from econ_common import COEF_COLS, classical, coef_rows, ols, se_of
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, columns, numbers, result, table


async def run(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "Correct for selection")
    yc = column(T, params.get("outcome"), "outcome", numeric=True)
    xs = columns(T, params.get("predictors"), "predictors")
    sc = column(T, params.get("selected"), "selected", numeric=True)
    zs = list(params.get("selection_predictors") or [])
    if not zs:
        zs = list(xs)
    columns(T, zs, "selection_predictors")
    tx, tz = Terms(T, xs, what="x"), Terms(T, zs, what="z")
    kept = ctx.store.keep(Schema([Field("s", NUMBER), Field("y", NUMBER), Field("sel", NUMBER), *tx.fields, *tz.fields]))
    values = set()
    async for b in T:
        s, y = numbers(b, sc), numbers(b, yc)
        (cx, kx), (cz, kz) = tx.read(b), tz.read(b)
        keep = kz & ~np.isnan(s)
        values.update(np.unique(s[keep]).tolist())
        kept.add(Batch(kept.schema, {"s": s, "y": y, "sel": ((s == 1) & kx & ~np.isnan(y)).astype(float), **cx, **cz}).filter(keep))
    tx.close(), tz.close()
    xn, zn = tx.names, tz.names
    if values - {0.0, 1.0}:
        raise ValueError("selected must be 1 (outcome observed) or 0 (not observed)")
    N = kept.num_rows
    g, ll, H = newton(probit_parts(lambda: ((Z, b["s"], None) for b, Z in tz.over(kept)), tz.width), np.zeros(tz.width), N, 200)
    Vg = np.linalg.inv(-H)
    n, kx = 0, tx.width
    n = sum(int(b["sel"].sum()) for b in kept)
    if n <= kx + 2:
        raise ValueError("too few selected rows with an outcome")

    def chosen():
        """The rows with an outcome: Z, the predictors with the inverse Mills ratio beside them, the outcome, and Z g."""
        for b in kept:
            for p in pieces(b.filter(b["sel"] == 1), kx + tz.width + 1):
                Z, X = tz.matrix(p), tx.matrix(p, extra=1)
                zg = Z @ g
                X[:, -1] = lam = stats.norm.pdf(zg) / np.clip(stats.norm.cdf(zg), 1e-300, None)
                yield Z, X, p["y"], lam * (lam + zg)

    tri, mean_delta = Triangle(kx + 2), 0.0
    for _, X, y, delta in chosen():
        tri.add(np.column_stack([X, y]))
        mean_delta += float(delta.sum()) / n
    R = tri.matrix()
    b, e, inv, _ = ols(R[:, :-1], R[:, -1])
    bl = b[-1]
    s2 = float(e @ e) / n + mean_delta * bl ** 2
    sigma = math.sqrt(s2)
    rho = max(min(bl / sigma, 1.0), -1.0)
    XtDX, XtDZ = np.zeros((kx + 1, kx + 1)), np.zeros((kx + 1, tz.width))
    for Z, X, _, delta in chosen():
        XtDX += (X * (1 - rho ** 2 * delta)[:, None]).T @ X
        XtDZ += (X * delta[:, None]).T @ Z
    Q = rho ** 2 * XtDZ @ Vg @ XtDZ.T
    V = s2 * inv @ (XtDX + Q) @ inv
    names = xn + ["inverse Mills ratio (lambda)"]
    coef = coef_rows(names, b, se_of(V))
    bo, eo, invo, _ = ols(R[:, :kx], R[:, -1])
    naive = coef_rows(xn, bo, se_of(classical(eo, invo, n, kx)), df=n - kx)
    selc = coef_rows(zn, g, se_of(np.asarray(Vg)))
    excl = sorted(set(zs) - set(xs))
    if hasattr(ctx, "note"):
        ctx.note(selected=n, rows=N, exclusion=len(excl))
    ones = sum(float(b["s"].sum()) for b in kept)
    ll0 = sum(c * math.log(c / N) for c in (ones, N - ones) if c)
    lam_se = float(se_of(V)[-1])
    return {
        "outcome": result(COEF_COLS, coef),
        "selection": result(COEF_COLS, selc),
        "naive_ols": result(COEF_COLS, naive),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["rows", N], ["selected", n], ["rho", rho], ["sigma", sigma], ["lambda", float(bl)],
                                                                        ["lambda_p", float(2 * stats.norm.sf(abs(bl / lam_se))) if lam_se > 0 else None], ["exclusion_restrictions", len(excl)],
                                                                        ["probit_pseudo_r2", 1 - ll / ll0]]),
    }
