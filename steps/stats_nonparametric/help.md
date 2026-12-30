<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Test without assumptions

*Module `stats.nonparametric`. Rank tests for skewed or ordinal data.*

## What this step does

Four tests that use ranks instead of the values. **mann_whitney**: do two independent groups differ? **wilcoxon**: do two measurements of the same rows differ (signed ranks)? **kruskal_wallis**: do two or more groups differ? **sign**: is the second measurement more often higher than lower? *result* gives the statistic, Z, the two-sided p-value as SPSS's asymptotic p (corrected for ties) and the effect size r = |Z| / √n; *ranks* gives n, mean rank, sum of ranks and median per group.

## The theory

### When parametric tests fail

The t-test and ANOVA compare means and assume roughly normal values. With a few rows and a skewed distribution (incomes, waiting times), or answers on a scale where the distance between "agree" and "fully agree" is not a number, that assumption does not hold.

### Ranks as the trick

Sort all values and number them 1, 2, 3 …; ties share the mean rank. If the groups do not differ, each group's mean rank is near the overall mean rank. The Mann–Whitney U counts how often a value from one group beats one from the other; Kruskal–Wallis H compares the mean ranks of several groups; Wilcoxon ranks the absolute differences and adds the ranks of the positive and negative ones. The sign test only counts up against down.

### The power trade-off

Ranks throw away the distances, so with normal data a rank test needs about 5 % more rows than a t-test for the same power. With skewed data or outliers it is often *more* powerful.

## Worked example

The groups A (12, 14, 11, 15, 13) and B (9, 10, 12, 8, 11): U = 2, Z = −2.21, p = 0.027, r = 0.70. Only 2 of the 25 pairs have B ahead.

## How to read the output

*result*: Mann–Whitney gives two rows (U and Wilcoxon W with the same Z and p); Kruskal–Wallis gives H with its degrees of freedom and epsilon squared. *ranks*: for paired tests the negative and positive differences and the ties.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Ranks need the number of rows per value and group in the order of the values. Tests of signs need no order. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- A rank test does not test medians unless both distributions have the same shape.
- The sign test ignores how large the differences are; use it only when the values are no more than "higher or lower".
- With very small groups the asymptotic p is rough; an exact test is better (planned).

## References

- Mann, H. B., & Whitney, D. R. (1947). On a test of whether one of two random variables is stochastically larger than the other. *Annals of Mathematical Statistics*, 18(1), 50–60.
- Wilcoxon, F. (1945). Individual comparisons by ranking methods. *Biometrics Bulletin*, 1(6), 80–83.
- Kruskal, W. H., & Wallis, W. A. (1952). Use of ranks in one-criterion variance analysis. *JASA*, 47(260), 583–621.
