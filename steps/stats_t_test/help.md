<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Test difference in means

*Module `stats.t_test`. Is a mean different from a value, or do two groups or two measurements differ?*

## What this step does

Three tests in one step. **one_sample**: is the mean of *value* different from *test value*? **independent**: do two groups (two values of *group*) have different means? **paired**: do two measurements of the same rows (*value* and *second*) differ? The *result* table gives the mean difference, t, the degrees of freedom, the two-sided p-value, the confidence interval of the difference and Cohen's d. Independent samples give two rows, as SPSS: equal variances assumed and not assumed (Welch), with Levene's test on both. *groups* gives n, mean, standard deviation and standard error per group.

## The theory

### The logic of a hypothesis test

Start from the **null hypothesis**: there is no difference. Compute a **test statistic** that measures how far the data are from that. The **p-value** is the chance of a statistic at least this extreme *if the null hypothesis were true*. A coin that lands heads 9 times out of 10 gives p = 0.02 for "the coin is fair": possible, but unlikely. When p is below the **significance level** chosen beforehand (often 0.05), you reject the null hypothesis. A p-value is not the chance that the null hypothesis is true.

### The t-distribution

t = difference / standard error of the difference. With few rows the standard error is itself uncertain, so t follows a t-distribution with fatter tails than the normal curve; the degrees of freedom (n − 1, or n₁ + n₂ − 2) say how fat. From about 30 rows per group it is close to normal.

### Welch's correction

The classic test pools the two variances, which is only right when they are equal. Welch's test does not assume that and adjusts the degrees of freedom. Levene's test checks equal variances: p < 0.05 means read the second row. Many statisticians read Welch's row always.

### Confidence intervals

The 95 % interval holds the true difference in 95 of 100 samples like this one. An interval that does not include 0 means p < 0.05.

### Effect size and practical significance

Cohen's d is the difference in standard deviations: 0.2 small, 0.5 medium, 0.8 large (Cohen's rough guide). With thousands of rows a tiny, unimportant difference is significant; with ten rows a large one may not be. Report the difference, its interval and d, not just p.

## Worked example

Group A scores 12, 14, 11, 15, 13 (mean 13); group B 9, 10, 12, 8, 11 (mean 10). Difference 3.0, t = 3.00 with 8 degrees of freedom, p = 0.017, 95 % interval 0.69 to 5.31, Cohen's d = 1.90: a large difference, significant at 0.05.

## How to read the output

*result*: one row per test; for independent samples first "equal variances assumed", then "not assumed", Levene's F and p on the first. *groups*: the descriptives per group or measurement (paired: also the differences).

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- Paired data tested as independent loses power: the same people measured twice belong in a paired test.
- More than two groups: use *Compare groups (ANOVA)*, not many t-tests.
- Very skewed data with few rows: use *Test without assumptions* (Mann-Whitney or Wilcoxon).

## References

- Student (1908). The probable error of a mean. *Biometrika*, 6(1), 1–25.
- Welch, B. L. (1947). The generalization of 'Student's' problem when several different population variances are involved. *Biometrika*, 34(1–2), 28–35.
- Cohen, J. (1988). *Statistical Power Analysis for the Behavioral Sciences* (2nd ed.). Erlbaum.
- Field, A. (2018). *Discovering Statistics Using IBM SPSS Statistics* (5th ed.). Sage. Chapter 10.
