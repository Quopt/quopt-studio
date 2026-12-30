<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Explain why a variable changes (system dynamics)

*Module `sim.sd_explain`. Finds where a variable of a System dynamics model peaks or bottoms out and traces back which flows and inputs made it turn, and which feedback loops drive it. The same why-analysis as `sim.world3_explain`, for every model of the System dynamics step.*

## What this step does

It runs the model's equations again and, for the variable you name (the first stock by default), finds the turning point nearest to the time you ask, or the first turn. It compares the moment of the turn with a little later (*window*, by default a twentieth of the run) and walks back through the equations, up to *depth* levels, to find which inputs changed most. It returns the chain of causes, the feedback loops it met and, with *loop_dominance*, which loops drive the variable in which period. The assistant uses it to answer "why" questions with numbers from the model instead of guesses; from size M the language model also asks its tools itself: `causes`, `loops`, `loop_score`, `compare` and `dominance`.

## The theory

A stock rises while its inflows exceed its outflows, so a turn is where they cross. For each link "A affects B" the step evaluates B's equation again with A set back to its earlier value: the difference is the part of B's change that comes from A (the link score of Loops That Matter). Following the largest parts back gives a chain of causes with a share per step. A chain that comes back to where it started is a feedback loop: reinforcing loops drive growth, balancing loops pull back towards a goal, and a balancing loop through two stocks makes an oscillation.

## Worked example

The pendulum (models/physics/pendulum.qs). Asked why the angle swings, the step finds the first low point of the angle at 1.08 s (−1.05 rad) and compares it with 1.68 s. The angle changes by the angular velocity, which changes by the restoring force *g/L · sin θ* (it explains 100% of the change). The chain closes into one **balancing** loop, angle → angular acceleration → angular velocity → swing → angle, which carries 100% of the loop strength over the whole run: gravity always pulls the pendulum back to the middle, and the velocity it has built up carries it past the middle. That is why it swings.

## How to read the result

- `text`: the explanation as short lines, for the assistant and the notebook.
- `chain`: one row per variable on the path, with its value at the turn and later, the change and its share of the effect's change.
- `loops`: the loops met, reinforcing or balancing.
- `dominance`, `dominance_periods`: which loop dominates when.

## Pitfalls

- Shares explain the model, not the world.
- The answer depends on the window: a short window explains the turn, a long one the trend.

## References

- Schoenberg, W., Eberlein, R. and Hayward, J. (2020). Loops That Matter. *System Dynamics Review* 36(3).
- Sterman, J. D. (2000). *Business Dynamics*, chapters 4 and 5.
