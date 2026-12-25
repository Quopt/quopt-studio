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
"""net.analyse — centrality, communities, shortest paths and cycles of a
network given as an edge list (from, to, weight).

Kind combine. Built on NumPy alone (networkx would pull in matplotlib):
- degree (in, out and total; strength: the sum of weights);
- betweenness (Brandes 2001; Dijkstra with weights as distances), scaled
  by 1/((n−1)(n−2)) (directed) or 2/((n−1)(n−2)) (undirected), as networkx;
- closeness: (r − 1)/Σd over the r nodes a node reaches, times (r − 1)/(n − 1)
  (Wasserman & Faust), as networkx;
- PageRank (Brin & Page 1998): damping 0.85, power iteration, a node without
  out-links spreads its rank evenly;
- communities: greedy modularity (Clauset, Newman & Moore 2004), and the
  modularity Q of the result;
- shortest paths from a source node; simple cycles of a directed network
  (Johnson 1975), feedback loops in system dynamics terms, up to a length.
A weight can mean a distance (larger = farther) or a strength (larger =
closer, distance 1/weight) for the path-based measures.
"""
import heapq
import math
from collections import defaultdict

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, numbers, result, table

MEASURES = ("degree", "betweenness", "closeness", "pagerank", "communities", "paths", "cycles")


def dijkstra(adj, s, n):
    dist = [math.inf] * n
    sigma = [0.0] * n
    pred = [[] for _ in range(n)]
    dist[s], sigma[s] = 0.0, 1.0
    order, seen = [], [False] * n
    pq = [(0.0, s)]
    while pq:
        d, v = heapq.heappop(pq)
        if seen[v]:
            continue
        seen[v] = True
        order.append(v)
        for w, c in adj[v]:
            nd = d + c
            if nd < dist[w] - 1e-12:
                dist[w], sigma[w], pred[w] = nd, sigma[v], [v]
                heapq.heappush(pq, (nd, w))
            elif abs(nd - dist[w]) <= 1e-12 and not seen[w]:
                sigma[w] += sigma[v]
                pred[w].append(v)
    return dist, sigma, pred, order


def betweenness_closeness(adj, n, directed):
    bc = np.zeros(n)
    clo = np.zeros(n)
    for s in range(n):
        dist, sigma, pred, order = dijkstra(adj, s, n)
        delta = np.zeros(n)
        for w in reversed(order):
            for v in pred[w]:
                delta[v] += sigma[v] / sigma[w] * (1 + delta[w])
            if w != s:
                bc[w] += delta[w]
        reach = [d for d in dist if d < math.inf]
        r, tot = len(reach), sum(reach)
        clo[s] = ((r - 1) / tot) * ((r - 1) / (n - 1)) if tot > 0 and n > 1 else 0.0
    if n > 2:
        bc *= (1.0 if directed else 0.5) * (1 / ((n - 1) * (n - 2))) * (1 if directed else 2)
    return bc, clo


def pagerank(n, edges, directed, alpha=0.85, tol=1e-12):
    out_w = np.zeros(n)
    M = defaultdict(float)
    for a, b, w in edges:
        M[(b, a)] += w
        out_w[a] += w
        if not directed:
            M[(a, b)] += w
            out_w[b] += w
    rows_, cols_, vals = zip(*[(i, j, v) for (i, j), v in M.items()]) if M else ((), (), ())
    rows_, cols_, vals = np.array(rows_, dtype=np.intp), np.array(cols_, dtype=np.intp), np.array(vals, dtype=float)
    pr = np.full(n, 1 / n)
    for _ in range(1000):
        new = np.bincount(rows_, weights=alpha * pr[cols_] * vals / out_w[cols_], minlength=n)
        dangling = pr[out_w == 0].sum()
        new += (alpha * dangling + 1 - alpha) / n
        if np.abs(new - pr).sum() < n * tol:
            pr = new
            break
        pr = new
    return pr / pr.sum()


def modularity(A, comm):
    m2 = A.sum()
    k = A.sum(axis=1)
    Q = 0.0
    for c in set(comm):
        idx = np.flatnonzero(np.array(comm) == c)
        Q += A[np.ix_(idx, idx)].sum() / m2 - (k[idx].sum() / m2) ** 2
    return Q


def greedy_modularity(A):
    """Clauset-Newman-Moore: merge the pair of communities that raises Q most, until none does."""
    n = len(A)
    m2 = A.sum()
    comm = {i: {i} for i in range(n)}
    e = {i: {} for i in range(n)}  # e[i][j]: fraction of edge ends between communities i and j (symmetric)
    for i in range(n):
        for j in np.flatnonzero(A[i]):
            j = int(j)
            if i != j:
                e[i][j] = e[i].get(j, 0.0) + A[i, j] / m2
    a = {i: A[i].sum() / m2 for i in range(n)}
    while True:
        best, pair = 1e-15, None
        for i in e:
            for j, eij in e[i].items():
                if i < j:
                    dq = 2 * (eij - a[i] * a[j])
                    if dq > best:
                        best, pair = dq, (i, j)
        if pair is None:
            break
        i, j = pair
        comm[i] |= comm.pop(j)
        for k, ejk in e.pop(j).items():
            e[k].pop(j, None)
            if k != i:
                e[i][k] = e[i].get(k, 0.0) + ejk
                e[k][i] = e[i][k]
        a[i] += a.pop(j)
    lab = [0] * n
    for c, (_, members) in enumerate(sorted(comm.items(), key=lambda kv: (-len(kv[1]), min(kv[1])))):
        for v in members:
            lab[v] = c + 1
    return lab


def simple_cycles(n, succ, max_len, limit):
    """Every simple cycle once, started at its smallest node: a depth-first
    search over nodes above the start (Johnson 1975 without his blocking
    speed-up), cycles of at most max_len nodes, at most limit of them."""
    out = []
    for s in range(n):
        stack, on_path = [s], {s}
        iters = [iter(sorted(w for w in succ[s] if w >= s))]
        while iters:
            w = next(iters[-1], None)
            if w is None:
                iters.pop()
                on_path.discard(stack.pop())
                continue
            if w == s:
                out.append(list(stack))
                if len(out) >= limit:
                    return out
            elif w not in on_path and len(stack) < max_len:
                stack.append(w)
                on_path.add(w)
                iters.append(iter(sorted(x for x in succ[w] if x >= s)))
    return out


def combine(params, ctx, inputs=None):
    T = table(inputs, "net.analyse", "edges")
    fc = column(T, params.get("from") or "from", "from")
    tc = column(T, params.get("to") or "to", "to")
    wc = params.get("weight")
    directed = bool(params.get("directed", False))
    means = params.get("weight_means", "distance")
    measures = list(params.get("measures") or ["degree", "betweenness", "pagerank", "communities"])
    for m in measures:
        if m not in MEASURES:
            raise ValueError(f"measures: '{m}' is not one of {', '.join(MEASURES)}")
    frm, to = T[fc].tolist(), T[tc].tolist()
    w = numbers(T, column(T, wc, "weight", numeric=True)) if wc else np.ones(T.num_rows)
    names, idx = [], {}
    edges = []
    for a, b, x in zip(frm, to, w):
        if is_missing(a) or is_missing(b) or np.isnan(x):
            continue
        if x <= 0:
            raise ValueError("weight: weights must be above 0")
        for v in (label(a), label(b)):
            if v not in idx:
                idx[v] = len(names)
                names.append(v)
        edges.append((idx[label(a)], idx[label(b)], float(x)))
    n = len(names)
    if n < 2:
        raise ValueError("edges: at least two nodes are needed")
    if n > 5000:
        raise ValueError(f"{n:,} nodes is more than this step handles in the browser (5,000)")
    cost = (lambda x: x) if means == "distance" else (lambda x: 1 / x)
    adj = [[] for _ in range(n)]
    succ = [set() for _ in range(n)]
    A = np.zeros((n, n))
    deg_in, deg_out, strength = np.zeros(n), np.zeros(n), np.zeros(n)
    for a, b, x in edges:
        adj[a].append((b, cost(x)))
        succ[a].add(b)
        deg_out[a] += 1
        deg_in[b] += 1
        strength[a] += x
        A[a, b] += x
        if not directed:
            adj[b].append((a, cost(x)))
            succ[b].add(a)
            strength[b] += x
            A[b, a] += x
    cols = {"node": (STRING, names)}
    if "degree" in measures:
        if directed:
            cols.update({"in_degree": (NUMBER, deg_in), "out_degree": (NUMBER, deg_out)})
        cols["degree"] = (NUMBER, deg_in + deg_out)
        cols["strength"] = (NUMBER, strength)
    if "betweenness" in measures or "closeness" in measures:
        bc, clo = betweenness_closeness(adj, n, directed)
        if "betweenness" in measures:
            cols["betweenness"] = (NUMBER, bc)
        if "closeness" in measures:
            cols["closeness"] = (NUMBER, clo)
    if "pagerank" in measures:
        cols["pagerank"] = (NUMBER, pagerank(n, edges, directed))
    summ = [["nodes", n], ["edges", len(edges)], ["density", len(edges) / (n * (n - 1) / (1 if directed else 2))]]
    # components (weak for directed)
    parent = list(range(n))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for a, b, _ in edges:
        parent[find(a)] = find(b)
    summ.append(["components", len({find(i) for i in range(n)})])
    if "communities" in measures:
        S = A + A.T if directed else A
        comm = greedy_modularity(S)
        cols["community"] = (NUMBER, comm)
        summ += [["communities", len(set(comm))], ["modularity", modularity(S, comm)]]
    nodes_rows = [[cols[k][1][i] if k == "node" else float(cols[k][1][i]) for k in cols] for i in range(n)]
    out = {"nodes": result([(k, t) for k, (t, _) in cols.items()], nodes_rows)}
    paths = []
    if "paths" in measures:
        src = params.get("source")
        if src is None or label(src) not in idx:
            raise ValueError(f"source: name a node to measure paths from (for example {names[0]})")
        s = idx[label(src)]
        dist, _, pred, _ = dijkstra(adj, s, n)
        for v in range(n):
            if v == s or dist[v] == math.inf:
                continue
            p, x = [v], v
            while x != s:
                x = pred[x][0]
                p.append(x)
            paths.append([names[s], names[v], float(dist[v]), len(p) - 1, " → ".join(names[i] for i in reversed(p))])
    out["paths"] = result([("from", STRING), ("to", STRING), ("distance", NUMBER), ("steps", NUMBER), ("path", STRING)], paths)
    cyc = []
    if "cycles" in measures:
        if not directed:
            raise ValueError("cycles: feedback loops need a directed network (set directed)")
        found = simple_cycles(n, succ, int(params.get("max_cycle_length", 8)), 500)
        cyc = [[k + 1, len(c), " → ".join(names[i] for i in c + [c[0]])] for k, c in enumerate(sorted(found, key=lambda c: (len(c), c)))]
        summ.append(["cycles", len(cyc)])
    out["cycles"] = result([("cycle", NUMBER), ("length", NUMBER), ("loop", STRING)], cyc)
    out["summary"] = result([("statistic", STRING), ("value", NUMBER)], summ)
    ctx.note(nodes=n, edges=len(edges), directed=directed)
    return out
