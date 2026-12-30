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
"""ts.granger — lead and lag between series: cross-correlations and Granger
causality tests.

Kind combine. For every ordered pair (x, y) of the chosen series and every
lag p up to max_lag: does adding p past values of x to an autoregression of
y on its own p past values improve the fit? F = ((SSR_r − SSR_u)/p) /
(SSR_u/(n − 2p − 1)) with p and n − 2p − 1 degrees of freedom (Granger 1969),
the same as statsmodels' ssr_ftest. Optionally the series are differenced
first (Granger tests assume stationary series). Cross-correlations r(k) =
corr(x_t, y_{t+k}) for k from −max_lag to +max_lag: a peak at k > 0 means x
leads y.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, numbers, result, table


def lagmat(v, p):
    n = len(v)
    return np.column_stack([v[p - i - 1:n - i - 1] for i in range(p)])


def granger(x, y, p):
    from scipy import stats

    Y = y[p:]
    Xr = np.column_stack([np.ones(len(Y)), lagmat(y, p)])
    Xu = np.column_stack([Xr, lagmat(x, p)])
    er = Y - Xr @ np.linalg.lstsq(Xr, Y, rcond=None)[0]
    eu = Y - Xu @ np.linalg.lstsq(Xu, Y, rcond=None)[0]
    ssr_r, ssr_u = float(er @ er), float(eu @ eu)
    df2 = len(Y) - 2 * p - 1
    F = ((ssr_r - ssr_u) / p) / (ssr_u / df2)
    return F, p, df2, float(stats.f.sf(F, p, df2))


def combine(params, ctx, inputs=None):
    T = table(inputs, "ts.granger")
    names = columns(T, params.get("series"), "series", numeric=True, min_n=2)
    tc = params.get("time")
    order = np.arange(T.num_rows)
    if tc:
        column(T, tc, "time")
        tv = T[tc].tolist()
        order = np.array(sorted(range(T.num_rows), key=lambda i: str(tv[i]) if not isinstance(tv[i], (int, float)) else f"{tv[i]:020.6f}"))
    data = {n: numbers(T, n)[order] for n in names}
    ok = np.all([~np.isnan(v) for v in data.values()], axis=0)
    data = {n: v[ok] for n, v in data.items()}
    if params.get("difference", False):
        data = {n: np.diff(v) for n, v in data.items()}
    n = len(next(iter(data.values())))
    L = int(params.get("max_lag", 4))
    if not 1 <= L <= n // 4:
        raise ValueError(f"max_lag: from 1 to {max(1, n // 4)} for {n} time points")
    cc, gr = [], []
    for a in names:
        for b in names:
            if a == b:
                continue
            x, y = data[a], data[b]
            if a < b:
                for k in range(-L, L + 1):
                    xs, ys = (x[:n - k], y[k:]) if k >= 0 else (x[-k:], y[:n + k])
                    cc.append([a, b, k, float(np.corrcoef(xs, ys)[0, 1])])
            for p in range(1, L + 1):
                F, d1, d2, pv = granger(x, y, p)
                gr.append([a, b, p, F, d1, d2, pv])
    best = {}
    for a, b, p, F, d1, d2, pv in gr:
        if (a, b) not in best or pv < best[(a, b)][1]:
            best[(a, b)] = (p, pv)
    summ = [[f"{a} → {b}", p, pv, "yes" if pv < 0.05 else "no"] for (a, b), (p, pv) in best.items()]
    ctx.note(points=n, max_lag=L)
    return {"granger": result([("cause", STRING), ("effect", STRING), ("lag", NUMBER), ("F", NUMBER), ("df1", NUMBER), ("df2", NUMBER), ("p", NUMBER)], gr),
            "cross_correlation": result([("x", STRING), ("y", STRING), ("lag", NUMBER), ("r", NUMBER)], cc),
            "summary": result([("direction", STRING), ("best_lag", NUMBER), ("p", NUMBER), ("granger_causes", STRING)], summ)}
