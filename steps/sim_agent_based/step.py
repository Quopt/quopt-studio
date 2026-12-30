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
"""sim.agent_based — agents with simple rules on a grid, a network or in a
well-mixed population; counts per state over time.

Kind simulation, with two small input tables:
- agents: state, count (the starting number of agents per state; a state
  named "empty" is empty grid cells);
- rules: from, to, probability, contact (optional). Every time step each
  agent in state `from` changes to `to` with the probability; with a contact
  state the probability applies per neighbour in that state:
  p = 1 − (1 − probability)^k, k the number of such neighbours (as in an
  epidemic). Several rules from one state compete; all agents update at
  once (synchronous).
Space: grid (width × width cells, eight neighbours, the edges wrap round),
network (Watts & Strogatz 1998: a ring where each agent knows `neighbours`
others, each link rewired with probability `rewire`) or well_mixed (each
step every agent meets `contacts` agents drawn at random).
Movement (grid only, Schelling 1971): an agent whose share of neighbours
in its own state is below `move_threshold` moves to a random empty cell.
"""
import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import result

SPACES = ("grid", "network", "well_mixed")


def read_inputs(inputs):
    if not inputs or "agents" not in inputs:
        raise ValueError("connect a table 'agents' with the columns state and count")
    A = inputs["agents"]
    if not {"state", "count"} <= set(A.schema.names):
        raise ValueError("agents: the columns state and count are needed")
    states, counts = [], []
    for s, c in zip(A["state"].tolist(), A["count"].tolist()):
        s = str(s).strip()
        if not s or s in states:
            raise ValueError(f"agents: each state once, with a name ({s!r})")
        if not float(c) >= 0 or float(c) != int(float(c)):
            raise ValueError(f"agents: the count of {s} must be a whole number, 0 or more")
        states.append(s)
        counts.append(int(float(c)))
    rules = []
    R = inputs.get("rules")
    if R is not None and R.num_rows:
        if not {"from", "to", "probability"} <= set(R.schema.names):
            raise ValueError("rules: the columns from, to and probability are needed (contact is optional)")
        cont = R["contact"].tolist() if "contact" in R.schema.names else [None] * R.num_rows
        for k, (a, b, p, c) in enumerate(zip(R["from"].tolist(), R["to"].tolist(), R["probability"].tolist(), cont), 1):
            a, b = str(a).strip(), str(b).strip()
            c = None if c is None or (isinstance(c, float) and np.isnan(c)) or str(c).strip() == "" else str(c).strip()
            for s in (a, b) + ((c,) if c else ()):
                if s not in states:
                    raise ValueError(f"rules, row {k}: state '{s}' is not in the agents table")
            if "empty" in (a, b):
                raise ValueError(f"rules, row {k}: empty cells follow no rules")
            if not 0 <= float(p) <= 1:
                raise ValueError(f"rules, row {k}: probability between 0 and 1")
            rules.append((states.index(a), states.index(b), float(p), None if c is None else states.index(c)))
    return states, counts, rules


def ring_network(n, k, rewire, rng):
    """Neighbour lists of a Watts-Strogatz small world (k even, k/2 on each side)."""
    if k % 2 or not 2 <= k < n:
        raise ValueError("neighbours: an even number, at least 2 and less than the number of agents")
    nb = [set() for _ in range(n)]
    for i in range(n):
        for j in range(1, k // 2 + 1):
            nb[i].add((i + j) % n)
            nb[(i + j) % n].add(i)
    for i in range(n):
        for j in range(1, k // 2 + 1):
            t = (i + j) % n
            if rng.random() < rewire and t in nb[i]:
                choices = [x for x in range(n) if x != i and x not in nb[i]]
                if choices:
                    new = choices[int(rng.integers(len(choices)))]
                    nb[i].discard(t)
                    nb[t].discard(i)
                    nb[i].add(new)
                    nb[new].add(i)
    return [np.array(sorted(s), dtype=int) for s in nb]


def grid_neighbours(w):
    idx = np.arange(w * w).reshape(w, w)
    out = []
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            if dx or dy:
                out.append(np.roll(np.roll(idx, dx, 0), dy, 1).ravel())
    return np.column_stack(out)  # cell -> its 8 neighbours


def one_run(states, counts, rules, params, rng):
    space = params.get("space", "well_mixed")
    S = len(states)
    empty = states.index("empty") if "empty" in states else None
    n = sum(counts)
    if n == 0:
        raise ValueError("agents: no agents to simulate")
    if space == "grid":
        w = int(params.get("width") or 0) or int(np.ceil(np.sqrt(n)))
        if w * w != n:
            raise ValueError(f"grid: the counts must add up to width × width = {w * w} cells (now {n}); use the state 'empty' for empty cells")
        nbr = grid_neighbours(w)
    elif space == "network":
        if empty is not None:
            raise ValueError("the state 'empty' is for grids only")
        nbr = ring_network(n, int(params.get("neighbours", 4)), float(params.get("rewire", 0.1)), rng)
        ends, owner = np.concatenate(nbr), np.repeat(np.arange(n), [len(nb) for nb in nbr])  # every tie: the neighbour and whose it is
    elif space == "well_mixed":
        if empty is not None:
            raise ValueError("the state 'empty' is for grids only")
        nbr = None
    else:
        raise ValueError(f"space must be one of {', '.join(SPACES)}")
    state = np.repeat(np.arange(S), counts)
    rng.shuffle(state)
    steps = int(params.get("steps", 50))
    if not 1 <= steps <= 10000:
        raise ValueError("steps must be between 1 and 10,000")
    thr = params.get("move_threshold")
    thr = None if thr in (None, "") else float(thr)
    if thr is not None and (space != "grid" or empty is None):
        raise ValueError("move_threshold works on a grid with empty cells (state 'empty')")
    contacts = int(params.get("contacts", 5))
    hist = [np.bincount(state, minlength=S)]
    sim = []

    def neighbour_counts(target):
        if space == "grid":
            return (state[nbr] == target).sum(axis=1)
        if space == "network":
            return np.bincount(owner[state[ends] == target], minlength=n)
        share = np.mean(state == target)
        return rng.binomial(contacts, share, size=n)

    def similarity():
        same = (state[nbr] == state[:, None]) & (state[nbr] != empty)
        occ = (state[nbr] != empty).sum(axis=1)
        m = (state != empty) & (occ > 0)
        return float((same.sum(axis=1)[m] / occ[m]).mean()) if m.any() else np.nan

    if thr is not None:
        sim.append(similarity())
    by_from = {}
    for a, b, p, c in rules:
        by_from.setdefault(a, []).append((b, p, c))
    for _ in range(steps):
        new = state.copy()
        for a, rs in by_from.items():
            who = np.flatnonzero(state == a)
            if not len(who):
                continue
            P = np.zeros((len(who), len(rs)))
            for j, (b, p, c) in enumerate(rs):
                P[:, j] = p if c is None else 1 - (1 - p) ** neighbour_counts(c)[who]
            tot = P.sum(axis=1)
            scale = np.where(tot > 1, tot, 1.0)
            cum = np.cumsum(P / scale[:, None], axis=1)
            u = rng.random(len(who))
            pick = (u[:, None] < cum).argmax(axis=1)
            moved = u < cum[:, -1]
            targets = np.array([b for b, _, _ in rs])
            new[who[moved]] = targets[pick[moved]]
        state = new
        if thr is not None:
            occ_n = (state[nbr] != empty).sum(axis=1)
            same = ((state[nbr] == state[:, None]) & (state[nbr] != empty)).sum(axis=1)
            unhappy = np.flatnonzero((state != empty) & (occ_n > 0) & (same < thr * occ_n))
            free = list(np.flatnonzero(state == empty))
            rng.shuffle(unhappy)
            for i in unhappy:
                if not free:
                    break
                j = free.pop(int(rng.integers(len(free))))
                state[j], state[i] = state[i], empty
                free.append(i)
            sim.append(similarity())
        hist.append(np.bincount(state, minlength=S))
    final = state
    return np.array(hist), sim, final, (w if space == "grid" else None), nbr


def simulate(params, ctx, inputs=None):
    states, counts, rules = read_inputs(inputs)
    reps = int(params.get("replications", 1))
    if not 1 <= reps <= 200:
        raise ValueError("replications must be between 1 and 200")
    seed = int(params.get("seed", 1))
    S = len(states)
    hist_all, sims, first = [], [], None
    for r in range(reps):
        h, sim, final, w, nbr = one_run(states, counts, rules, params, np.random.default_rng(seed + r))
        hist_all.append(h)
        sims.append(sim)
        if first is None:
            first = (final, w, nbr)
    H = np.array(hist_all, dtype=float)  # reps x time x states
    steps = H.shape[1]
    has_sim = bool(sims[0])
    names = [s for s in states]
    # data: mean over replications, one column per state (time first), as system dynamics gives it
    cols = [("time", NUMBER)] + [(s, NUMBER) for s in names] + ([("similarity", NUMBER)] if has_sim else [])
    data_rows = [[t, *H[:, t, :].mean(axis=0).tolist(), *([float(np.mean([s[t] for s in sims]))] if has_sim else [])] for t in range(steps)]
    per = [[r + 1, t, *H[r, t, :].tolist()] for r in range(reps) for t in range(steps)]
    summ = []
    for j, s in enumerate(names):
        x = H[:, :, j]
        peak_t = x.mean(axis=0).argmax()
        summ.append([s, float(x[:, 0].mean()), float(x[:, -1].mean()), float(x[:, -1].min()), float(x[:, -1].max()), float(x.mean(axis=0).max()), int(peak_t)])
    final, w, nbr = first
    if w:
        fin = result([("x", NUMBER), ("y", NUMBER), ("state", STRING)], [[i % w, i // w, names[final[i]]] for i in range(len(final))])
    elif nbr is not None:
        fin = result([("agent", NUMBER), ("state", STRING), ("degree", NUMBER)], [[i + 1, names[final[i]], len(nbr[i])] for i in range(len(final))])
    else:
        fin = result([("agent", NUMBER), ("state", STRING)], [[i + 1, names[final[i]]] for i in range(len(final))])
    if hasattr(ctx, "note"):
        ctx.note(agents=int(sum(counts)), steps=steps - 1, replications=reps, space=params.get("space", "well_mixed"))
    return {"data": result(cols, data_rows),
            "runs": result([("replication", NUMBER), ("time", NUMBER)] + [(s, NUMBER) for s in names], per),
            "summary": result([("state", STRING), ("start", NUMBER), ("end_mean", NUMBER), ("end_min", NUMBER), ("end_max", NUMBER), ("peak", NUMBER), ("time_of_peak", NUMBER)], summ),
            "final": fin}
