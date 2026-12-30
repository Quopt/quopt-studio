<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Small-area estimate

*Module `stats.small_area`. Reliable figures for regions with few survey answers.*

## What this step does

A national survey has thousands of answers, but a small municipality may have only twenty. Its direct estimate (the mean of its own answers) is then very uncertain. This step combines each region's direct estimate with a prediction from figures known for every region (registers, the census), giving more weight to the direct estimate where it is precise and more to the prediction where it is not: the Fay–Herriot model.

## The theory

### Why small samples give unstable regional figures

The standard error of a mean falls with the square root of the sample size. With 20 answers it is five times larger than with 500. Regional maps of direct estimates show the smallest regions at the extremes, not because they are extreme, but because they are noisy.

### Borrowing strength

Registers know things about every region: age structure, income, unemployment. A regression of the direct estimates on these figures predicts a value for every region: the synthetic estimate. It is stable but ignores what is special about a region. The Fay–Herriot model (Fay & Herriot 1979) combines the two: y_i = x_i'β + u_i + e_i, with u_i ~ N(0, σ²_u) the region's own deviation from the regression and e_i ~ N(0, ψ_i) the sampling error, ψ_i known from the survey.

### Shrinkage

The estimate (EBLUP) is θ̃_i = γ_i·y_i + (1 − γ_i)·x_i'β with γ_i = σ²_u / (σ²_u + ψ_i). A region with a precise direct estimate (small ψ_i) keeps it; a noisy one is pulled towards the prediction. σ²_u is estimated by REML (Fisher scoring) or by the Prasad–Rao moment estimator. The MSE of Prasad & Rao (1990) adds the uncertainty of β and σ²_u; it is usually well below the direct estimate's variance.

## Worked example

Forty regions with sampling variances from 0.5 to 6, one auxiliary variable. The step's REML estimate of σ²_u equals a direct numerical maximisation of the restricted likelihood (tested), every estimate equals γ·direct + (1 − γ)·synthetic, every model RMSE is below the direct standard error, and the noisiest region has the smallest γ: it borrows the most strength.

## How to read the output

- **estimates**: per region the direct estimate and its standard error, the model estimate and its RMSE, γ (the weight of the direct estimate), the synthetic prediction and the coefficients of variation before and after.
- **coefficients**: the regression on the auxiliary figures.
- **summary**: σ²_u, the mean γ and the mean coefficient of variation before and after.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- The sampling variances ψ_i must come from the survey design, not from the model; smoothed variances are better than raw ones for very small samples.
- Auxiliary figures must be measured the same way in every region and relate to the outcome; a weak model gives little gain.
- Estimates are pulled towards the regression: a truly exceptional small region looks less exceptional.
- σ²_u can be estimated as 0; then every estimate is the synthetic one. Check whether that is plausible.

## References

- Fay, R. E., & Herriot, R. A. (1979). Estimates of income for small places: An application of James–Stein procedures to census data. *Journal of the American Statistical Association*, 74(366), 269–277.
- Prasad, N. G. N., & Rao, J. N. K. (1990). The estimation of the mean squared error of small-area estimators. *Journal of the American Statistical Association*, 85(409), 163–171.
- Rao, J. N. K., & Molina, I. (2015). *Small area estimation* (2nd ed.). Wiley.
