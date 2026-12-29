<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Analyse network

*Module `net.analyse`. Who is central, which groups form, and where the loops are.*

## What this step does

It analyses a network given as a list of edges: who works with whom, which municipalities commute to which, which variables of a model affect which. Each row is an edge with a from node, a to node and optionally a weight. The step computes centrality measures per node, finds communities, gives shortest paths from a node, and lists the cycles of a directed network: the feedback loops of a causal diagram.

## The theory

### Graphs

A network (graph) has nodes and edges. Edges can have a direction (from → to: A advises B) or not (A and B work together), and a weight: a distance (larger is farther, such as kilometres) or a strength (larger is closer, such as the number of commuters). For paths the step uses distances; a strength w counts as distance 1/w.

### Degree, betweenness and closeness

- **Degree**: the number of edges of a node (in and out for directed networks); **strength** sums their weights.
- **Betweenness**: the share of shortest paths between other pairs that pass through the node (Freeman 1977), computed with Brandes' algorithm. High betweenness marks brokers and bottlenecks.
- **Closeness**: one over the average distance to the nodes it can reach, scaled by the share it can reach (Wasserman & Faust 1994).

### PageRank

PageRank (Brin & Page 1998) counts a node as important when important nodes point to it: a random walker follows edges, and with chance 0.15 jumps to a random node; PageRank is the share of time it spends at each node.

### Communities

A community is a group of nodes with many edges inside and few to the rest. Modularity Q measures this against what random edges would give; above 0.3 is a clear structure. The step merges groups greedily, each time the pair that raises Q most (Clauset, Newman & Moore 2004).

### Feedback loops as cycles

In a directed network a cycle is a path that returns to its start. In a causal loop diagram or a system dynamics model, every cycle is a feedback loop: reinforcing or balancing depending on the signs along it. The step lists all simple cycles up to a length (and at most 500), shortest first, so you can check which loops the model contains.

## Worked example

On Zachary's karate club (34 members, weights 1 to 4) the step's betweenness, closeness and PageRank equal networkx's for every node (tested), and its communities reach the modularity of networkx's greedy algorithm. In the directed network a → b → c → a, b → a, c → d → e → c, e → f, the shortest path from a to f is a → b → c → d → e → f, and the cycles are a → b → a, a → b → c → a and c → d → e → c, as networkx's simple_cycles finds.

## How to read the output

- **nodes**: per node the chosen measures. Sort by betweenness or PageRank to find the key nodes.
- **paths**: from the source node to every reachable node: distance, number of steps and the path.
- **cycles**: each loop with its length.
- **summary**: nodes, edges, density, components, communities and modularity, cycles.

## Large files

**This step does not support large files in blocks.** A path can run through any connection, so shortest paths, betweenness and communities need the whole network at any moment. There is no fixed limit: the step tries until the memory of the browser is full (4 GB for one Python Worker) and then stops with a message; it never uses part of the network. Memory and time grow with the square of the number of nodes: 5,000 nodes take about 0.2 GB, 20,000 about 3.2 GB. For a larger network, first filter the connections or combine nodes with *Group and aggregate*.

## Pitfalls

- Centrality depends on what an edge means: a weight read as a strength when it is a distance turns the results upside down. Set *weight means*.
- Missing nodes and edges change betweenness a lot; a network built from a survey with low response is incomplete.
- Communities from greedy modularity are one good split, not the only one; small changes can move nodes between groups.
- Large networks (thousands of nodes) take time in the browser: betweenness grows with nodes × edges.

## References

- Brandes, U. (2001). A faster algorithm for betweenness centrality. *Journal of Mathematical Sociology*, 25(2), 163–177.
- Brin, S., & Page, L. (1998). The anatomy of a large-scale hypertextual web search engine. *Computer Networks and ISDN Systems*, 30, 107–117.
- Clauset, A., Newman, M. E. J., & Moore, C. (2004). Finding community structure in very large networks. *Physical Review E*, 70, 066111.
- Wasserman, S., & Faust, K. (1994). *Social network analysis*. Cambridge University Press.
- Johnson, D. B. (1975). Finding all the elementary circuits of a directed graph. *SIAM Journal on Computing*, 4(1), 77–84.
