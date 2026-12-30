<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run multilevel model

*Module `stats.mixed_model`. Regression for nested data: pupils in schools, years in regions.*

## What this step does

It fits a regression for data in groups, where rows in the same group are more alike than rows in different groups: pupils in schools, patients in hospitals, years in municipalities. Each group gets its own intercept (and optionally its own slopes), drawn from a common distribution. The step gives the effects that hold for everyone (fixed effects), how much the groups differ (variance components), the intraclass correlation, and each group's estimated deviation.

## The theory

### Nested data

Pupils in one school share teachers, a neighbourhood and a building. Their scores are not independent. Ordinary regression treats 1,000 pupils in 20 schools as 1,000 independent pieces of information; for anything measured at school level there are only 20. Its standard errors are then too small and its p-values too optimistic.

### Random intercepts and slopes

The model is y_ij = β₀ + β₁x_ij + u_j + e_ij for pupil i in school j, with u_j ~ N(0, σ²_u) the school's deviation and e_ij ~ N(0, σ²_e) the pupil's. A random slope lets the effect of x differ per school as well: β₁ + v_j. The fixed effects are the averages over groups; the variances say how much groups spread around them. The step uses statsmodels' MixedLM, by REML (restricted maximum likelihood, less biased variances) or maximum likelihood (to compare models with a likelihood ratio test).

### Intraclass correlation

ICC = σ²_u / (σ²_u + σ²_e) is the share of the variance that lies between groups, and the correlation between two rows of the same group. An ICC of 0.1 is common for pupils in schools. The design effect 1 + (m̄ − 1)·ICC, with m̄ the average group size, says how much the variance of a mean grows by clustering.

### Group estimates (BLUPs)

Each group's deviation is estimated by shrinking its own mean towards the overall mean: small groups are pulled in more, because their own mean is less reliable. These are the best linear unbiased predictions.

## Worked example

Twenty-five schools with eight pupils each, drawn with σ_u = 2 and σ_e = 3. For a balanced design REML equals the ANOVA estimators: σ²_e = the mean square within schools, σ²_u = (mean square between − mean square within) / 8. The step reproduces them (tested). The ICC comes out at 0.19 against the true 4 / 13 = 0.31: with 25 groups the group variance is still uncertain. In a second example with a school-level predictor, ordinary regression's standard error is less than 70 % of the multilevel one.

## How to read the output

- **fixed**: per term B, standard error, z, p and 95 % interval, read as in ordinary regression.
- **variance**: the variance and standard deviation of the group effects (and correlations between intercept and slopes) and of the residual.
- **groups**: each group's estimated deviation and size.
- **summary**: observations, groups, ICC, log-likelihood; with a random intercept only also the ratio of ordinary regression's standard error to the multilevel one per predictor, and the design effect.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps one small table of sums per group, which is enough for the exact model. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of groups and predictors.

## Pitfalls

- At least about 20 to 30 groups are needed for a stable group variance; with five groups, use fixed effects per group instead.
- A random slope needs enough rows per group and enough groups; if the fit does not converge, leave it out.
- Group effects are assumed unrelated to the predictors; if they are not (richer schools in richer areas), consider fixed effects (Regression with time effects).
- Compare models with different fixed effects only with maximum likelihood, not REML.

## References

- Snijders, T. A. B., & Bosker, R. J. (2012). *Multilevel analysis* (2nd ed.). Sage.
- Raudenbush, S. W., & Bryk, A. S. (2002). *Hierarchical linear models* (2nd ed.). Sage.
- Gelman, A., & Hill, J. (2007). *Data analysis using regression and multilevel/hierarchical models*. Cambridge University Press.
- Kish, L. (1965). *Survey sampling*. Wiley.
