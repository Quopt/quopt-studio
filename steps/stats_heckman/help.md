<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Correct for selection (Heckman)

*Module `stats.heckman`. When you only see the outcome for those who chose to take part.*

## What this step does

Sometimes the outcome is only observed for a selected group: wages only for people who work, test scores only for pupils who took the test, prices only for houses that sold. If the selection is related to the outcome, regression on the selected group is biased. This step uses Heckman's two-step method: it first models who is selected, then corrects the outcome regression for it.

## The theory

### Sample selection

Suppose people with higher potential wages are more likely to work. Among those who work, the people with low education who still work are those with unusually high potential wages. The wage gap by education then looks smaller than it is. The selected sample is not a random sample of the population (Heckman 1979).

### The model

Two equations: selection s* = Zγ + e₁ (the row is observed when s* > 0) and outcome y = Xβ + e₂, with e₁ and e₂ jointly normal and correlated (ρ). Among the selected rows, the expected outcome is Xβ + ρσ·λ(Zγ), with λ = φ/Φ the inverse Mills ratio: the expected value of the selection error given selection.

### The two steps

1. A probit for being selected on Z, using all rows. Its fitted index gives λ for every selected row.
2. Ordinary regression of y on X and λ among the selected. The coefficient of λ estimates ρσ; β is now corrected.

Because λ is estimated, the ordinary standard errors are wrong; the step uses Heckman's corrected covariance (Greene 2018, §19.5).

### Exclusion restrictions

Z should include at least one variable that affects selection but not the outcome (for wages: young children at home, or other household income). Without one, the correction relies only on the curvature of λ, which is close to linear over much of its range: the estimates then become unstable and highly correlated with the other predictors.

### When the correction is fragile

The method assumes normal errors. With skewed errors or a weak exclusion restriction, results can swing. Compare with the naive regression, and treat a large change with care.

## Worked example

6,000 people; work depends on x and an extra variable z; wages y = 1 + 2x + error, with ρ = 0.7 and σ = 1. Regression on the workers gives a constant above 1.25 (biased). Heckman's step recovers 1 and 2 within 0.1, ρ near 0.7 and σ near 1, and λ is clearly significant (tested). The probit equals statsmodels' Probit, and the corrected standard error of λ is close to a bootstrap of both steps.

## How to read the output

- **outcome**: the corrected coefficients, including λ (inverse Mills ratio).
- **selection**: the probit for being selected.
- **naive_ols**: regression on the selected rows only, for comparison.
- **summary**: rows, selected rows, ρ, σ, λ with its p, the number of exclusion restrictions and the probit's fit.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The best fit is found in rounds: every round reads the rows again and improves the coefficients, usually 5 to 15 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- An insignificant λ does not prove there is no selection, especially with a weak exclusion restriction.
- ρ near ±1 signals a problem with the model, not perfect selection.
- The selection predictors must be observed for everyone, also for those without an outcome.
- The correction is for selection on unobservables; selection on observed variables is handled by including them.

## References

- Heckman, J. J. (1979). Sample selection bias as a specification error. *Econometrica*, 47(1), 153–161.
- Greene, W. H. (2018). *Econometric analysis* (8th ed.), §19.5. Pearson.
- Puhani, P. A. (2000). The Heckman correction for sample selection and its critique. *Journal of Economic Surveys*, 14(1), 53–68.
- Wooldridge, J. M. (2010). *Econometric analysis of cross section and panel data* (2nd ed.), §19.6. MIT Press.
