<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Model survival times

*Module `stats.survival`. Time until an event, when not everyone has had it yet.*

## What this step does

It analyses the time until something happens: a patient dies, an employee leaves, a machine fails, a customer cancels. Each row needs a time and an event column: 1 if the event happened at that time, 0 if the case was still without event when last seen (censored). The step draws Kaplan–Meier survival curves with 95 % intervals, gives the median time, compares groups with the log-rank test, and fits a Cox regression with hazard ratios.

## The theory

### Censoring

Not everyone has the event within the study. Someone still employed at the end of the data is censored: we know they stayed at least that long. Dropping them biases the result (only the leavers remain); treating their time as a leaving time biases it the other way. Survival methods use exactly what is known.

### Survival and hazard

The survival function S(t) is the share still without event at time t. The hazard h(t) is the rate of events among those still at risk at t: the chance per unit of time of the event right now, given it has not happened yet.

### Kaplan–Meier step by step

At every time t_j with events, n_j cases are still at risk and d_j have the event. The chance to get past t_j is 1 − d_j / n_j, and S(t) is the product of these chances up to t. A censored case leaves the risk set without lowering the curve. Greenwood's formula gives the variance; the interval is computed on the log(−log S) scale so it stays between 0 and 1. The median is the first time S(t) falls to 0.5 or below.

### Log-rank test

At each event time the events are shared out over the groups in proportion to the numbers at risk: the expected events. The log-rank test compares observed and expected events per group, summed over time, as a χ² with groups − 1 degrees of freedom (Mantel 1966).

### Cox regression and proportional hazards

Cox regression models h(t | x) = h₀(t) · exp(x'β): every predictor multiplies the hazard by a constant factor, the hazard ratio exp(β), without assuming a shape for h₀(t) (Cox 1972). A hazard ratio of 0.6 means 40 % lower risk at any moment. The assumption that the ratio stays the same over time (proportional hazards) is checked with the scaled Schoenfeld residuals: a correlation with time far from zero (small p) is a warning (Grambsch & Therneau 1994).

## Worked example

Six people with times 1, 2+, 3, 3, 4+, 5 (+ is censored). At time 1, six are at risk and one has the event: S = 5/6. At 2 one is censored: S stays 5/6. At 3, four are at risk and two have the event: S = 5/6 × 2/4 = 5/12. At 4 one is censored; at 5 the last one has the event: S = 0. The median is 3, the first time S is at most one half. The step's results equal statsmodels' SurvfuncRight and survdiff on a simulated data set (tested).

## How to read the output

- **curve**: per group and time the number at risk, events, censored, survival, its standard error and 95 % interval. Plot survival against time as a step line.
- **summary**: per group the rows, events and median with interval (empty when the curve never reaches one half).
- **tests**: the log-rank χ² and p, and observed against expected events per group.
- **cox**: per predictor the coefficient, hazard ratio with 95 % interval and p; then the proportional hazards check per predictor.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It needs the number of events and of rows at risk per moment, not the rows themselves. Cox regression reads the rows about 5 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- The event column must be 1 for the event and 0 for censored, not the other way round.
- Censoring must be unrelated to the risk: people who drop out because they are ill break the method.
- Late in the curve few cases remain at risk: the curve jumps and the interval is wide.
- Crossing curves mean the hazards are not proportional; then a single hazard ratio misleads.

## References

- Kaplan, E. L., & Meier, P. (1958). Nonparametric estimation from incomplete observations. *Journal of the American Statistical Association*, 53(282), 457–481.
- Cox, D. R. (1972). Regression models and life-tables. *Journal of the Royal Statistical Society B*, 34(2), 187–220.
- Mantel, N. (1966). Evaluation of survival data and two new rank order statistics arising in its consideration. *Cancer Chemotherapy Reports*, 50(3), 163–170.
- Grambsch, P. M., & Therneau, T. M. (1994). Proportional hazards tests and diagnostics based on weighted residuals. *Biometrika*, 81(3), 515–526.
- Kleinbaum, D. G., & Klein, M. (2012). *Survival analysis: A self-learning text* (3rd ed.). Springer.
