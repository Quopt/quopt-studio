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
"""sim.markov: a Markov chain over periods. x(t+1) = x(t) P, with P the
transition matrix (row: from, column: to; rows sum to 1). Gives the states
per period, the steady state (left eigenvector of P for eigenvalue 1, when
the chain is regular), mean time in each state and, for absorbing chains,
the expected periods until absorption (fundamental matrix N = (I - Q)^-1;
Kemeny & Snell 1960)."""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, result


def matrix(T, start):
    for c in ("from", "to", "probability"):
        column(T, c, "transitions")
    states = []
    for v in list(T["from"].tolist()) + list(T["to"].tolist()) + [r[0] for r in start]:
        if v is not None and str(v) not in states:
            states.append(str(v))
    k = len(states)
    P = np.zeros((k, k))
    for f, t, p in zip(T["from"].tolist(), T["to"].tolist(), T["probability"].tolist()):
        if f is None or t is None or p is None or p != p:
            raise ValueError("transitions: every row needs from, to and probability")
        if not 0 <= p <= 1:
            raise ValueError(f"transitions: probability {p} from {f} to {t} is not between 0 and 1")
        P[states.index(str(f)), states.index(str(t))] += p
    return states, P


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    T = inputs.get("transitions")
    S = inputs.get("start")
    if T is None:
        raise ValueError("Simulate states over time needs a transitions table (from, to, probability)")
    start = []
    if S is not None:
        column(S, "state", "start")
        column(S, "value", "start", numeric=True)
        start = [(str(a), float(b)) for a, b in zip(S["state"].tolist(), S["value"].tolist())]
    states, P = matrix(T, start)
    k = len(states)
    stay = params.get("stay", "rest")
    for i in range(k):
        s = P[i].sum()
        if s > 1 + 1e-9:
            raise ValueError(f"transitions: the probabilities out of '{states[i]}' add up to {s:.6g}, more than 1")
        if s < 1 - 1e-9:
            if stay == "rest":
                P[i, i] += 1 - s  # what does not move, stays
            else:
                raise ValueError(f"transitions: the probabilities out of '{states[i]}' add up to {s:.6g}, not 1")
    x = np.zeros(k)
    for s, v in start:
        x[states.index(s)] += v
    if not start or x.sum() == 0:
        x[0] = 1.0
    periods = int(params.get("periods", 20))
    if not 1 <= periods <= 100000:
        raise ValueError("periods must be between 1 and 100,000")
    t0 = float(params.get("start_period", 0))
    total = x.sum()
    rows, wide = [], []
    for t in range(periods + 1):
        for i in range(k):
            rows.append([t0 + t, states[i], float(x[i]), float(x[i] / total) if total else None])
        wide.append([t0 + t, *map(float, x)])
        x = x @ P
    # Steady state: left eigenvector for eigenvalue 1.
    absorbing = [i for i in range(k) if P[i, i] == 1.0]
    w, V = np.linalg.eig(P.T)
    ones = [j for j in range(k) if abs(w[j] - 1) < 1e-9]
    steady = None
    note = ""
    if len(ones) == 1:
        v = np.real(V[:, ones[0]])
        steady = v / v.sum()
        note = "unique steady state"
    else:
        note = f"{len(ones)} independent steady states: the long run depends on where the chain starts"
    st_rows = []
    for i in range(k):
        stay_p = P[i, i]
        st_rows.append([states[i], float(steady[i]) if steady is not None else None, float(stay_p),
                        float(1 / (1 - stay_p)) if stay_p < 1 else None, "absorbing" if i in absorbing else "transient" if absorbing else "recurrent"])
    absorb = []
    if absorbing and len(absorbing) < k:
        tr = [i for i in range(k) if i not in absorbing]
        Q = P[np.ix_(tr, tr)]
        R = P[np.ix_(tr, absorbing)]
        try:
            N = np.linalg.inv(np.eye(len(tr)) - Q)
        except np.linalg.LinAlgError:
            N = None
        if N is not None:
            steps = N.sum(axis=1)
            B = N @ R
            for a, i in enumerate(tr):
                absorb.append([states[i], float(steps[a])] + [float(B[a, b]) for b in range(len(absorbing))])
    if hasattr(ctx, "note"):
        ctx.note(states=k, periods=periods, steady=note)
    return {"states": result([("period", NUMBER), ("state", STRING), ("value", NUMBER), ("share", NUMBER)], rows),
            "series": result([("period", NUMBER)] + [(s, NUMBER) for s in states], wide),
            "steady_state": result([("state", STRING), ("share", NUMBER), ("stay_probability", NUMBER), ("mean_periods_in_state", NUMBER), ("type", STRING)], st_rows),
            "absorption": result([("from", STRING), ("expected_periods", NUMBER)] + [(f"ends_in_{states[i]}", NUMBER) for i in absorbing], absorb),
            "matrix": result([("from", STRING)] + [(s, NUMBER) for s in states], [[states[i], *map(float, P[i])] for i in range(k)])}
