<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Simulate states over time

*Module `sim.markov`. Markov chains: people moving between states.*

## What this step does

It moves numbers (or shares) of people between states, such as employed, unemployed and inactive, period after period, with fixed probabilities of moving from one state to another. It gives the states per period, the long-run (steady) state, how long people stay in a state, and for states nobody leaves (absorbing, such as death or retirement) how long it takes to get there.

## The theory

### Markov chains

A Markov chain has states and a **transition matrix** P: the chance per period to move from state i (row) to state j (column). The chance only depends on the current state, not on the past (the *Markov property*). If x(t) is the distribution over the states, then x(t + 1) = x(t) P.

### Steady state

A chain in which every state can be reached from every other (regular) settles in a **steady state** π with π = π P, independent of where it starts. It is the left eigenvector of P for eigenvalue 1. For two states with exit chances a (E → U) and b (U → E): π(E) = b / (a + b).

### Time in a state

With a chance p of staying, the number of periods in a state is geometric with mean 1 / (1 − p): a monthly chance of 0.25 to find a job means 4 months of unemployment on average.

### Absorbing chains

A state you never leave is absorbing. With Q the transitions among the other states, the fundamental matrix N = (I − Q)⁻¹ gives the expected number of periods in every state before absorption; its row sums are the expected time until absorption, and N R the chances of ending in each absorbing state (Kemeny & Snell 1960).

### Applications

Labour market flows (statistical offices publish monthly transition rates), health states in medical decisions, customers who churn, credit ratings, school careers.

## Worked example

Employed (E) and unemployed (U), with a 2 % monthly chance of losing a job and 25 % of finding one. From 90 % employed the chain moves to the steady state 0.25 / 0.27 = 92.6 % employed; the gap shrinks by a factor 0.73 every month. People are unemployed 4 months on average.

## How to read the output

*states*: per period and state its value and share. *series*: one column per state, for a chart. *steady_state*: long-run share, chance of staying, mean periods in the state, and whether it is absorbing. *absorption*: expected periods until absorption and where people end. *matrix*: the transition matrix as used.

## Pitfalls

- Probabilities out of a state may add up to less than 1: the rest stays (choose *strict* to forbid that).
- The chances are per period: monthly chances are not yearly chances divided by 12.
- Real chances change with time and with how long someone has been in a state; a simple chain ignores that.

## References

- Kemeny, J. G., & Snell, J. L. (1960). *Finite Markov Chains*. Van Nostrand.
- Grinstead, C. M., & Snell, J. L. (1997). *Introduction to Probability*, ch. 11. AMS (free online).
- Shimer, R. (2012). Reassessing the ins and outs of unemployment. *Review of Economic Dynamics*, 15(2), 127–148.
