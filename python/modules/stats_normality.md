<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Test normality

*Module `stats.normality`. Is a column normally distributed?*

## What this step does

Per column, and per value of *group* if you choose one, it gives n, mean, standard deviation, skewness and kurtosis with their standard errors, the Shapiro–Wilk test and the Kolmogorov–Smirnov test with the Lilliefors correction, as SPSS Explore. *qq* holds the points of a normal Q–Q plot: the value expected under a normal distribution against the value observed.

## The theory

### The normal distribution

The bell curve: symmetric around the mean, about 68 % of values within one standard deviation and 95 % within two. Heights, measurement errors and averages of many small influences come close to it.

### The central limit theorem

Means of samples are close to normal even when the values themselves are not, as long as the samples are not tiny. That is why t-tests and regressions work on skewed data with enough rows: what must be normal is the sampling distribution of the mean, not each value.

### Skewness and kurtosis

Skewness measures asymmetry: positive when the tail is on the right (incomes). Kurtosis (here the excess, 0 for a normal curve) measures heavy tails. Divided by their standard errors they give a rough z: beyond ±2 is a sign of non-normality.

### Shapiro–Wilk and Kolmogorov–Smirnov

Shapiro–Wilk compares the sorted values with what a normal sample would give; W near 1 is normal. Kolmogorov–Smirnov measures the largest gap between the observed and the normal cumulative distribution; Lilliefors corrects its p-value for using the mean and standard deviation of the data itself. Shapiro–Wilk has more power.

### Why large samples almost always fail

With thousands of rows these tests detect deviations too small to matter. With 20 rows they miss large ones. Look at the Q–Q plot and the size of skewness and kurtosis instead of the p-value alone.

### What to do instead

A transformation (logarithm for incomes), a rank test, robust standard errors, or simply relying on the central limit theorem with enough rows.

## Worked example

Fourteen waiting times in minutes, 1, 1, 2, 2, 2, 3, 3, 4, 5, 6, 8, 11, 15 and 22, have a long right tail: skewness 1.70 (standard error 0.60, so z ≈ 2.8) and Shapiro–Wilk W = 0.79, p = 0.004. After taking the logarithm, skewness is 0.26 and W = 0.96, p = 0.75.

## How to read the output

*tests*: one row per column and group. *qq*: plot expected_normal against observed; points on the diagonal mean normal, a curve upwards at the right means a long right tail.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The values are sorted once per variable and group. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- A non-significant test with few rows does not prove normality.
- Test the residuals of a regression, not the dependent column itself.

## References

- Shapiro, S. S., & Wilk, M. B. (1965). An analysis of variance test for normality. *Biometrika*, 52(3–4), 591–611.
- Lilliefors, H. W. (1967). On the Kolmogorov–Smirnov test for normality with mean and variance unknown. *JASA*, 62(318), 399–402.
- Blom, G. (1958). *Statistical Estimates and Transformed Beta-Variables*. Wiley.
