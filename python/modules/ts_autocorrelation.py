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
"""ts.autocorrelation — autocorrelation (ACF), partial autocorrelation (PACF),
the Ljung–Box test and the stationarity tests ADF and KPSS, per group.

Kind combine. The series is ordered by the time column. Output acf: per lag
the ACF, the PACF and the approximate 95 % bounds ±1.96/√n; output tests: per
group the Ljung–Box Q and p at the last lag, ADF and KPSS statistics and p.
ADF's null is a unit root (not stationary); KPSS's null is stationarity: they
are read together.
"""
import warnings

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, numbers, result, table
from ts_common import times


def combine(params, ctx, inputs=None):
    from statsmodels.stats.diagnostic import acorr_ljungbox
    from statsmodels.tsa.stattools import acf, adfuller, kpss, pacf

    T = table(inputs, "ts.autocorrelation")
    vcol = column(T, params.get("value"), "value", numeric=True)
    tcol = params.get("time")
    groups = list(params.get("group_by") or [])
    ords = times(T[column(T, tcol, "time")].tolist())[1] if tcol else np.arange(T.num_rows, dtype=float)
    y_all = numbers(T, vcol)
    rows, tests = [], []
    for key, idx in group_index(T, groups).items():
        y = y_all[idx[np.argsort(ords[idx], kind="stable")]]
        y = y[~np.isnan(y)]
        n = len(y)
        if n < 8:
            raise ValueError(f"group {', '.join(map(str, key)) or 'all'}: at least 8 values are needed, not {n}")
        lags = int(params.get("lags") or min(int(10 * np.log10(n)), n // 2 - 1))
        lags = max(1, min(lags, n // 2 - 1))
        a = acf(y, nlags=lags, fft=False)
        pa = pacf(y, nlags=lags, method="ywm")
        b = 1.96 / np.sqrt(n)
        for k in range(1, lags + 1):
            rows.append([*map(str, key), k, float(a[k]), float(pa[k]), -b, b])
        lb = acorr_ljungbox(y, lags=[lags], return_df=True)
        adf = adfuller(y, autolag="AIC")
        with warnings.catch_warnings():  # KPSS warns when p lies outside its table (0.01-0.1); the value is clipped
            warnings.simplefilter("ignore")
            kp = kpss(y, regression="c", nlags="auto")
        tests.append([*map(str, key), n, lags, float(lb["lb_stat"].iloc[0]), float(lb["lb_pvalue"].iloc[0]), float(adf[0]), float(adf[1]), float(kp[0]), float(kp[1])])
    g = [(c, STRING) for c in groups]
    return {"acf": result([*g, ("lag", NUMBER), ("acf", NUMBER), ("pacf", NUMBER), ("bound_low", NUMBER), ("bound_high", NUMBER)], rows),
            "tests": result([*g, ("n", NUMBER), ("lags", NUMBER), ("ljung_box_q", NUMBER), ("ljung_box_p", NUMBER), ("adf", NUMBER), ("adf_p", NUMBER), ("kpss", NUMBER), ("kpss_p", NUMBER)], tests)}
