<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Estimate causal effect

*Module `stats.causal_effect`. Did the policy work? Difference-in-differences and matching.*

## What this step does

It estimates the effect of a policy, programme or treatment from data that were not collected in an experiment. Two methods: **difference-in-differences** compares the change in a treated group with the change in others over the same time; **propensity score matching** compares each treated case with an untreated case that looked alike beforehand.

## The theory

### Counterfactuals

The effect of a policy on a municipality is the difference between what happened and what would have happened without it. The second never happens; every method builds a stand-in for it, and its assumptions say when the stand-in is fair.

### Difference-in-differences with a picture

Draw the outcome over time for the treated and the other group. Before the policy the lines may differ in level but should run parallel. After it, the treated line moves away. The effect is (treated after − treated before) − (others after − others before): the change in the treated group beyond the change everyone had. In regression form y = a + b·treated + c·after + δ·treated·after, and δ is the effect. Standard errors are clustered by unit, because years of the same municipality are not independent (Bertrand et al. 2004).

### Parallel trends

The method assumes that without the policy both groups would have changed alike. It cannot be proven, but it can be checked before the policy: the step estimates the difference in slope over time between the groups in the before period. A clear difference (small p) is a warning.

### Propensity score matching

When treatment depends on observed characteristics (older people join a programme more often), compare like with like. A logistic regression gives each case its propensity score: the chance of being treated given its characteristics (Rosenbaum & Rubin 1983). Each treated case is matched to the untreated case with the nearest score, within a caliper of 0.2 standard deviations of the logit score (Austin 2011); controls may be used more than once. The effect on the treated (ATT) is the mean difference over the pairs. Balance is checked with standardised mean differences: below 0.1 after matching is good.

## Worked example

Forty units over six years; the first twenty get a policy from 2021 that raises the outcome by 2.5. The step's δ equals the difference of the four group means by hand, its clustered standard error equals statsmodels' with the same clusters, the estimate is within 0.6 of 2.5, and the pre-period trends do not differ. In a matching example where older and richer people are treated more often, the naive difference is above 3 while the true effect is 2; matching gets within 0.5 of 2 and brings the age imbalance from above 0.3 to below 0.1.

## How to read the output

- **effect**: the estimated effect with standard error, p and 95 % interval (for did also the other terms; for matching also the naive difference, to see how much confounding there was).
- **groups**: for did the mean per group and period (the picture); for matching the balance per covariate before and after.
- **checks**: for did the pre-period trend difference; for matching how many treated cases were matched and how often controls were reused.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Difference-in-differences needs sums only. Matching sorts the rows on their propensity score and walks through that order. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Matching only removes differences in the covariates you give; unobserved differences remain.
- Without overlap (treated cases with no similar control), matching drops cases or matches badly: check the counts.
- Difference-in-differences fails when something else changed for the treated group at the same time.
- With few clusters (fewer than about 20) clustered standard errors are unreliable.

## References

- Angrist, J. D., & Pischke, J.-S. (2009). *Mostly harmless econometrics*. Princeton University Press.
- Bertrand, M., Duflo, E., & Mullainathan, S. (2004). How much should we trust differences-in-differences estimates? *Quarterly Journal of Economics*, 119(1), 249–275.
- Rosenbaum, P. R., & Rubin, D. B. (1983). The central role of the propensity score in observational studies for causal effects. *Biometrika*, 70(1), 41–55.
- Austin, P. C. (2011). Optimal caliper widths for propensity-score matching. *Pharmaceutical Statistics*, 10(2), 150–161.
- Abadie, A., & Imbens, G. W. (2006). Large sample properties of matching estimators for average treatment effects. *Econometrica*, 74(1), 235–267.
