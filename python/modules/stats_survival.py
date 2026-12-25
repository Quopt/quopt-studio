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
"""stats.survival — Kaplan–Meier curves, the log-rank test and Cox regression.

Kind combine. Each row is a person (or firm, machine) with a time and an
event indicator (1: the event happened at that time; 0: still without event
at that time, censored).
- Kaplan–Meier: S(t) = Π (1 − d_j / n_j) over event times t_j ≤ t, with
  Greenwood's variance and a 95 % interval on the log(−log) scale
  (Kalbfleisch & Prentice), which stays within 0 and 1.
- Log-rank test (Mantel 1966): observed against expected events per group,
  χ² with groups − 1 degrees of freedom.
- Cox proportional hazards regression (statsmodels PHReg, Breslow ties):
  hazard ratios with 95 % intervals, and the proportional hazards check of
  Grambsch & Therneau (correlation of scaled Schoenfeld residuals with time).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, design, is_missing, label, labels, numbers, per_value, result, table


def km(t, e, conf=0.95):
    from scipy import stats

    z = stats.norm.ppf(0.5 + conf / 2)
    order = np.argsort(t, kind="stable")
    t, e = t[order], e[order]
    times, start, count = np.unique(t, return_index=True, return_counts=True)
    at_risk, events = len(t) - start, np.add.reduceat(e == 1, start, dtype=int)
    S, var_sum, out = 1.0, 0.0, []
    for tj, at, d, c in zip(times, at_risk.tolist(), events.tolist(), (count - events).tolist()):
        if d:
            S *= 1 - d / at
            if at > d:
                var_sum += d / (at * (at - d))
        if S > 0 and S < 1 and var_sum > 0:
            se_ll = math.sqrt(var_sum) / abs(math.log(S))
            lo, hi = S ** math.exp(z * se_ll), S ** math.exp(-z * se_ll)
        else:
            lo = hi = S
        out.append([float(tj), at, d, c, S, math.sqrt(var_sum) * S, lo, hi])
    return out


def median_of(curve, col=4):
    for r in curve:
        if r[col] <= 0.5:
            return r[0]
    return None


def logrank(t, e, g):
    from scipy import stats

    levels = sorted(set(g))
    k = len(levels)
    times = np.unique(t[e == 1])
    O = np.zeros(k)
    E = np.zeros(k)
    V = np.zeros((k, k))
    at_risk, events = [], []  # per time a row, per group a column
    for lv in levels:
        tg, te = np.sort(t[g == lv]), np.sort(t[(g == lv) & (e == 1)])
        at_risk.append(len(tg) - np.searchsorted(tg, times, side="left"))
        events.append(np.searchsorted(te, times, side="right") - np.searchsorted(te, times, side="left"))
    for nk, dk in zip(np.column_stack(at_risk), np.column_stack(events)):
        n, d = nk.sum(), dk.sum()
        O += dk
        E += d * nk / n
        if n > 1:
            V += d * (n - d) / (n - 1) * (np.diag(nk / n) - np.outer(nk, nk) / n ** 2)
    diff = (O - E)[:-1]
    chi2 = float(diff @ np.linalg.pinv(V[:-1, :-1]) @ diff)
    return levels, O, E, chi2, k - 1, float(stats.chi2.sf(chi2, k - 1))


def combine(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.survival")
    tc = column(T, params.get("time"), "time", numeric=True)
    ec = column(T, params.get("event"), "event")
    gc = params.get("group")
    preds = list(params.get("predictors") or [])
    conf = float(params.get("confidence", 0.95))
    t = numbers(T, tc)
    ev = T[ec].tolist()
    e = np.array(per_value(lambda v: np.nan if is_missing(v) else (1.0 if label(v).lower() in ("1", "1.0", "true", "yes", "event", "dead", "died") else 0.0 if label(v).lower() in ("0", "0.0", "false", "no", "censored", "alive") else np.nan), T[ec]))
    bad = [label(v) for v, x in zip(ev, e) if not is_missing(v) and np.isnan(x)]
    if bad:
        raise ValueError(f"event: use 1 for an event and 0 for censored (found '{bad[0]}')")
    keep = ~np.isnan(t) & ~np.isnan(e)
    if np.any(t[keep] < 0):
        raise ValueError("time: survival times cannot be negative")
    g = np.array(labels(T, gc) if gc else [None] * T.num_rows, dtype=object)
    if gc:
        column(T, gc, "group")
        keep &= np.not_equal(g, None)
    t, e, g = t[keep], e[keep].astype(int), g[keep]
    if len(t) < 2 or e.sum() == 0:
        raise ValueError("at least two rows and one event are needed")
    curves, summ = [], []
    groups = sorted(set(g)) if gc else [None]
    for lv in groups:
        sel = (g == lv) if gc else np.ones(len(t), dtype=bool)
        c = km(t[sel], e[sel], conf)
        curves += [[lv or "all", *r] for r in c]
        summ.append([lv or "all", int(sel.sum()), int(e[sel].sum()), median_of(c), median_of(c, 7), median_of(c, 6)])
    tests = []
    if gc and len(groups) > 1:
        levels, O, E, chi2, df, p = logrank(t, e, g)
        tests.append(["log-rank", chi2, df, p])
        for lv, o, ex in zip(levels, O, E):
            tests.append([f"observed/expected {lv}", float(o), float(ex), None])
    cox = []
    if preds:
        from statsmodels.duration.hazard_regression import PHReg

        X, names, kx = design(T, preds, constant=False)
        X = X[keep]
        okx = kx[keep]
        m = PHReg(t[okx], X[okx], status=e[okx], ties="breslow").fit()
        q = stats.norm.ppf(0.5 + conf / 2)
        for nm, b, se in zip(names, m.params, m.bse):
            cox.append([nm, float(b), float(math.exp(b)), float(se), float(b / se), float(2 * stats.norm.sf(abs(b / se))), float(math.exp(b - q * se)), float(math.exp(b + q * se))])
        # Proportional hazards check: correlation of scaled Schoenfeld residuals with the rank of time.
        try:
            sr = m.schoenfeld_residuals
            ev_rows = ~np.isnan(sr[:, 0])
            tt = stats.rankdata(t[okx][ev_rows])
            for j, nm in enumerate(names):
                r, pv = stats.pearsonr(tt, sr[ev_rows, j]) if ev_rows.sum() > 2 else (math.nan, math.nan)
                cox.append([f"PH check: {nm}", float(r), None, None, None, float(pv), None, None])
        except Exception:  # noqa: BLE001 - the check is a help, not part of the fit
            pass
    ctx.note(rows=int(len(t)), events=int(e.sum()))
    return {"curve": result([("group", STRING), ("time", NUMBER), ("at_risk", NUMBER), ("events", NUMBER), ("censored", NUMBER), ("survival", NUMBER), ("se", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], curves),
            "summary": result([("group", STRING), ("n", NUMBER), ("events", NUMBER), ("median", NUMBER), ("median_ci_low", NUMBER), ("median_ci_high", NUMBER)], summ),
            "tests": result([("test", STRING), ("statistic", NUMBER), ("df", NUMBER), ("p", NUMBER)], tests),
            "cox": result([("term", STRING), ("coefficient", NUMBER), ("hazard_ratio", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("hr_low", NUMBER), ("hr_high", NUMBER)], cox)}
