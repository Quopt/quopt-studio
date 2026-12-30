<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Compare scenarios

*Module `stats.scenario_compare`. What-if runs of one model, side by side.*

## What this step does

It runs a model once for the base and once per scenario, and compares chosen indicators: the scenario's value against the base, the difference, the ratio, the difference in percent, the rank among all runs, and the first time the scenario's line crosses the base. A scenario is a set of changes: a constant, a resource's capacity, an arrival rate or a setting such as the stop time. Several rows with the same scenario name make one scenario with several changes. Random models run with the same seeds in every scenario, averaged over *replications*.

## The theory

### Scenarios are not forecasts

A scenario answers "what if": what happens *if* the tap runs faster, *if* there is a fourth doctor. It is a conditional statement about the model, not a prediction of what will happen. Comparing scenarios is honest when the same model, the same period and the same indicators are used for all of them.

### Choosing indicators

Pick a few indicators that matter for the decision (waiting time, cost, population at 2050) and fix them before looking at the results, so you do not pick the one that favours your preferred scenario.

### Presenting differences

Give the absolute difference *and* the ratio: +2 minutes is a lot on a 3-minute wait and little on a 60-minute one. Look at the whole time path, not only the end: a policy may be better early and worse later; *crosses_base_at* shows when that happens.

### Common random numbers

For a random model, chance differs between runs. Running every scenario with the same seeds removes most of that noise from the differences (Law 2015, §11.2). A scenario that changes nothing then differs by exactly 0.

## Worked example

In the bathtub, scenario *more tap* sets the tap to 14 litres a minute: the water at the end is 14/12 of the base. Scenario *fast drain* also doubles the drain rate: it fills faster at first, but its level settles at 140 instead of 240 litres, so its line crosses the base after about 14 minutes.

## How to read the output

*comparison*: one row per scenario, indicator (and row of the model's result): base, value, difference, ratio, difference in %, rank (1 = highest of all runs, base included), *crosses_base_at*, and *runs_lower*: in how many of the replications the scenario was below the base with the same seed. 19 of 20 is a clear difference, 11 of 20 is not. *series*: every indicator per scenario over time, for a chart.

## Pitfalls

- A rank says nothing about whether a difference matters; look at the size.
- With one replication of a random model, differences may still be partly chance; use more replications.
- Changes are matched by name: a constant, then a resource, an arrival process, then a setting.

## References

- Law, A. M. (2015). *Simulation Modeling and Analysis* (5th ed.), §11.2 Common random numbers. McGraw-Hill.
- Sterman, J. D. (2000). *Business Dynamics*, ch. 21 Truth and beauty: validation and model testing. McGraw-Hill.
- Börjeson, L., et al. (2006). Scenario types and techniques: towards a user's guide. *Futures*, 38(7), 723–739.
