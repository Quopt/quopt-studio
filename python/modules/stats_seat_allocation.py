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
"""stats.seat_allocation — votes to seats.

Kind `combine`. Highest averages: each next seat goes to the party with the
highest votes / divisor(seats so far): D'Hondt s + 1, Sainte-Laguë 2s + 1.
Largest remainder: quota = votes / seats (Hare) or floor(votes / (seats + 1))
+ 1 (Droop); full quotas first, then the largest remainders. Dutch rules
(Kieswet P, since 2017): quota = valid votes / seats; parties below one
quota get nothing; full seats = floor(votes / quota); the remainder seats go
one by one to the highest average votes / (seats + 1). List combinations
first compete as one list, then share their seats with the same method.
Ties go to the party with more votes, then the name (Dutch law: by lot,
which the steps table marks). Gallagher LSq = sqrt(½ Σ (v% - s%)²);
effective number of parties = 1 / Σ p² (Laakso and Taagepera).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, result, stat_table, table

METHODS = ("dhondt", "sainte_lague", "hare", "droop", "dutch")


def highest_averages(votes, seats, divisor, start=None, log=None, names=None):
    got = list(start) if start else [0] * len(votes)
    for _ in range(seats - sum(got)):
        q = [v / divisor(s) if v > 0 else -1 for v, s in zip(votes, got)]
        best = max(range(len(votes)), key=lambda i: (q[i], votes[i], [-ord(c) for c in names[i]] if names else 0))
        tie = sum(1 for x in q if x == q[best]) > 1
        got[best] += 1
        if log is not None:
            log.append((best, q[best], "highest average" + (" (tie: by lot under Dutch law)" if tie else "")))
    return got


def largest_remainder(votes, seats, quota, log=None, names=None):
    full = [int(v // quota) for v in votes]
    if log is not None:
        for i, f in enumerate(full):
            for _ in range(f):
                log.append((i, votes[i] / quota, "full quota"))
    rem = [v / quota - f for v, f in zip(votes, full)]
    order = sorted(range(len(votes)), key=lambda i: (-rem[i], -votes[i], names[i] if names else ""))
    left = seats - sum(full)
    if left < 0:  # Droop can hand out one quota too many with tiny remainders
        return highest_averages(votes, seats, lambda s: s + 1, names=names)
    for i in order[:left]:
        full[i] += 1
        if log is not None:
            log.append((i, rem[i], "largest remainder"))
    return full


def allocate(votes, seats, method, names, log=None):
    total = sum(votes)
    if method == "dhondt":
        return highest_averages(votes, seats, lambda s: s + 1, log=log, names=names)
    if method == "sainte_lague":
        return highest_averages(votes, seats, lambda s: 2 * s + 1, log=log, names=names)
    if method == "hare":
        return largest_remainder(votes, seats, total / seats, log=log, names=names)
    if method == "droop":
        return largest_remainder(votes, seats, math.floor(total / (seats + 1)) + 1, log=log, names=names)
    quota = total / seats
    start = [int(v // quota) for v in votes]
    if log is not None:
        for i, f in enumerate(start):
            for _ in range(f):
                log.append((i, votes[i] / quota, "full quota"))
    return highest_averages(votes, seats, lambda s: s + 1, start=start, log=log, names=names)


def combine(params, ctx, inputs=None):
    T = table(inputs, "stats.seat_allocation")
    pc = column(T, params.get("party"), "party")
    vc = column(T, params.get("votes"), "votes", numeric=True)
    method = params.get("method", "dhondt")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    seats = int(params.get("seats", 150))
    if seats < 1:
        raise ValueError("seats: at least 1")
    names, votes, combos = [], [], []
    cc = params.get("combination") or ""
    if cc:
        column(T, cc, "combination")
    for i in range(T.num_rows):
        p, v = T[pc][i], T[vc][i]
        if is_missing(p) or is_missing(v):
            continue
        if float(v) < 0:
            raise ValueError(f"votes: {label(p)} has a negative number of votes")
        names.append(label(p))
        votes.append(float(v))
        combos.append(label(T[cc][i]) if cc and not is_missing(T[cc][i]) else "")
    if len(set(names)) != len(names):
        raise ValueError("party: a party occurs twice; add up its votes first (Group and aggregate)")
    total = sum(votes)
    if total <= 0:
        raise ValueError("votes: there are no votes")
    thr = float(params.get("threshold") or 0)
    quota = total / seats
    passed = [v >= quota if method == "dutch" else 100 * v / total >= thr for v in votes]
    # lists that compete: single parties, or combinations of parties that passed
    units = {}
    for i, (c, ok) in enumerate(zip(combos, passed)):
        if ok:
            units.setdefault(c or f"\x00{i}", []).append(i)
    keys = list(units)
    uvotes = [sum(votes[i] for i in units[k]) for k in keys]
    unames = [names[units[k][0]] if k.startswith("\x00") else k for k in keys]
    log = []
    useats = allocate(uvotes, seats, method, unames, log=log) if keys else []
    got = [0] * len(names)
    steps = []
    for k, s in zip(keys, useats):
        members = units[k]
        if len(members) == 1:
            got[members[0]] = s
        else:
            sub = allocate([votes[i] for i in members], s, "dhondt" if method == "dutch" else method, [names[i] for i in members])
            for i, x in zip(members, sub):
                got[i] = x
    for n_, (u, q, why) in enumerate(log, 1):
        steps.append([float(n_), unames[u], q, why])
    vp = [100 * v / total for v in votes]
    sp = [100 * s / seats for s in got]
    rows = [[n, v, a, float(s), b, "yes" if ok else "no"] for n, v, a, s, b, ok in zip(names, votes, vp, got, sp, passed)]
    rows.sort(key=lambda r: (-r[3], -r[1]))
    gallagher = math.sqrt(0.5 * sum((a - b) ** 2 for a, b in zip(vp, sp)))
    enp_v = 1 / sum((v / total) ** 2 for v in votes)
    enp_s = 1 / sum((s / seats) ** 2 for s in got if s) if any(got) else None
    summary = stat_table([("seats", float(seats)), ("votes", total), ("quota (votes / seats)", quota), ("parties with seats", float(sum(1 for s in got if s))),
                          ("Gallagher index", gallagher), ("effective number of parties (votes)", enp_v), ("effective number of parties (seats)", enp_s)])
    return {"seats": result([("party", STRING), ("votes", NUMBER), ("vote_pct", NUMBER), ("seats", NUMBER), ("seat_pct", NUMBER), ("passed_threshold", STRING)], rows),
            "summary": summary,
            "steps": result([("seat", NUMBER), ("to", STRING), ("quotient_or_remainder", NUMBER), ("rule", STRING)], steps)}
