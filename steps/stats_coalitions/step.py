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
"""stats.coalitions — winning and minimal winning coalitions, and voting power.

Input: one row per party with its seats and optionally a left–right
position. A coalition wins when its seats reach the quota (by default a
majority: half the seats, rounded down, plus one).
  - minimal winning: every party is needed (Riker 1962);
  - minimal connected: the parties are neighbours on the left–right scale
    with no party in between left out (Axelrod 1970);
  - surplus seats and the ideological range (left–right distance).
Power indices count how often a party is pivotal:
  - Shapley–Shubik (1954): the share of orderings in which the party turns a
    losing coalition into a winning one;
  - Banzhaf (1965): the share of swings (winning coalitions that lose
    without the party), normalised over parties, with the raw swing count.
Both are computed exactly by counting coalitions per size and seat total
(dynamic programming), so a parliament with 20 parties takes no time.
"""
import itertools
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, numbers, result, table


def counts_without(w, i):
    """C[k][s] = number of coalitions of k parties, not containing i, with s seats."""
    n, tot = len(w), int(sum(w))
    C = np.zeros((n + 1, tot + 1))
    C[0][0] = 1
    for j in range(n):
        if j == i:
            continue
        wj = int(w[j])
        C[1:, wj:] = C[1:, wj:] + C[:-1, :tot + 1 - wj]
    return C


def power(w, q):
    n = len(w)
    ss, bz = [], []
    for i in range(n):
        C = counts_without(w, i)
        lo, hi = max(q - int(w[i]), 0), q - 1
        if lo > hi:
            ss.append(0.0), bz.append(0)
            continue
        piv = C[:, lo:hi + 1].sum(axis=1)  # per size k: coalitions where i is pivotal
        ss.append(float(sum(piv[k] * math.factorial(k) * math.factorial(n - k - 1) for k in range(n)) / math.factorial(n)))
        bz.append(int(round(piv.sum())))
    return ss, bz


def combine(params, ctx, inputs=None):
    T = table(inputs, "Analyse coalitions and power", "seats")
    pc = column(T, params.get("party") or "party", "party")
    sc = column(T, params.get("seats") or "seats", "seats", numeric=True)
    parties = [label(v) for v in T[pc].tolist()]
    w = numbers(T, sc)
    if np.isnan(w).any() or (w < 0).any() or not np.allclose(w, np.round(w)):
        raise ValueError("seats must be whole numbers of 0 or more")
    w = w.astype(int)
    keep = w > 0
    parties = [p for p, k in zip(parties, keep) if k]
    w = w[keep]
    n, total = len(w), int(w.sum())
    if n < 2:
        raise ValueError("at least two parties with seats are needed")
    if n > 25:
        raise ValueError(f"{n} parties: at most 25")
    q = int(params.get("quota") or total // 2 + 1)
    if not 1 <= q <= total:
        raise ValueError(f"quota must be between 1 and {total}")
    pos = None
    poscol = params.get("position")
    if poscol:
        column(T, poscol, "position", numeric=True)
        pos = numbers(T, poscol)[keep]
        if np.isnan(pos).any():
            raise ValueError("position: every party with seats needs a left–right position")
    maxp = int(params.get("max_parties", 5))
    order = list(np.argsort(pos, kind="stable")) if pos is not None else None
    rank = {int(j): r for r, j in enumerate(order)} if order is not None else None
    rows = []
    for k in range(1, min(maxp, n) + 1):
        for S in itertools.combinations(range(n), k):
            s = int(w[list(S)].sum())
            if s < q:
                continue
            minimal = all(s - w[j] < q for j in S)
            conn = None
            rng_ = None
            if pos is not None:
                rs = sorted(rank[j] for j in S)
                conn = rs[-1] - rs[0] + 1 == len(rs)
                rng_ = float(pos[list(S)].max() - pos[list(S)].min())
            rows.append([" + ".join(parties[j] for j in sorted(S, key=lambda j: -w[j])), k, s, s - q, "yes" if minimal else "no",
                         None if conn is None else ("yes" if conn else "no"), rng_])
            if len(rows) > 20000:
                raise ValueError("more than 20,000 winning coalitions: lower max_parties")
    rows.sort(key=lambda r: (r[4] != "yes", r[1], r[3]))
    ss, bz = power(w, q)
    tb = sum(bz)
    prow = [[p, int(wi), wi / total, s_, b / tb if tb else 0.0, b] for p, wi, s_, b in zip(parties, w, ss, bz)]
    prow.sort(key=lambda r: -r[1])
    mw = [r for r in rows if r[4] == "yes"]
    if hasattr(ctx, "note"):
        ctx.note(parties=n, quota=q, winning=len(rows))
    return {
        "coalitions": result([("coalition", STRING), ("parties", NUMBER), ("seats", NUMBER), ("surplus", NUMBER), ("minimal_winning", STRING), ("connected", STRING), ("range", NUMBER)], rows),
        "power": result([("party", STRING), ("seats", NUMBER), ("seat_share", NUMBER), ("shapley_shubik", NUMBER), ("banzhaf", NUMBER), ("swings", NUMBER)], prow),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["parties", n], ["seats", total], ["quota", q], ["winning_coalitions_listed", len(rows)], ["minimal_winning", len(mw)],
                                                                        ["minimal_connected", sum(1 for r in mw if r[5] == "yes") if pos is not None else None]]),
    }
