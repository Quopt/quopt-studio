<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Solve World3

*Module `sim.world3_solve`. Integrates the five World3 sectors together, from 1900 to 2100, and returns one table per sector and one with all 147 variables.*

## What this step does

It takes the parts the five sector steps pass on and runs the model with time step *dt* (half a year by default). *pyear* is the policy year from which the `…2` constants apply; *iphst* the year health services start to act. Results per sector and in one table (`all`).

## The theory

### What World3 is

World3 is a system dynamics model of the world as a whole, built at MIT for the Club of Rome and published in 1972 as *The Limits to Growth*. It asks one question: what happens when population and industry grow exponentially on a planet with finite resources and a finite capacity to absorb pollution? It does not forecast; it explores which **behaviour modes** are possible: continued growth, overshoot and collapse, or a sustainable equilibrium.

### Exponential growth meets limits

Population and capital each grow through a reinforcing loop: more people, more births; more capital, more output, more investment. Growth of a few percent per year doubles every few decades (doubling time ≈ 70 / growth rate in percent). The limits respond with **delays**: resources get expensive gradually, pollution reaches people decades after it is emitted. When a growing system meets a limit late, it overshoots: it goes past what can be sustained before the brakes act, and then falls back.

### The standard run

With the original parameters, population grows until the 2020s (in this rebuild the peak is in 2027), while industrial output per person peaks earlier. Falling resources take more and more capital to extract, investment cannot keep up, output declines and with it food and health services; death rates rise. Scenarios in the book double resources, add technology or stabilise population and capital; only the combination of limits on growth and better technology avoids collapse in the model.

### Why the sectors are solved together

Every sector reads others in the same time step: births read food (agriculture), food reads capital and pollution, capital reads resources. They form one coupled system of about 30 stocks, so they must move forward in time together. Splitting them over the sector steps is a way to *show and edit* them, not to compute them separately.

### Checkpoints

A run with the same past up to some year gives the same state in that year. The solver stores the state at checkpoints, so a scenario that only changes things after 2000 starts from the stored 2000 state.

### Validation

This rebuild was written from the published equations, not from other code. It is checked against PyWorld3, an independent implementation: all 147 variables agree within 10⁻¹², and the population peak year and size are in the regression tests.

## How to read the result

Chart population, industrial output per person, food per person, pollution and remaining resources together, on the same time axis. Ask which peaks first and why; *Explain why a variable turns* answers exactly that.

## Pitfalls

- World3 is about the world as a whole: it says nothing about one country.
- The years are not predictions; the shape of the behaviour is the message.
- A smaller *dt* barely changes the result; a larger one can.

## References

- Meadows, D. H. et al. (1972). *The Limits to Growth*. Universe Books.
- Meadows, D. H., Randers, J. and Meadows, D. L. (2004). *Limits to Growth: The 30-Year Update*. Chelsea Green.
- Herrington, G. (2021). Update to limits to growth: comparing the World3 model with empirical data. *Journal of Industrial Ecology* 25(3).
- Vanwynsberghe, C. (2021). PyWorld3 (the reference implementation used in the tests).
