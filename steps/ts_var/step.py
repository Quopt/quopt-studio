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
"""ts.var — vector autoregression for series that move together, with
statsmodels (BSD-3): lag order by information criterion, coefficients,
orthogonalised impulse responses with asymptotic intervals, forecast error
variance decomposition, forecasts with intervals, and cointegration tests:
Engle–Granger for each pair and Johansen's trace test (with the rank it
suggests). With error_correction, a vector error-correction model (VECM) is
fitted at the Johansen rank instead, for series that share a long-run
equilibrium."""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, numbers, result, table


def combine(params, ctx, inputs=None):
    from statsmodels.tsa.api import VAR

    T = table(inputs, "Model series together")
    cols = columns(T, params.get("series"), "series", numeric=True, min_n=2)
    tcol = params.get("time")
    order = np.arange(T.num_rows)
    if tcol:
        if tcol not in T.schema.names:
            raise ValueError(f"time: no column '{tcol}'")
        order = np.argsort(np.array(T[tcol].tolist(), dtype=object).astype(str) if T.schema[tcol].type == STRING else np.asarray(T[tcol], dtype=float), kind="stable")
    Y = np.column_stack([numbers(T, c)[order] for c in cols])
    Y = Y[~np.isnan(Y).any(axis=1)]
    if params.get("difference"):
        Y = np.diff(Y, axis=0)
    n = len(Y)
    maxlags = int(params.get("max_lags", 8))
    if n < 3 * (maxlags + 1):
        maxlags = max(1, n // 3 - 1)
    crit = params.get("criterion", "aic")
    if crit not in ("aic", "bic", "hqic", "fpe", "fixed"):
        raise ValueError("criterion must be aic, bic, hqic, fpe or fixed")
    model = VAR(Y)
    sel = model.select_order(maxlags)
    sel_rows = []
    for L in range(len(sel.ics["aic"])):
        sel_rows.append([L, *[float(sel.ics[c][L]) for c in ("aic", "bic", "hqic", "fpe")]])
    lags = int(params.get("lags", 2)) if crit == "fixed" else max(1, int(sel.selected_orders[crit]))
    r = model.fit(lags)
    coef = []
    names = ["(constant)"] + [f"{c}.L{L}" for L in range(1, lags + 1) for c in cols]
    for j, eq in enumerate(cols):
        for i, nm in enumerate(names):
            coef.append([eq, nm, float(r.params[i, j]), float(r.stderr[i, j]), float(r.tvalues[i, j]), float(r.pvalues[i, j])])
    steps = int(params.get("steps", 10))
    irf = r.irf(steps)
    try:
        se = irf.stderr(orth=True)  # asymptotic (Lütkepohl 2005, §3.7)
        lo, hi = irf.orth_irfs - 1.96 * se, irf.orth_irfs + 1.96 * se
    except Exception:  # noqa: BLE001
        lo = hi = None
    irf_rows = []
    for s in range(steps + 1):
        for a, imp in enumerate(cols):
            for b_, resp in enumerate(cols):
                irf_rows.append([s, imp, resp, float(irf.orth_irfs[s, b_, a]), None if lo is None else float(lo[s, b_, a]), None if hi is None else float(hi[s, b_, a])])
    fevd = r.fevd(steps)
    fevd_rows = [[s + 1, resp, imp, float(fevd.decomp[b_, s, a])] for s in range(steps) for b_, resp in enumerate(cols) for a, imp in enumerate(cols)]
    fc, flo, fhi = r.forecast_interval(Y[-lags:], steps=steps, alpha=0.05)
    fc_rows = [[s + 1, c, float(fc[s, j]), float(flo[s, j]), float(fhi[s, j])] for s in range(steps) for j, c in enumerate(cols)]
    stab = bool(r.is_stable())
    coint = []
    if params.get("cointegration", True) and not params.get("difference"):
        from statsmodels.tsa.stattools import coint as eg
        from statsmodels.tsa.vector_ar.vecm import coint_johansen

        for a in range(len(cols)):
            for b_ in range(a + 1, len(cols)):
                stat, p, cv = eg(Y[:, a], Y[:, b_])
                coint.append([f"Engle-Granger {cols[a]} ~ {cols[b_]}", None, float(stat), float(cv[1]), float(p)])
        jo = coint_johansen(Y, 0, max(lags - 1, 0))
        for rk in range(len(cols)):
            coint.append([f"Johansen trace, rank <= {rk}", rk, float(jo.lr1[rk]), float(jo.cvt[rk, 1]), None])
        rank = next((rk for rk in range(len(cols)) if jo.lr1[rk] < jo.cvt[rk, 1]), len(cols))
    else:
        rank = None
    out = {
        "coefficients": result([("equation", STRING), ("term", STRING), ("B", NUMBER), ("se", NUMBER), ("t", NUMBER), ("p", NUMBER)], coef),
        "lag_selection": result([("lags", NUMBER), ("aic", NUMBER), ("bic", NUMBER), ("hqic", NUMBER), ("fpe", NUMBER)], sel_rows),
        "impulse_responses": result([("step", NUMBER), ("impulse", STRING), ("response", STRING), ("value", NUMBER), ("lower", NUMBER), ("upper", NUMBER)], irf_rows),
        "variance_decomposition": result([("step", NUMBER), ("response", STRING), ("impulse", STRING), ("share", NUMBER)], fevd_rows),
        "forecast": result([("step", NUMBER), ("series", STRING), ("forecast", NUMBER), ("lower", NUMBER), ("upper", NUMBER)], fc_rows),
        "cointegration": result([("test", STRING), ("rank", NUMBER), ("statistic", NUMBER), ("critical_5pct", NUMBER), ("p", NUMBER)], coint),
    }
    summ = [["observations", n], ["lags", lags], ["stable", int(stab)], ["aic", float(r.aic)], ["bic", float(r.bic)]]
    if rank is not None:
        summ.append(["johansen_rank", rank])
    if params.get("error_correction") and rank:
        from statsmodels.tsa.vector_ar.vecm import VECM

        v = VECM(Y, k_ar_diff=max(lags - 1, 0), coint_rank=min(rank, len(cols) - 1), deterministic="ci").fit()
        ec = []
        for j, c in enumerate(cols):
            for rr in range(v.alpha.shape[1]):
                ec.append(["adjustment", c, rr + 1, float(v.alpha[j, rr])])
                ec.append(["long_run", c, rr + 1, float(v.beta[j, rr])])
        out["error_correction"] = result([("part", STRING), ("series", STRING), ("relation", NUMBER), ("value", NUMBER)], ec)
    out["summary"] = result([("statistic", STRING), ("value", NUMBER)], summ)
    if hasattr(ctx, "note"):
        ctx.note(lags=lags, stable=stab)
    return out
