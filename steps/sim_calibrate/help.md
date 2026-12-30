<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Calibrate model to data

*Module `sim.calibrate`. Let the data choose the model's constants.*

## What this step does

A model has constants that are hard to know in advance: how fast people adopt a product, how long a delay lasts. This step searches values of the constants you name, within the ranges you give, so that the model's series match observed data as well as possible. Connect the input *model* to the simulation step and *observed* to a table with a time column and the observed series, and link each observed column to the model column it should match. The step runs the model many times and gives the best constants, how well they fit, and how sure the data make them.

## The theory

### Calibration as optimisation

Calibration is a search: find the constants θ that minimise the distance between the simulated series s(t; θ) and the observed series y(t). The usual distance is the sum of squared errors Σ (s − y)². The simulated series is read at the observed times by linear interpolation. With several series in different units (people and euros), the *weighted* objective scales each by its variance so none dominates; *relative* counts errors as a share of the observed value.

### The search methods

- **least_squares**: SciPy's trust-region reflective method, which uses how the errors change with each constant (the Jacobian, from extra runs). Fast for a handful of smooth constants, and it gives approximate standard errors s²(JᵀJ)⁻¹.
- **nelder_mead**: a simplex that moves without derivatives; robust for noisy models.
- **differential_evolution**: a population search over the whole range (Storn & Price 1997). Slower, but it does not get stuck in the nearest valley.

### Identifiability

Sometimes several sets of constants fit equally well: a faster inflow with a faster outflow can give the same stock. The data then cannot tell the constants apart. The step shows this in two ways: a large standard error, and a correlation between two estimates close to +1 or −1 (flagged above 0.9). Then fix one of them from other knowledge, or add data that separates them (a series of the flow itself).

### Overfitting and held-out years

A model with enough free constants can follow any history, including its noise. A good fit is no proof of a good model (Sterman 2000, ch. 21). Hold out the last years (*holdout_from*): they are not used in the fit, and the step reports how well the model predicts them. A model that fits the past but misses the held-out years is overfitted, or its structure is wrong.

### Theil statistics

Theil's inequality statistics split the mean squared error into three shares that add up to 1 (Sterman 1984): U^M from a difference in means (bias), U^S from a difference in variation, and U^C from imperfect covariation (point-by-point noise). A good calibration has most of its error in U^C: the model gets the level and the swings right and misses only the noise.

## Worked example

The bathtub model with observed water every 5 minutes, made by the same model with a tap of 9 litres per minute and a drain rate of 0.08. Starting from the model's 12 and 0.05, least squares recovers 9 and 0.08 to four digits (tested). With noise added and the last ten minutes held out, the estimates equal a direct least-squares fit of the written-out solution, and the two constants are positively correlated: a stronger tap with a faster drain fits almost as well.

## How to read the output

- **constants**: per constant its start, estimate, range, standard error and whether it ended on a bound. An estimate on a bound means the best value may lie outside the range.
- **fit**: observed and simulated per time, with the error; chart them against time.
- **statistics**: per series RMSE, MAPE, R² and the Theil shares, for the fitted and the held-out part.
- **correlation**: the correlation of every pair of estimates.
- **runs**: every run of the search, to see how it converged.

## Pitfalls

- Fit only the constants you are unsure of; fix the rest from the literature.
- Standard errors assume independent errors; series errors usually follow each other, so the true uncertainty is larger.
- A local search finds the nearest good fit: try another start or differential evolution when in doubt.
- A random model gives a different result each run: the step uses the same seed for every run, so the search sees a smooth surface.

## References

- Sterman, J. D. (2000). *Business dynamics: Systems thinking and modeling for a complex world*, chapter 21. McGraw-Hill.
- Sterman, J. D. (1984). Appropriate summary statistics for evaluating the historical fit of system dynamics models. *Dynamica*, 10(2), 51–66.
- Oliva, R. (2003). Model calibration as a testing strategy for system dynamics models. *European Journal of Operational Research*, 151(3), 552–568.
- Storn, R., & Price, K. (1997). Differential evolution. *Journal of Global Optimization*, 11, 341–359.
- Branch, M. A., Coleman, T. F., & Li, Y. (1999). A subspace, interior, and conjugate gradient method for large-scale bound-constrained minimization problems. *SIAM Journal on Scientific Computing*, 21(1), 1–23.
