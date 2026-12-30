<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Regression with time effects

*Module `stats.panel_regression`. Regression on panel data: the same units over several periods.*

## What this step does

Panel data follow the same units (municipalities, people, schools, companies) over several periods. This step fits a regression that uses that structure: it can compare each unit with itself over time (fixed effects), so stable differences between units cannot distort the result. It also offers pooled OLS and random effects, standard errors clustered by unit, and the Hausman test to choose between fixed and random effects.

## The theory

### Why panel models

A plain regression across units mixes two things: the effect of x, and everything else that differs between units and happens to go with x. If richer municipalities both spend more on sport and have a healthier population for other reasons, a cross-section overstates the effect of sport spending. With several years per municipality, you can ask whether a municipality is healthier in the years it spends more.

### Fixed effects

The model is y_it = α_i + x_it β + e_it, with a separate constant α_i for every unit. Subtracting each unit's mean from y and x (the within transformation) removes α_i; OLS on what is left gives the same β as a regression with one dummy column per unit, but without hundreds of columns. *time* effects do the same per period (common shocks such as a crisis year); *twoway* removes both, by subtracting unit and period means alternately until stable, which also works when some unit-years are missing. A predictor that never changes within a unit (region, sex) is absorbed and cannot be estimated.

### Random effects

Random effects treat α_i as random, uncorrelated with x. The estimator (Swamy & Arora 1972) subtracts only a fraction θ_i = 1 − √(σ²_e / (T_i σ²_u + σ²_e)) of each unit's mean: θ = 0 is pooled OLS, θ = 1 is fixed effects. It is more precise than fixed effects and can estimate predictors that do not change, but it is biased when α_i goes with x.

### Hausman test

If random effects are valid, fixed and random effects estimate the same β; if not, only fixed effects is right. The Hausman (1978) test compares the two: a small p (below 0.05) says they differ, so use fixed effects. The step uses the within estimate of σ²_e in both covariances, so the statistic is never negative.

### Clustered standard errors

Rows of one unit over time are rarely independent: a municipality that is above its trend this year often is next year too. Classical standard errors are then too small. Clustered standard errors (Liang & Zeger 1986) allow any correlation within a unit, with the small-sample correction G/(G−1)·(n−1)/(n−k); the t-tests use G − 1 degrees of freedom. They need a reasonable number of units: 30 or more is comfortable, fewer than 10 is not.

## Worked example

Thirty units over six years, y = 1 + 2x − z + α_i + λ_t + noise, where x goes with α_i. Pooled OLS gives 3.1 for x: far too high, because x carries part of α_i. Two-way fixed effects give 2.09; the coefficients equal those of OLS with dummies for every unit and year, and the clustered standard errors equal statsmodels' with the same dummies (tested). Without the year effects in the data, random effects gives 2.3, still too high, and the Hausman test rejects random effects (p < 0.001): fixed effects is the right choice.

## How to read the output

- **coefficients**: per term B, standard error, t, p and a 95 % interval. Fixed effects have no constant.
- **summary**: observations, entities, periods, R² (*within* for fixed effects: the share of the variation within units that the model explains), residual degrees of freedom; for random effects σ_u (spread of the unit effects), σ_e, mean θ, ρ (share of the variance due to units) and the Hausman test.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The best fit is found in rounds: every round reads the rows again and improves the coefficients, usually 5 to 15 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Fixed effects use only the variation within units: a predictor that hardly changes over time gets a wide interval.
- One row per unit and period: aggregate first if there are more.
- A lagged dependent variable among the predictors biases fixed effects in short panels (Nickell 1981).
- A causal reading still needs no time-varying confounders and no reverse causation.

## References

- Hausman, J. A. (1978). Specification tests in econometrics. *Econometrica*, 46(6), 1251–1271.
- Liang, K.-Y., & Zeger, S. L. (1986). Longitudinal data analysis using generalized linear models. *Biometrika*, 73(1), 13–22.
- Swamy, P. A. V. B., & Arora, S. S. (1972). The exact finite sample properties of the estimators of coefficients in the error components regression models. *Econometrica*, 40(2), 261–275.
- Wooldridge, J. M. (2010). *Econometric analysis of cross section and panel data* (2nd ed.). MIT Press.
- Nickell, S. (1981). Biases in dynamic models with fixed effects. *Econometrica*, 49(6), 1417–1426.
