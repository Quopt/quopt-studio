<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Simulate agents

*Module `sim.agent_based`. Many individuals with simple rules, and what emerges.*

## What this step does

It simulates a population of agents. Each agent is in a state (healthy, infected, recovered; red, blue; buyer, non-buyer) and changes state by simple rules, possibly depending on its neighbours. Agents live on a grid, in a network, or in a well-mixed population. The step counts the agents in each state over time. Give it two small tables: **agents** (state, count) and **rules** (from, to, probability, and optionally contact).

## The theory

### Agent-based modelling

An agent-based model describes individuals and their local rules, not the totals. The totals emerge from many interactions, sometimes in ways no single rule suggests. It fits questions where individuals differ, where who meets whom matters (neighbourhoods, networks), or where small local choices may add up to large patterns.

### Rules in this step

Every step, each agent in state *from* changes to *to* with the rule's probability. With a *contact* state the probability applies per neighbour in that state: an agent with k such neighbours changes with probability 1 − (1 − p)^k, as an infection does. Several rules from one state compete. All agents update at the same time.

### Space

- **grid**: every cell holds an agent or is empty (state *empty*); neighbours are the eight surrounding cells; the edges wrap round.
- **network**: a small world (Watts & Strogatz 1998): a ring where each agent knows its nearest *neighbours*, with a share *rewire* of the links moved to random agents. A few long links make the world small.
- **well_mixed**: each step every agent meets *contacts* random others.

### Emergence: Schelling's segregation model

Schelling (1971) put two groups on a grid with some empty cells. An agent moves to a random empty cell when fewer than a threshold share of its neighbours are like it. Even with a mild preference (threshold 0.5: content as a minority of one half) the grid separates into large one-colour areas, with neighbours over 70 % alike. Nobody wants segregation; it emerges. Set *move_threshold* and add *empty* cells to run it; the step reports the mean similarity of neighbours over time.

### ABM, SD or DES?

System dynamics (stocks and flows) models totals and feedback, and is fast; it suits policy over years. Discrete events model entities queuing for resources; they suit processes and capacity. Agent-based models suit heterogeneity and local interaction. An epidemic can be modelled with all three; the network version shows what the others average away: who is connected to whom.

## Worked example

On a ring of 101 agents, each with one neighbour on each side, one infected agent and the rule S → I with probability 1 per infected neighbour: after t steps exactly 1 + 2t are infected, spreading one agent per side per step. On a 21 × 21 grid the infected form a square of (2t + 1)² cells. With probability 0.05 per contact, 8 contacts a step and recovery 0.1 in a well-mixed population of 1,000, the outbreak rises above 100 infected and then dies out, with most agents recovered.

## How to read the output

- **data**: per time the number of agents in each state (the mean over replications), and the similarity of neighbours when agents move. Chart it like system dynamics.
- **runs**: every replication separately, to see the spread.
- **summary**: per state the start, the end (mean, lowest and highest over replications), the peak and when it came.
- **final**: the agents at the end of the first replication, grid cells with x and y for a map-like plot.

## Pitfalls

- One run is one possible history: use replications, or the *Summarise replications* and *Run Monte Carlo* steps.
- Probabilities are per time step: halving the step length means changing them.
- Small populations die out by chance: an outbreak that fails in one run may take off in another.
- The rules are simple by design; a model's results are only as good as its rules and its network.

## References

- Schelling, T. C. (1971). Dynamic models of segregation. *Journal of Mathematical Sociology*, 1(2), 143–186.
- Watts, D. J., & Strogatz, S. H. (1998). Collective dynamics of 'small-world' networks. *Nature*, 393, 440–442.
- Wilensky, U., & Rand, W. (2015). *An introduction to agent-based modeling*. MIT Press.
- Railsback, S. F., & Grimm, V. (2019). *Agent-based and individual-based modeling* (2nd ed.). Princeton University Press.
