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
"""harm.frequency — a visible frequency correction (ADR-0036), both ways.

To a coarser frequency (month to quarter or year, quarter to year): sum for
flows, mean for rates and averages, last or first for stocks; a period is
only filled when all its sub-periods are there (or, with allow_incomplete,
it is flagged).

To a finer frequency (year to quarter or month, quarter to month): temporal
disaggregation by the proportional Denton method in Cholette's form
(Denton 1971; Cholette 1984; IMF Quarterly National Accounts Manual, ch. 6):
the fine series follows the movement of an indicator (a related series at the
fine frequency, such as the monthly non-seasonally-adjusted rate) as closely
as possible, while its sums (flows) or means (rates) over each coarse period
equal the coarse figures exactly. Without an indicator the fine series is
the smoothest one that meets the coarse figures (additive Denton on a
constant). Solved as one linear system per group.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, numbers, result, table
from ts_common import label_of, times

PER = {("month", "quarter"): 3, ("month", "year"): 12, ("quarter", "year"): 4}
RANK = {"month": 0, "quarter": 1, "year": 2}


def coarse_of(kind, target, o):
    o = int(o)
    if kind == "month":
        return o // 3 if target == "quarter" else o // 12
    return o // 4  # quarter -> year


def denton(Y, k, how, indicator=None):
    """Fine series x (len k·len(Y)) with sum (or mean) per block equal to Y, following the indicator."""
    m = len(Y)
    n = m * k
    C = np.zeros((m, n))
    for i in range(m):
        C[i, i * k:(i + 1) * k] = 1.0 if how == "sum" else 1.0 / k
    D = np.diff(np.eye(n), axis=0)
    if indicator is None:
        Wi = np.eye(n)
        # additive Denton on a constant: minimise sum of squared first differences of x
        A = D.T @ D
        z = np.zeros(n)
    else:
        ind = np.asarray(indicator, dtype=float)
        if np.any(ind <= 0):
            raise ValueError("indicator: the proportional Denton method needs positive indicator values")
        Ii = np.diag(1.0 / ind)
        A = Ii @ D.T @ D @ Ii
        z = np.zeros(n)
    K = np.block([[A + 1e-12 * np.eye(n), C.T], [C, np.zeros((m, m))]])
    rhs = np.concatenate([A @ z, Y])
    sol = np.linalg.solve(K, rhs)
    return sol[:n]


def combine(params, ctx, inputs=None):
    T = table(inputs, "Change frequency")
    tc = column(T, params.get("time"), "time")
    vc = column(T, params.get("value"), "value", numeric=True)
    target = params.get("to")
    if target not in ("month", "quarter", "year"):
        raise ValueError("to: month, quarter or year")
    how = params.get("method", "mean")
    if how not in ("sum", "mean", "last", "first"):
        raise ValueError("method: sum (flows), mean (rates, averages), last or first (stocks)")
    groups = list(params.get("group_by") or [])
    kind, ords = times(T[tc].tolist())
    if kind not in RANK:
        raise ValueError(f"time: frequency conversion needs months, quarters or years, not {kind}s")
    y = numbers(T, vc)
    out, log = [], []
    gi = group_index(T, groups)
    ind_c = params.get("indicator")
    if RANK[target] > RANK[kind]:
        k = PER[(kind, target)]
        for key, idx in gi.items():
            buckets = {}
            for i in idx:
                if not np.isnan(y[i]):
                    buckets.setdefault(coarse_of(kind, target, ords[i]), []).append((ords[i], y[i]))
            for c_, v in sorted(buckets.items()):
                v.sort()
                full = len(v) == k
                if not full and not params.get("allow_incomplete"):
                    log.append([*key, label_of(target, c_), f"left out: {len(v)} of {k} {kind}s"])
                    continue
                vals = np.array([b for _, b in v])
                agg = {"sum": vals.sum(), "mean": vals.mean(), "last": vals[-1], "first": vals[0]}[how]
                out.append([*key, label_of(target, c_), float(agg), len(v), "" if full else "incomplete"])
        mode = f"aggregated {kind}s to {target}s by {how}"
    elif RANK[target] < RANK[kind]:
        k = PER[(target, kind)]
        if how not in ("sum", "mean"):
            raise ValueError("method: to a finer frequency use sum (flows: the parts add up) or mean (rates: the parts average to the figure)")
        I = None
        if ind_c:
            I = table(inputs, "Change frequency", "indicator") if "indicator" in (inputs or {}) else None
            if I is None:
                raise ValueError("indicator: connect the fine-frequency series to the indicator input")
            itc = column(I, params.get("indicator_time") or tc, "indicator time")
            ivc = column(I, ind_c, "indicator", numeric=True)
            ik, io = times(I[itc].tolist())
            if ik != target:
                raise ValueError(f"indicator: its time column has {ik}s; it must have {target}s")
            igi = group_index(I, groups) if groups else {(): np.arange(I.num_rows)}
            iv = numbers(I, ivc)
        for key, idx in gi.items():
            sel = [i for i in idx if not np.isnan(y[i])]
            sel.sort(key=lambda i: ords[i])
            if len(sel) < 1:
                continue
            o0 = [int(ords[i]) for i in sel]
            if any(b - a != 1 for a, b in zip(o0, o0[1:])):
                raise ValueError(f"group {', '.join(map(str, key)) or 'all'}: the {kind}s must be consecutive for disaggregation")
            Y = np.array([y[i] for i in sel])
            first_fine = o0[0] * k  # year -> months: year*12; quarter -> months: q*3; year -> quarters: year*4
            fine = list(range(first_fine, first_fine + k * len(Y)))
            indv = None
            if I is not None:
                lookup = {int(io[j]): iv[j] for j in igi.get(key, [])}
                miss = [f for f in fine if f not in lookup or np.isnan(lookup[f])]
                if miss:
                    raise ValueError(f"indicator: no value for {label_of(target, miss[0])}{' in group ' + ', '.join(map(str, key)) if key else ''}")
                indv = [lookup[f] for f in fine]
            x = denton(Y, k, how, indv)
            for f, v in zip(fine, x):
                out.append([*key, label_of(target, f), float(v), 1, "disaggregated"])
        mode = f"disaggregated {kind}s to {target}s (Denton{', proportional to ' + ind_c if ind_c else ', smoothest path'}), {how} preserved"
    else:
        raise ValueError(f"to: the data are already {kind}s")
    if hasattr(ctx, "note"):
        ctx.note(rows=len(out), mode=mode)
    G = [(g, STRING) for g in groups]
    return {
        "data": result(G + [(tc, STRING), (vc, NUMBER), ("parts", NUMBER), ("note", STRING)], out),
        "log": result([("step", STRING), ("detail", STRING)], [["mode", mode]] + [[f"{', '.join(map(str, l[:-2])) or 'all'} {l[-2]}", l[-1]] for l in log]),
    }
