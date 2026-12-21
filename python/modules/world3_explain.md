<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Explain why a variable turns

*Module `sim.world3_explain`. Finds where a World3 variable peaks or bottoms out and traces back which flows and which inputs made it turn, and which feedback loops dominate.*

## What this step does

For the variable you name (population by default) it finds the turning point nearest to the year you ask. It compares the situation at the turn with a few years later (*window*), and walks back through the model, up to *depth* levels, to find which inputs changed most. It returns the chain of causes, the feedback loops it met and, with *dominance*, which loops drive the variable in which period. The assistant uses it to answer "why" questions with numbers instead of guesses.

## The theory

### A turning point is where two flows cross

A stock rises while its inflow is larger than its outflow and falls when it is smaller. So a peak is the moment the two **cross**: population peaks when deaths overtake births. To explain the peak you ask two questions: what happened to births, and what happened to deaths? Each of those flows depends on other variables, and so on back.

### Following the change backwards

For each link "A affects B" the step asks: how much of the change in B over the window comes from the change in A? That share is the **link score** idea of Loops That Matter: the effect of the cause on the change of the effect, holding the other inputs fixed. Following the largest shares back gives a **chain of causes**: population turns because deaths rise, because life expectancy falls, because food per person falls, because land yield falls as pollution damages land fertility. Every step in the chain carries a number.

### Feedback loops and dominance

The chain usually comes back to where it started: more industrial output gives more pollution, which lowers yields, which takes capital into agriculture, which lowers industrial output. Such a closed chain is a **feedback loop**. Reinforcing loops (an even number of negative links) drive growth; balancing loops (an odd number) stop it. The **loop score** multiplies the link scores around a loop; the loop with the largest score **dominates** at that time. A turning point is typically where dominance shifts from a reinforcing to a balancing loop.

The loops are found as the strongest paths through the model's links per time step (ADR-0033), which finds the loops that matter without listing all of World3's many thousands of loops.

### Why this is better than guessing

In a model with 147 variables, intuition picks one cause and stops. Computing the shares shows which causes are large and which are small, and shows when a cause that was small becomes large.

## Worked example

Standard run, population (run in this app, 2026-12-18). The step finds the peak in 2027 at 7.06 billion and compares 2027 with 2037:

- Deaths rise from 110 to 152 million a year (+27 %), births only from 110 to 117 million (+6 %). The turn is a deaths story.
- Deaths rise mostly among the oldest group (it explains 35 % of the rise), because their mortality rises, because **life expectancy** falls from 56 to 47 years.
- Life expectancy falls for two reasons of about equal weight. **Food per person** falls by a quarter (land yield drops as land fertility is damaged by pollution), and the **crowding multiplier** falls as industrial output per person drops by a third, which traces back to **non-renewable resources** running down: from 300 to 240 billion units, so more capital goes into getting them out.
- Around the peak (2024–2027) a balancing loop through births dominates: population lowers industrial output per person, which changes desired family size and fertility.

So the chain runs from resources and pollution, through food and industry, to life expectancy and deaths. Every step carries its share.

## How to read the result

- `chain`: one row per variable on the path, with its value at the turn and later, the change, and its share of the effect's change. Large shares matter; small ones are context.
- `loops`: the loops met, marked reinforcing or balancing.
- `dominance_periods`: which loop dominates from when to when.

## Pitfalls

- Shares explain the model, not the world.
- The answer depends on the window: a 10-year window explains the turn; a 50-year window explains the decline.

## References

- Schoenberg, W., Eberlein, R. and Hayward, J. (2020). Loops That Matter. *System Dynamics Review* 36(3).
- Ford, D. N. (1999). A behavioral approach to feedback loop dominance analysis. *System Dynamics Review* 15(1).
- Sterman, J. D. (2000). *Business Dynamics*, chapter 5 (causal loop diagrams).
