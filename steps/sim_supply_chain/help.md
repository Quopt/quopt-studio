<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Simulate supply chain

*Module `sim.supply_chain`. Stocks, orders and delays in a chain of suppliers and shops.*

## What this step does

It simulates a supply chain: suppliers, factories, warehouses and shops, linked by lead times. Every node holds stock, ships what its customers order, and orders from its own supplier by a policy. The step gives stock, backlog and orders per node and period, the service level of each node, and how much order swings grow from the shops upstream: the bullwhip effect. Give it a table of **nodes**, a table of **links** (supplier, customer, lead time) and optionally the shops' **demand**.

## The theory

### Stocks and delays

A supply chain is a network of stocks connected by delays. Each period a node receives what was shipped to it a lead time ago, ships what it can of its customers' orders and earlier backlog, and orders from its supplier. The supplier sees the order the next period, so a node waits lead time + 1 periods for it. What is ordered but not yet received is the pipeline stock (on order). The inventory position, stock − backlog + on order, is what a node has to work with.

### Ordering policies

- **Base stock**: order up to a fixed target every period. The order equals the demand just seen, so swings are passed on, not amplified.
- **(s, S)**: when the position falls to the reorder point s or below, order up to S. Few, large orders: cheaper when each order has a fixed cost, but lumpy for the supplier. Its relative, the economic order quantity (EOQ, √(2 × demand × order cost / holding cost)), sets the batch size.
- **Order up to with forecasting**: the target moves with the forecast: (L + 1) × the moving average of the last *window* periods' demand, plus safety stock.

### Safety stock and service level

Safety stock covers uncertainty in demand over the lead time: z × σ × √(L + 1), where z = 1.65 aims at about 95 % of periods without shortage. The step reports the **fill rate**: the share of demand shipped in the period it was asked for. Backlog counts as missed, also when it is shipped later. The oldest orders are shipped first.

### The bullwhip effect

When each node orders from a forecast that moves with the orders it sees, its orders swing more than its demand, and the next node upstream forecasts from those swings. Variations grow upstream: Forrester (1961) found it in industrial dynamics, and the beer distribution game shows it in a classroom (Sterman 1989). Lee, Padmanabhan & Whang (1997) name four causes: forecasting from orders, order batching, price swings and rationing. For one node with order-up-to, a moving average over p periods, iid demand and lead time L, Chen et al. (2000) show Var(orders) / Var(demand) = 1 + 2a + 2a² with a = (L + 1)/p in this step's timing. Sharing the shops' demand with every node (*share_demand*) removes the amplification from forecasting on orders.

## Worked example

One shop producing with lead time 2 (so L + 1 = 3) and a five-period moving average: a = 3/5 and the ratio is 1 + 1.2 + 0.72 = 2.92. Over 6,000 periods with demand N(100, 10) the step finds the same within 6 %. In a four-level beer game chain (retailer, wholesaler, distributor, factory, lead time 2 each) the bullwhip grows at every level; with shared demand the factory's bullwhip falls by more than half. With base stock at every node, orders equal demand: no bullwhip.

## How to read the output

- **data**: per period and node the demand (orders coming in), the order placed, received, shipped, stock, backlog and on order. Chart orders per node to see the bullwhip.
- **summary**: per node the mean demand and order, the order sd, fill rate, mean stock and backlog, the order variance ratio (own orders against own demand), the bullwhip (own orders against the shops' demand) and the cost (holding cost × stock + backlog cost × backlog).
- The first *warm_up* periods are left out of the summary.

## Pitfalls

- Starting stock matters: a chain that starts empty spends its first periods in backlog. Use a warm-up.
- Orders cannot be negative unless you allow it; clipping changes the theoretical ratios.
- The step uses one supplier per node and no capacity limits.
- The bullwhip ratio is noisy over a short run: simulate many periods, or use replications.

## References

- Forrester, J. W. (1961). *Industrial dynamics*. MIT Press.
- Lee, H. L., Padmanabhan, V., & Whang, S. (1997). Information distortion in a supply chain: The bullwhip effect. *Management Science*, 43(4), 546–558.
- Chen, F., Drezner, Z., Ryan, J. K., & Simchi-Levi, D. (2000). Quantifying the bullwhip effect in a simple supply chain. *Management Science*, 46(3), 436–443.
- Sterman, J. D. (1989). Modeling managerial behavior: Misperceptions of feedback in a dynamic decision making experiment. *Management Science*, 35(3), 321–339.
- Silver, E. A., Pyke, D. F., & Thomas, D. J. (2017). *Inventory and production management in supply chains* (4th ed.). CRC Press.
