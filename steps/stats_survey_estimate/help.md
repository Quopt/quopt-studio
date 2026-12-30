<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Compute weighted estimates

*Module `stats.survey_estimate`. Means, totals and shares with confidence intervals for survey data.*

## What this step does

It estimates a population **mean**, **total** or the **share** of each category from a weighted sample, per group if you like, with a standard error, a confidence interval, the coefficient of variation and the design effect. The errors take the design into account: the weights, the **strata** (the sample was drawn separately per region, for example) and the **clusters** (first schools were drawn, then pupils in them). *design* says what was used.

## The theory

### Sampling error

A sample gives an estimate that would differ a little with another sample. The standard error measures by how much. It shrinks with the square root of the sample size: four times as many respondents halves it.

### Confidence intervals for means and proportions

estimate ± t × standard error. A 95 % interval is made by a method that catches the true value in 95 of 100 samples. Here t comes from the t distribution with degrees of freedom = clusters − strata, as in R's survey package: with few clusters the interval is wider.

### Why weights, strata and clusters matter

Weights correct the estimate itself for unequal chances of selection and non-response. **Strata** usually make estimates more precise: every region is guaranteed its share. **Clusters** make them less precise: pupils in one school resemble each other, so 30 pupils from one school say less than 30 pupils from 30 schools. Ignoring clusters makes intervals too narrow and tests too significant.

### Design effects and the effective n

The design effect (deff) is the variance under the design divided by the variance a simple random sample of the same size would give. A deff of 2 means the sample is worth half its size: the effective n is n / deff. Kish's effective n in *design* shows the part due to unequal weights alone.

### How it is computed

Totals are Σ w·y; means and shares are ratios Σ w·y / Σ w. Their variance comes from Taylor linearisation: per stratum, the spread of the cluster totals of the linearised values, with the "with replacement" approximation for the first stage. This is the default of R's survey package and SPSS Complex Samples. A group is treated as a **domain**: the rows of other groups stay in the design with value 0, which is what makes the standard errors of groups correct.

## Worked example

Two strata. In a, 3 rows with weight 100 and values 2, 4 and 9; in b, 2 rows with weight 50 and values 10 and 14. The total is 100 × 15 + 50 × 24 = 2,700. Its variance is 300² × 13 / 3 + 100² × 8 / 2 = 430,000 (13 and 8 are the variances within the strata), so the standard error is 656. With 5 − 2 = 3 degrees of freedom, t = 3.18 and the 95 % interval is 2,700 ± 2,087.

## How to read the output

*estimates*: per group (and per category for shares) the estimate, se, ci_lower and ci_upper, cv_pct (se as % of the estimate; above 30 % many offices do not publish), deff, rows (n) and the sum of weights. *design*: rows, strata, clusters, degrees of freedom, sum of weights, Kish's effective n.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- A stratum with a single cluster adds nothing to the variance (it cannot be estimated); merge it with a similar stratum.
- Without a finite population correction the error is slightly too large when a large part of the population was sampled.
- Weights scaled to n (Weight cases, to n) give means and shares, not population totals.

## References

- Lohr, S. L. (2022). *Sampling: Design and Analysis* (3rd ed.). CRC Press. Chapters 3, 5, 9 and 14.
- Lumley, T. (2010). *Complex Surveys: A Guide to Analysis Using R*. Wiley.
- Wolter, K. M. (2007). *Introduction to Variance Estimation* (2nd ed.). Springer.
