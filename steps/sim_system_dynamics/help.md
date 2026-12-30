<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Simulate system dynamics

*Module `sim.system_dynamics`. Simulates a stock-and-flow model over time. The model is data: an equations table, a constants table and lookup tables.*

## What this step does

Every row of the equations table is a variable with a *kind*: `stock`, `flow`, `aux` (a value computed from others), `constant`, `table` (a lookup), `smooth` or `delay`. The step starts at *start*, moves forward in steps of *dt* until *stop*, and writes every variable at every saved step. It also returns the model's structure and, if you ask, which feedback loop dominates when (loop dominance).

## The theory

### Stocks and flows

A **stock** is something that accumulates: water in a bath, people who are ill, money in an account, CO₂ in the air. A **flow** changes a stock: the tap fills the bath, the drain empties it. The stock at any moment is everything that flowed in minus everything that flowed out:

  stock(t) = stock(0) + ∫₀ᵗ (inflow − outflow) dt

This is the bathtub law, and it explains a lot of everyday confusion. A stock keeps rising as long as inflow is larger than outflow, even when the inflow is already falling. Emissions can go down while CO₂ in the air still goes up.

### Feedback

Flows usually depend on stocks. The more rabbits, the more rabbit births: that is a **reinforcing** loop (R), it makes things grow or collapse faster and faster. The fuller the bath, the faster the drain: that is a **balancing** loop (B), it pulls a stock towards a goal. Every behaviour you see in these models comes from loops:

| Behaviour | Typical structure |
|---|---|
| exponential growth | one reinforcing loop |
| smooth approach to a level | one balancing loop |
| S-shaped growth | reinforcing loop, then a balancing loop takes over (limits) |
| overshoot and collapse | growth that erodes its own limit |
| oscillation | a balancing loop with a delay |

### Integration: how the computer moves time forward

The computer cannot add up infinitely small pieces, so it takes steps of size *dt* (Euler's method):

  stock(t + dt) = stock(t) + dt × (inflow(t) − outflow(t))

A smaller *dt* is more accurate and slower. A rule of thumb: *dt* should be at most a quarter of the shortest time constant in the model (the shortest delay or average residence time). Halve *dt* and run again: if the result hardly changes, *dt* is small enough. Euler slowly drifts on closed cycles (such as predator and prey), so cycles grow a little each round unless *dt* is small.

### Delays and smoothing

People do not react to the true number of ill people but to what they *believe* it is, which lags behind. `SMOOTH(x, T)` is a first-order information delay: the belief moves towards the true value by a fraction dt/T each step, so it follows changes with an average lag of T. Delays are the main source of oscillation and overshoot.

### A minus before a power

The step takes a minus directly before a value first and the power after it: `-z ^ 2` is (−z)², so 9 when z is 3. Stella and other XMILE programs read it as −(z²), which is −9. Write the brackets: `(-z) ^ 2` or `-(z ^ 2)`. The step's panel shows a warning at a formula without them; the run goes on. `a - z ^ 2` has one reading and gets no warning. Import and Export SD model write the brackets themselves.

### Lookup tables (graphical functions)

Many relations are not a formula but a shape known from data or judgement: "contacts drop as people believe more are ill". A lookup table gives points (x, y) and the step interpolates linearly between them. Outside the table the end value is kept.

### Loop dominance

At any moment one loop or a few loops "drive" the behaviour. The step measures this with *Loops That Matter* (Schoenberg, Eberlein and Hayward 2020): for every link it computes how much the change in the cause explains the change in the effect (the link score), multiplies the scores around a loop, and reports which loops dominate in which period. Growth phases are dominated by reinforcing loops; turning points are where a balancing loop takes over.

## Worked example: the bathtub

Tap 12 litres per minute; drain 5 % of the water per minute; capacity 150 litres. Inflow minus outflow is 12 − 0.05 × water, so water rises towards 12 / 0.05 = 240 litres and the bath overflows. Solving the equation gives water(t) = 240 (1 − e^(−0.05 t)), full at t = −ln(1 − 150/240) / 0.05 ≈ 19.6 minutes. The simulation with dt = 0.0625 gives 19.59 minutes. With the tap half open the level tends to 120 litres and the bath never fills. Both are in the regression tests.

## How to read the result

- `data`: one row per saved time, a column per variable. Chart the stocks first.
- `structure`: per variable, what it reads; the assistant uses this to explain.
- `dominance` and `dominance_periods`: which loop drives which period.

## Pitfalls

- A *dt* that is too large gives oscillations that are not in the system or negative stocks.
- Units: every flow must be "stock unit per time unit". The units column helps you check.
- A model reproduces history only if its structure is right; fitting constants to data does not prove that.

## References

- Sterman, J. D. (2000). *Business Dynamics: Systems Thinking and Modeling for a Complex World*. McGraw-Hill. Chapters 6–9 and 11.
- Meadows, D. H. (2008). *Thinking in Systems: A Primer*. Chelsea Green. The most readable introduction.
- Schoenberg, W., Eberlein, R. and Hayward, J. (2020). Loops That Matter. *System Dynamics Review* 36(3).
