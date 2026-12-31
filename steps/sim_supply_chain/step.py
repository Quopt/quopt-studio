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
"""sim.supply_chain — a network of suppliers, factories, warehouses and shops
with lead times; every node holds stock and follows an ordering policy.

Kind simulation, with input tables:
- nodes: node, and optionally initial_stock, policy, target (base stock or
  S), reorder_point (s), production_time (for a node without supplier),
  holding_cost, backlog_cost;
- links: from (supplier), to (customer), lead_time (periods); each node has
  at most one supplier; a node without one produces with its production_time;
- demand (optional): node, period, demand. Without it, every node without
  customers sees random demand: normal with demand_mean and demand_sd,
  rounded, never below zero.
Each period, in this order: shipments arrive; each node ships what it can of
its customers' orders plus their backlog (shared in proportion when short);
then it orders from its supplier, which sees the order the next period (so a
linked node waits lead_time + 1 periods; L below is that wait). Inventory position = stock − backlog +
on order. Fill rate: the share of what is asked in a period that is shipped in
that same period, where the oldest orders go first. Policies:
- base_stock: order up to the target: order = target − position;
- s_S: when the position is at or below the reorder point s, order up to S;
- order_up_to: target = (lead time + 1) × forecast + safety_factor × sd ×
  √(lead time + 1), forecast the moving average of the last `window`
  periods' demand (the node's incoming orders, or the shops' demand with
  share_demand). Changing targets amplify order swings upstream: the
  bullwhip effect (Forrester 1961; Lee, Padmanabhan & Whang 1997). For one
  node with this policy, iid demand and no safety stock,
  Var(orders) / Var(demand) = 1 + 2a + 2a², a = (L + 1)/window (Chen et al. 2000).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import result

POLICIES = ("base_stock", "s_S", "order_up_to")


def _col(T, name, i, default):
    if T is None or name not in T.schema.names:
        return default
    v = T[name].tolist()[i]
    if v is None or (isinstance(v, float) and math.isnan(v)) or (isinstance(v, str) and not v.strip()):
        return default
    return v


def read(inputs, params):
    N = (inputs or {}).get("nodes")
    if N is None or "node" not in N.schema.names:
        raise ValueError("connect a table 'nodes' with at least the column node")
    names = [str(x).strip() for x in N["node"].tolist()]
    if len(set(names)) < len(names) or "" in names:
        raise ValueError("nodes: each node once, with a name")
    pol0 = params.get("policy", "order_up_to")
    nodes = []
    for i, n in enumerate(names):
        pol = str(_col(N, "policy", i, pol0))
        if pol not in POLICIES:
            raise ValueError(f"nodes, {n}: policy must be one of {', '.join(POLICIES)}")
        nodes.append({"name": n, "stock0": float(_col(N, "initial_stock", i, params.get("initial_stock", 0))), "policy": pol,
                      "target": _col(N, "target", i, None), "s": _col(N, "reorder_point", i, None),
                      "prod": int(_col(N, "production_time", i, 1)), "h": float(_col(N, "holding_cost", i, 1.0)), "b": float(_col(N, "backlog_cost", i, 2.0))})
    L = (inputs or {}).get("links")
    sup, lead, customers = {}, {}, {n: [] for n in names}
    if L is not None and L.num_rows:
        if not {"from", "to"} <= set(L.schema.names):
            raise ValueError("links: the columns from, to and lead_time are needed")
        for k in range(L.num_rows):
            a, b = str(L["from"].tolist()[k]).strip(), str(L["to"].tolist()[k]).strip()
            for x in (a, b):
                if x not in names:
                    raise ValueError(f"links, row {k + 1}: node '{x}' is not in the nodes table")
            if b in sup:
                raise ValueError(f"links: {b} has two suppliers; each node orders from one")
            lt = int(_col(L, "lead_time", k, 1))
            if lt < 0:
                raise ValueError(f"links, row {k + 1}: lead_time is 0 or more periods")
            sup[b], lead[b] = a, lt
            customers[a].append(b)
    for n in names:  # no cycles
        seen, x = set(), n
        while x in sup:
            if x in seen:
                raise ValueError(f"links: {n} is in a cycle of suppliers")
            seen.add(x)
            x = sup[x]
    return names, nodes, sup, lead, customers


def simulate(params, ctx, inputs=None):
    names, nodes, sup, lead, customers = read(inputs, params)
    idx = {n: i for i, n in enumerate(names)}
    T = int(params.get("periods", 52))
    if not 2 <= T <= 20000:
        raise ValueError("periods must be between 2 and 20,000")
    rng = np.random.default_rng(int(params.get("seed", 1)))
    shops = [n for n in names if not customers[n]]
    D = {n: np.zeros(T) for n in shops}
    Dt = (inputs or {}).get("demand")
    if Dt is not None and Dt.num_rows:
        if not {"node", "period", "demand"} <= set(Dt.schema.names):
            raise ValueError("demand: the columns node, period and demand are needed")
        for n, p, d in zip(Dt["node"].tolist(), Dt["period"].tolist(), Dt["demand"].tolist()):
            n = str(n).strip()
            if n not in D:
                raise ValueError(f"demand: '{n}' is not a node without customers (a shop)")
            if 1 <= int(p) <= T:
                D[n][int(p) - 1] = float(d)
    else:
        mu, sd = float(params.get("demand_mean", 100)), float(params.get("demand_sd", 10))
        for n in shops:
            D[n] = np.maximum(0, np.round(rng.normal(mu, sd, T)))
    window = int(params.get("window", 5))
    if not 1 <= window <= 200:
        raise ValueError("window must be between 1 and 200 periods")
    z = float(params.get("safety_factor", 0))
    share = bool(params.get("share_demand", False))
    allow_neg = bool(params.get("allow_negative_orders", False))
    K = len(names)
    # Replenishment time: an order reaches the supplier the next period, so a linked node waits
    # lead_time + 1 periods; a node that produces itself waits its production_time.
    LT = [lead[n] + 1 if n in lead else nodes[i]["prod"] for i, n in enumerate(names)]
    stock = np.array([nd["stock0"] for nd in nodes])
    backlog = {n: {c: 0.0 for c in customers[n]} | ({"__customer": 0.0} if n in D else {}) for n in names}
    arrivals = np.zeros((K, T + max(LT + [0]) + 2))
    on_order = np.zeros(K)
    hist_in = [[] for _ in range(K)]  # demand each node saw (orders in), for forecasts
    end_hist = []
    orders_prev = {n: 0.0 for n in names}
    rec = []
    out = {k: np.zeros((K, T)) for k in ("demand", "order", "stock", "backlog", "shipped", "on_order", "received", "asked", "on_time")}
    for t in range(T):
        # 1. shipments arrive
        got = arrivals[:, t].copy()
        stock += got
        on_order -= got
        out["received"][:, t] = got
        end_now = sum(D[n][t] for n in shops)
        end_hist.append(end_now)
        # 2. ship to customers: this period's orders (shops: their demand) plus backlog
        req_all = {}
        for i, n in enumerate(names):
            req = {c: orders_prev[c] + backlog[n][c] for c in customers[n]}
            if n in D:
                req["__customer"] = D[n][t] + backlog[n]["__customer"]
            need = sum(req.values())
            new_dem = (D[n][t] if n in D else 0.0) + sum(orders_prev[c] for c in customers[n])
            hist_in[i].append(new_dem)
            ship_total = min(stock[i], need)
            frac = ship_total / need if need > 0 else 0.0
            for c, q in req.items():
                s = q * frac
                new = max(0.0, q - backlog[n][c])  # asked this period; the rest of q was late already
                backlog[n][c] = q - s
                out["asked"][i, t] += new
                out["on_time"][i, t] += max(0.0, new - backlog[n][c])  # the oldest orders go first
                if c != "__customer":
                    arrivals[idx[c], t + lead[c]] += s
            stock[i] -= ship_total
            out["demand"][i, t] = new_dem
            out["shipped"][i, t] = ship_total
            req_all[n] = need
        # lead time 0: deliveries shipped this period land now
        for i in range(K):
            if arrivals[i, t] > got[i]:
                extra = arrivals[i, t] - got[i]
                stock[i] += extra
                on_order[i] -= extra
                out["received"][i, t] += extra
                arrivals[i, t] = got[i]
        # 3. order
        new_orders = {}
        for i, n in enumerate(names):
            nd = nodes[i]
            bl = sum(backlog[n].values())
            pos = stock[i] - bl + on_order[i]
            Lp1 = LT[i] + 1
            if nd["policy"] == "base_stock":
                if nd["target"] is None:
                    raise ValueError(f"nodes, {n}: base_stock needs a target")
                q = float(nd["target"]) - pos
            elif nd["policy"] == "s_S":
                if nd["target"] is None or nd["s"] is None:
                    raise ValueError(f"nodes, {n}: s_S needs a reorder_point (s) and a target (S)")
                q = float(nd["target"]) - pos if pos <= float(nd["s"]) else 0.0
            else:
                h = end_hist if share else hist_in[i]
                recent = np.array(h[-window:])
                f = float(recent.mean())
                sd = float(recent.std(ddof=1)) if len(recent) > 1 else 0.0
                target = Lp1 * f + z * sd * math.sqrt(Lp1)
                q = target - pos
            if not allow_neg:
                q = max(0.0, q)
            new_orders[n] = q
            out["order"][i, t] = q
            if n not in sup:  # produces itself: the order arrives after its production time
                arrivals[i, t + LT[i]] += q
                if LT[i] == 0:
                    stock[i] += q
                    arrivals[i, t] -= q
                else:
                    on_order[i] += q
            else:
                on_order[i] += q
            out["stock"][i, t] = stock[i]
            out["backlog"][i, t] = bl
            out["on_order"][i, t] = on_order[i]
        orders_prev = new_orders
    end = np.array(end_hist)
    burn = min(int(params.get("warm_up", 10)), T // 2)
    data = [[t + 1, n, *(float(out[k][i, t]) for k in ("demand", "order", "received", "shipped", "stock", "backlog", "on_order"))] for t in range(T) for i, n in enumerate(names)]
    summ = []
    ve = float(np.var(end[burn:], ddof=1)) if T - burn > 1 else math.nan
    for i, n in enumerate(names):
        d, o = out["demand"][i, burn:], out["order"][i, burn:]
        asked = out["asked"][i, burn:].sum()
        filled = float(out["on_time"][i, burn:].sum() / asked) if asked > 0 else None  # what is shipped later is not on time
        st, bl = out["stock"][i, burn:], out["backlog"][i, burn:]
        vd = float(np.var(d, ddof=1)) if len(d) > 1 else math.nan
        vo = float(np.var(o, ddof=1)) if len(o) > 1 else math.nan
        cost = float((nodes[i]["h"] * st + nodes[i]["b"] * bl).sum())
        summ.append([n, sup.get(n, ""), lead.get(n, nodes[i]["prod"]), float(d.mean()), float(o.mean()), float(np.sqrt(vo)), filled, float(st.mean()), float(bl.mean()),
                     vo / vd if vd > 0 else None, vo / ve if ve > 0 else None, cost])
    if hasattr(ctx, "note"):
        ctx.note(nodes=K, periods=T, shops=len(shops))
    return {"data": result([("time", NUMBER), ("node", STRING), ("demand", NUMBER), ("order", NUMBER), ("received", NUMBER), ("shipped", NUMBER), ("stock", NUMBER), ("backlog", NUMBER), ("on_order", NUMBER)], data),
            "summary": result([("node", STRING), ("supplier", STRING), ("lead_time", NUMBER), ("mean_demand", NUMBER), ("mean_order", NUMBER), ("order_sd", NUMBER), ("fill_rate", NUMBER),
                               ("mean_stock", NUMBER), ("mean_backlog", NUMBER), ("order_variance_ratio", NUMBER), ("bullwhip", NUMBER), ("cost", NUMBER)], summ)}
