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
"""stats.explain_prediction: why does a model predict this value? (ADR-0026)

The why-analysis of a regression and of a forecast (owner, 2026-12-21). Every
number is computed from the step's own coefficients or series:

- A regression (linear, logistic, count, panel, quantile, IV: a coefficients
  table with a term and a coefficient per row). The prediction for a row is
  the prediction for the reference (the mean of every predictor) plus, per
  term, coefficient × (the row's value − the reference value). With `by`,
  `from` and `to` the same for the difference between the means of two groups.
  The parts add up exactly on the scale of the model: the value itself for a
  linear model, the log-odds for a logistic one (the probabilities are given
  too), the log of the rate for a count model.
- A forecast (the forecast output of ts.forecast): the series, past and
  forecast, split into a straight trend line fitted on the past, a season (the
  mean deviation from the trend per position in the season) and the rest. A
  forecast period is level + trend + season + rest.
"""
import math

import numpy as np
from stats_common import column, is_missing, label, numbers, per_value, result

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

COEF_NAMES = ("B", "coefficient", "estimate", "b", "coef")


def _lines(lines):
    return Batch(Schema([Field("line", STRING)]), {"line": np.array([str(x) for x in lines], dtype=object)})


def _fmt(x):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return "–"
    a = abs(x)
    return f"{x:,.0f}" if a >= 1000 else f"{x:.1f}" if a >= 10 else f"{x:.2f}" if a >= 0.1 else f"{x:.3g}"


def _pct(x):
    return "–" if x is None or (isinstance(x, float) and math.isnan(x)) else f"{x:.0f}%"


def where_rows(T, where):
    keep = np.ones(T.num_rows, dtype=bool)
    for c, v in (where or {}).items():
        column(T, c, "where")
        keep &= np.array(per_value(lambda x: not is_missing(x) and label(x) == label(v), T[c]))
    return np.nonzero(keep)[0]


# ------------------------------------------------------------ regression
def coefficients(C):
    term = "term" if "term" in C.schema else C.schema.names[0]
    coef = next((c for c in COEF_NAMES if c in C.schema and C.schema[c].type == NUMBER), None)
    if coef is None:
        raise ValueError(f"coefficients: no coefficient column ({', '.join(COEF_NAMES)}); columns: {', '.join(C.schema.names)}")
    out = []
    for t, b in zip(C[term].tolist(), numbers(C, coef)):
        if is_missing(t) or math.isnan(b):
            continue
        out.append((str(t), float(b)))
    return out


def term_values(T, term, idx):
    """The values of a term in the rows idx: a number column, col=level (0/1) or the constant."""
    if term == "(constant)":
        return np.ones(len(idx))
    if term in T.schema and T.schema[term].type == NUMBER:
        return numbers(T, term)[idx]
    if "=" in term:
        c, lv = term.split("=", 1)
        if c in T.schema:
            return np.array([0.0 if is_missing(T[c][i]) else float(label(T[c][i]) == lv) for i in idx])
    return None


def inverse(link, z):
    if link == "logit":
        return 1 / (1 + math.exp(-z))
    if link == "log":
        return math.exp(z)
    return z


def explain_regression(params, C, T):
    terms = coefficients(C)
    link = params.get("link") or "identity"
    if link not in ("identity", "logit", "log"):
        raise ValueError("link must be identity, logit or log")
    idx = where_rows(T, params.get("where"))
    by, a, b = params.get("by") or "", params.get("from"), params.get("to")
    row = params.get("row")
    if by:
        column(T, by, "by")
        vals = list(dict.fromkeys(label(T[by][i]) for i in idx if not is_missing(T[by][i])))
        a = vals[0] if a in (None, "") else label(a)
        b = vals[-1] if b in (None, "") else label(b)
        for v in (a, b):
            if v not in vals:
                raise ValueError(f"'{v}' is not a value of '{by}'. Values: {', '.join(vals[:12])}")
        ia = np.array([i for i in idx if label(T[by][i]) == a])
        ib = np.array([i for i in idx if label(T[by][i]) == b])
        ref_name, at_name = f"the mean of {by} = {a} ({len(ia)} rows)", f"the mean of {by} = {b} ({len(ib)} rows)"
    else:
        if row in (None, ""):
            raise ValueError("give row (a row number, from 1) or by, from and to (two groups to compare)")
        r = int(row) - 1
        if not 0 <= r < T.num_rows:
            raise ValueError(f"row: between 1 and {T.num_rows}")
        ia, ib = idx, np.array([r])
        ref_name, at_name = f"the mean row of the data ({len(idx)} rows)", f"row {r + 1}"
    rows, skipped = [], []
    z0 = z1 = 0.0
    for t, coef in terms:
        x0, x1 = term_values(T, t, ia), term_values(T, t, ib)
        if x0 is None:
            skipped.append(t)
            continue
        m0, m1 = float(np.nanmean(x0)), float(np.nanmean(x1))
        z0 += coef * m0
        z1 += coef * m1
        rows.append([t, coef, m0, m1, coef * (m1 - m0)])
    d = z1 - z0
    for r in rows:
        r.append(r[4] / d * 100 if d else math.nan)
    rows.sort(key=lambda r: -abs(r[4]))
    scale = {"identity": "", "logit": " (log-odds)", "log": " (log of the rate)"}[link]
    lines = [f"Prediction{scale} for {at_name}: {_fmt(z1)}; for {ref_name}: {_fmt(z0)}; difference {_fmt(d)}."]
    if link != "identity":
        what = "probability" if link == "logit" else "rate"
        lines.append(f"As a {what}: {_fmt(inverse(link, z1))} against {_fmt(inverse(link, z0))}"
                     f"{f' (rate ratio {math.exp(d):.2f})' if link == 'log' else f' (odds ratio {math.exp(d):.2f})'}.")
    lines.append("Per term: coefficient × (value − reference value), largest first; the parts add up to the difference:")
    for t, coef, m0, m1, c, s in rows:
        if t == "(constant)":
            continue
        lines.append(f"- {t}: {_fmt(m0)} → {_fmt(m1)}, × {_fmt(coef)} = {c:+.4g} ({_pct(s)} of the difference)")
    if skipped:
        lines.append(f"Terms not in the data, left out: {', '.join(skipped[:8])}.")
    tab = result([("term", STRING), ("coefficient", NUMBER), ("reference_value", NUMBER), ("value", NUMBER),
                  ("contribution", NUMBER), ("share_pct", NUMBER)], [r for r in rows if r[0] != "(constant)"])
    return lines, tab


# ------------------------------------------------------------ forecast
def explain_forecast(params, F):
    if "kind" not in F.schema:
        raise ValueError("forecast: the forecast output of ts.forecast is needed (it has a column kind: actual or forecast)")
    names = F.schema.names
    k = names.index("kind")  # ts.forecast: (groups…, time, kind, value, lower, upper)
    value = params.get("value") or (names[k + 1] if k + 1 < len(names) else None)
    column(F, value, "value", numeric=True)
    time = params.get("time") or (names[k - 1] if k > 0 else None)
    idx = where_rows(F, params.get("where"))
    y = numbers(F, value)[idx]
    kind = [str(F["kind"][i]) for i in idx]
    tl = [label(F[time][i]) for i in idx] if time else [str(i + 1) for i in range(len(idx))]
    past = np.array([k == "actual" for k in kind])
    if past.sum() < 3:
        raise ValueError("forecast: fewer than three past values (narrow to one group with where)")
    i = np.arange(len(y), dtype=float)
    bt, at = np.polyfit(i[past], y[past], 1)
    trend = at + bt * i
    s = int(params.get("season") or 0)
    season = np.zeros(len(y))
    if s > 1 and past.sum() >= 2 * s:
        dev = y[past] - trend[past]
        pos = (i[past] % s).astype(int)
        idxs = np.array([dev[pos == k].mean() if (pos == k).any() else 0.0 for k in range(s)])
        idxs -= idxs.mean()
        season = idxs[(i % s).astype(int)]
    rest = y - trend - season
    fut = np.nonzero(~past)[0]
    if not len(fut):
        raise ValueError("forecast: there is no forecast period")
    p = params.get("period")
    k = fut[-1] if p in (None, "") else next((j for j in range(len(tl)) if tl[j] == label(p)), None)
    if k is None:
        raise ValueError(f"period: '{p}' is not a period of the forecast")
    last = np.nonzero(past)[0][-1]
    lines = [f"{value} at {tl[k]} ({'forecast' if not past[k] else 'actual'}): {_fmt(y[k])} = trend {_fmt(trend[k])} + season {_fmt(season[k])} + rest {_fmt(rest[k])}.",
             f"The trend line, fitted on the {int(past.sum())} past values: {_fmt(at)} at {tl[0]}, {bt:+.4g} per period.",
             f"From the last actual value ({tl[last]}: {_fmt(y[last])}) to {tl[k]}: {_fmt(y[k] - y[last])} = trend {_fmt(trend[k] - trend[last])}"
             f" + season {_fmt(season[k] - season[last])} + rest {_fmt(rest[k] - rest[last])}."]
    if s <= 1:
        lines.append("No season (the series has none, or season was not set): only trend and rest.")
    else:
        lines.append(f"Season of {s} periods: the mean deviation from the trend per position, from {_fmt(season.min())} to {_fmt(season.max())}.")
    tab = result([("period", STRING), ("kind", STRING), ("value", NUMBER), ("trend", NUMBER), ("season", NUMBER), ("rest", NUMBER)],
                 [[tl[j], kind[j], float(y[j]), float(trend[j]), float(season[j]), float(rest[j])] for j in range(len(y))])
    return lines, tab


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if inputs.get("forecast") is not None:
        lines, tab = explain_forecast(params, inputs["forecast"])
    else:
        C, T = inputs.get("coefficients"), inputs.get("data")
        if C is None or T is None:
            raise ValueError("stats.explain_prediction needs coefficients and data (a regression) or forecast (ts.forecast)")
        lines, tab = explain_regression(params, C, T)
    ctx.note(lines=len(lines), rows=tab.num_rows)
    return {"text": _lines(lines), "contributions": tab}
