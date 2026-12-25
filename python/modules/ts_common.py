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
"""Shared helpers of the time-series steps (Phase 2, A19): reading a time
column, the next periods after the last one, and the forecast methods used by
ts.forecast and ts.backtest.

Times: a number column (years, or any equally spaced numbers), or text such as
2024, 2024-03, 2024-03-15, 2024Q1 or 2024-Q1, 2024M03. Each becomes an
ordinal (months, quarters, days or the number itself) so gaps and the next
periods are plain arithmetic.
"""
import math
import re
from datetime import date

import numpy as np

from stats_common import is_missing, per_value

_Q = re.compile(r"^(\d{4})\s*-?\s*[Qq]([1-4])$")
_M = re.compile(r"^(\d{4})\s*(?:-|M|m)\s*(\d{1,2})$")
_D = re.compile(r"^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$")
_Y = re.compile(r"^(\d{4})$")


def parse_time(v):
    """(kind, ordinal) for one value; kind is number, year, quarter, month or day."""
    if isinstance(v, (int, float, np.integer, np.floating)) and not (isinstance(v, float) and math.isnan(v)):
        return "number", float(v)
    s = str(v).strip()
    if m := _Y.match(s):
        return "year", int(m.group(1))
    if m := _Q.match(s):
        return "quarter", int(m.group(1)) * 4 + int(m.group(2)) - 1
    if m := _M.match(s):
        mo = int(m.group(2))
        if 1 <= mo <= 12:
            return "month", int(m.group(1)) * 12 + mo - 1
    if m := _D.match(s):
        return "day", date(int(m.group(1)), int(m.group(2)), int(m.group(3))).toordinal()
    raise ValueError(f"time: cannot read '{s}' as a time (use a number, 2024, 2024Q1, 2024-03 or 2024-03-15)")


def times(values):
    """(kind, ordinals as floats) for a whole column; every value must be of one kind."""
    def read(v):
        if is_missing(v):
            raise ValueError("time: the time column has empty values; filter them out first")
        return parse_time(v)

    if set(map(type, values)) == {float} and not np.isnan(values).any():
        return "number", np.array(values)
    found = per_value(read, values)
    kinds = {k for k, _ in found}
    if len(kinds) > 1:
        raise ValueError(f"time: the column mixes {', '.join(sorted(kinds))}")
    return (kinds.pop() if kinds else "number"), np.array([o for _, o in found], dtype=float)


def label_of(kind, o):
    o = int(round(o)) if kind != "number" else o
    if kind == "number":
        return float(o)
    if kind == "year":
        return str(o)
    if kind == "quarter":
        return f"{o // 4}Q{o % 4 + 1}"
    if kind == "month":
        return f"{o // 12}-{o % 12 + 1:02d}"
    return date.fromordinal(o).isoformat()


def step_of(ords):
    """The usual gap between periods (the median of the gaps)."""
    if len(ords) < 2:
        return 1.0
    g = np.diff(np.sort(ords))
    g = g[g > 0]
    return float(np.median(g)) if len(g) else 1.0


def future(kind, ords, h):
    """The labels of the h periods after the last one."""
    st, last = step_of(ords), float(np.max(ords))
    return [label_of(kind, last + st * (i + 1)) for i in range(h)]


def season_guess(kind):
    return {"month": 12, "quarter": 4}.get(kind, 0)


# ------------------------------------------------------------------ forecasts
# Each returns (mean, lower, upper, info) for h steps ahead; y has no gaps.
def _z(conf):
    from scipy.stats import norm
    return float(norm.ppf(0.5 + conf / 2))


def naive(y, h, conf, season=0):
    """Random walk: the last value. Interval: sigma of the one-step changes × sqrt(h) (Hyndman & Athanasopoulos §5.5)."""
    e = np.diff(y)
    s = float(np.sqrt(np.mean(e ** 2))) if len(e) else float("nan")
    k = np.arange(1, h + 1)
    m = np.full(h, y[-1])
    w = _z(conf) * s * np.sqrt(k)
    return m, m - w, m + w, {"method": "naive", "sigma": s}


def seasonal_naive(y, h, conf, season=0):
    """The value one season earlier. Interval: sigma of the seasonal changes × sqrt(floor((h-1)/m)+1)."""
    m_ = int(season)
    if m_ < 2 or len(y) <= m_:
        raise ValueError("seasonal naive needs a season length of 2 or more and more than one season of data")
    e = y[m_:] - y[:-m_]
    s = float(np.sqrt(np.mean(e ** 2)))
    k = np.arange(1, h + 1)
    mean = np.array([y[len(y) - m_ + ((i - 1) % m_)] for i in k])
    w = _z(conf) * s * np.sqrt(np.floor((k - 1) / m_) + 1)
    return mean, mean - w, mean + w, {"method": "seasonal naive", "sigma": s}


def drift(y, h, conf, season=0):
    """The line through the first and last value. Interval: sigma × sqrt(h (1 + h/(T-1)))."""
    T = len(y)
    if T < 2:
        raise ValueError("drift needs at least two values")
    b = (y[-1] - y[0]) / (T - 1)
    e = np.diff(y) - b
    s = float(np.sqrt(np.sum(e ** 2) / (T - 2))) if T > 2 else 0.0
    k = np.arange(1, h + 1)
    mean = y[-1] + b * k
    w = _z(conf) * s * np.sqrt(k * (1 + k / (T - 1)))
    return mean, mean - w, mean + w, {"method": "drift", "slope": float(b), "sigma": s}


def mean_method(y, h, conf, season=0):
    """The average of the past. Interval: sigma × sqrt(1 + 1/T)."""
    T = len(y)
    s = float(np.std(y, ddof=1)) if T > 1 else 0.0
    mean = np.full(h, float(np.mean(y)))
    w = _z(conf) * s * math.sqrt(1 + 1 / T)
    return mean, mean - w, mean + w, {"method": "mean", "sigma": s}


def ets(y, h, conf, season=0, trend=None, damped=False, seasonal=None):
    """Exponential smoothing in state-space form (ETS, additive errors), statsmodels."""
    import pandas as pd
    from statsmodels.tsa.exponential_smoothing.ets import ETSModel
    seas = seasonal if season and season > 1 else None
    # A Series, not an array: get_prediction needs an index.
    m = ETSModel(pd.Series(np.asarray(y, float)), error="add", trend=trend, damped_trend=bool(trend and damped),
                 seasonal=seas, seasonal_periods=season if seas else None)
    r = m.fit(disp=False, maxiter=2000)
    f = r.get_prediction(start=len(y), end=len(y) + h - 1).summary_frame(alpha=1 - conf)
    name = f"ETS(A,{'N' if not trend else ('Ad' if damped else 'A')},{'A' if seas else 'N'})"
    return (f["mean"].to_numpy(), f["pi_lower"].to_numpy(), f["pi_upper"].to_numpy(),
            {"method": name, "aic": float(r.aic), "aicc": float(r.aicc), "sigma": float(np.sqrt(r.mse))})


def arima(y, h, conf, season=0, order=(1, 1, 1), seasonal_order=None):
    """ARIMA (statsmodels SARIMAX state space) with its prediction intervals."""
    from statsmodels.tsa.arima.model import ARIMA
    so = seasonal_order if seasonal_order and season and season > 1 else (0, 0, 0, 0)
    if so != (0, 0, 0, 0):
        so = (*so[:3], season)
    trend = "t" if order[1] == 1 and so[1] == 0 else "n"
    r = ARIMA(np.asarray(y, float), order=order, seasonal_order=so, trend=trend).fit()
    f = r.get_forecast(h)
    ci = np.asarray(f.conf_int(alpha=1 - conf))
    name = f"ARIMA{order}" + (f"{so[:3]}[{season}]" if so != (0, 0, 0, 0) else "")
    return np.asarray(f.predicted_mean), ci[:, 0], ci[:, 1], {"method": name, "aic": float(r.aic), "aicc": float(r.aicc), "sigma": float(np.sqrt(r.params[-1]))}


def auto(y, h, conf, season=0):
    """The ETS model with the lowest AICc among none, additive and damped trend, with
    an additive season when there are at least two full seasons (Hyndman et al. 2002)."""
    cands = []
    seasons = [None, "add"] if season and season > 1 and len(y) >= 2 * season + 2 else [None]
    for seas in seasons:
        for trend, damped in ((None, False), ("add", False), ("add", True)):
            if len(y) < 4 + (2 if trend else 0) + (season if seas else 0):
                continue
            try:
                cands.append(ets(y, h, conf, season, trend=trend, damped=damped, seasonal=seas))
            except Exception:  # a model that does not converge is left out
                continue
    if not cands:
        return naive(y, h, conf, season)
    best = min(cands, key=lambda c: c[3]["aicc"] if math.isfinite(c[3]["aicc"]) else math.inf)
    best[3]["candidates"] = len(cands)
    return best


METHODS = {
    "auto": auto,
    "simple": lambda y, h, c, s: ets(y, h, c, s),
    "holt": lambda y, h, c, s: ets(y, h, c, s, trend="add", damped=True),
    "holt_winters": lambda y, h, c, s: ets(y, h, c, s, trend="add", damped=True, seasonal="add"),
    "arima": arima,
    "naive": naive, "seasonal_naive": seasonal_naive, "drift": drift, "mean": mean_method,
}
