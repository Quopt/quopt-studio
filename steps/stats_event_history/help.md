<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Model event histories

*Module `stats.event_history`. When does it happen: governments falling, laws being adopted.*

## What this step does

It models how long it takes until an event, measured in periods (years, months, cabinet terms): a government falls, a state adopts a policy, a country joins a treaty. Give one row per unit with the period of the event (or the last period it was seen), whether the event happened or which kind of event, and predictors. The step builds person-period data and fits a logit for the event in each period, or a multinomial logit when there are several kinds of event (competing risks). It builds on *Model survival times*, for data measured in whole periods.

## The theory

### Event history analysis in political science

Many political questions are about timing: which cabinets last longer, which states adopt a policy sooner (Berry & Berry 1990), when wars end. Units are followed until the event or the end of observation; those still without the event at the end are censored (see *Model survival times*).

### Person-period data

Each unit gets one row for every period it was at risk: a government lasting four years gives four rows, with the event 0 in the first three and 1 in the last (or 0 in all if it was still in office at the end). The hazard, the chance of the event in a period given it has not happened yet, is then modelled with an ordinary logit on these rows (Allison 1982). Predictors may change from period to period.

### Hazard and baseline

The baseline says how the hazard changes over time when the predictors are zero: one dummy per period (no assumption), or a linear or quadratic trend in time (fewer parameters, smoother). A falling baseline means the risk is highest early, as for new governments.

### Competing risks

A government can end by resignation, a lost confidence vote or an election. These are competing risks: one ending rules out the others. The step fits a multinomial logit with "no event" as the reference, giving each kind of event its own coefficients (Box-Steffensmeier & Jones 2004).

### Censoring

Units with the event leave the risk set after it; censored units after their last period. Censoring must be unrelated to the risk of the event.

## Worked example

600 units with a constant hazard of logit −2 + 0.7x per period, followed for at most 8 periods. With a linear baseline, the coefficient of x equals statsmodels' Logit on the written-out person-period data (tested), lies near 0.7, and the time trend is near 0, as it should be for a constant hazard. With two kinds of ending that depend on x in opposite directions, the multinomial logit finds a positive effect for one and a negative effect for the other.

## How to read the output

- **coefficients**: per event type and term B with standard error, z, p, interval and odds ratio. An odds ratio of 1.5 means 50 % higher odds of the event in a period.
- **life_table**: per period at risk, events and the observed hazard; chart the hazard against the period.
- **summary**: units, person-periods, events and event types.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The best fit is found in rounds: every round reads the rows again and improves the coefficients, usually 5 to 15 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Time must be whole periods from 1; convert dates first.
- Period dummies need events in every period; with sparse events use a linear or quadratic baseline.
- Predictors here are fixed per unit; for changing predictors, build the person-period data yourself and use *Run logistic regression*.
- Competing risks assume the kinds of event are distinct and recorded correctly.

## References

- Allison, P. D. (1982). Discrete-time methods for the analysis of event histories. *Sociological Methodology*, 13, 61–98.
- Box-Steffensmeier, J. M., & Jones, B. S. (2004). *Event history modeling: A guide for social scientists*. Cambridge University Press.
- Berry, F. S., & Berry, W. D. (1990). State lottery adoptions as policy innovations: An event history analysis. *American Political Science Review*, 84(2), 395–415.
- Singer, J. D., & Willett, J. B. (2003). *Applied longitudinal data analysis*. Oxford University Press.
