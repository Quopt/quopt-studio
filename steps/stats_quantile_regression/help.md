<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run quantile regression

*Module `stats.quantile_regression`. What happens at the bottom and the top, not only on average.*

## What this step does

Ordinary regression describes how the mean of the outcome changes with the predictors. Quantile regression does the same for the median, the 10th percentile, the 90th percentile, or any quantile you choose. The step fits each quantile, gives ordinary regression alongside, and tests whether a predictor's slope differs between the lowest and the highest quantile.

## The theory

### Why the mean hides things

A training programme may raise low wages and leave high wages alone; a policy may shorten long waiting times and not the typical one. The mean effect mixes these. With wages, house prices and waiting times, the spread usually grows with the level, so the effect at the top and at the bottom differ.

### The check function

The median minimises the sum of absolute deviations Σ|y − m|. The τ-th quantile minimises Σ ρ_τ(y − q) with the check function ρ_τ(u) = u(τ − 1{u < 0}): positive errors weigh τ, negative errors 1 − τ. Quantile regression minimises the same sum with q = x'β (Koenker & Bassett 1978). The step uses statsmodels' QuantReg; standard errors come from a sandwich formula with a kernel estimate of the density at the quantile.

### Reading coefficient plots across quantiles

Chart each predictor's coefficient against the quantile, with its interval. A flat line means the predictor shifts the whole distribution; a rising line means it stretches the top; a falling line means it lifts the bottom. The ordinary regression coefficient is a single horizontal line for comparison.

## Worked example

400 rows with y = 2 + 0.5 x + error, where the error's standard deviation is 0.2 + 0.3 x. The median slope is 0.5, and at quantile τ the slope is 0.5 + 0.3·z_τ: about 0.12 at the 10th and 0.88 at the 90th percentile. The step's difference of 0.77 = 2 × 1.28 × 0.3 is clearly significant, and every coefficient and standard error equals statsmodels' (tested). With no predictor except a 0/1 group, the constant is the median of group 0.

## How to read the output

- **coefficients**: per quantile and term B, standard error, t, p and interval.
- **ols**: ordinary regression for comparison.
- **slopes_differ**: per predictor the slope at the highest minus the lowest quantile, with z and p.
- **summary**: per quantile the pseudo R² (Koenker & Machado 1999) and the rows.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The best fit is found in rounds: every round reads the rows again and improves the coefficients, usually 5 to 15 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Extreme quantiles (below 0.05 or above 0.95) need many rows: their estimates are unstable.
- A quantile effect is about the distribution, not about individuals: it does not say that a given person at the bottom gains.
- Estimated quantile lines can cross for unusual values of the predictors.
- The test across quantiles treats the fits as independent; it is conservative.

## References

- Koenker, R., & Bassett, G. (1978). Regression quantiles. *Econometrica*, 46(1), 33–50.
- Koenker, R. (2005). *Quantile regression*. Cambridge University Press.
- Koenker, R., & Machado, J. A. F. (1999). Goodness of fit and related inference processes for quantile regression. *Journal of the American Statistical Association*, 94(448), 1296–1310.
- Powell, J. L. (1991). Estimation of monotonic regression models under quantile restrictions. In *Nonparametric and semiparametric methods in econometrics* (pp. 357–384). Cambridge University Press.
