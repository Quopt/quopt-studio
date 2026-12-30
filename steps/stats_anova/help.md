<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Compare groups (ANOVA)

*Module `stats.anova`. Do the means of more than two groups differ?*

## What this step does

One-way or two-way analysis of variance of a number column (*value*) by one or two group columns (*factors*). *anova* gives per source the sum of squares, degrees of freedom, mean square, F, p and partial eta squared; two factors use Type III sums of squares as SPSS. *means* gives n, mean and standard deviation per group. *posthoc* compares every pair of groups: the difference, its standard error, the adjusted p-value and the confidence interval (Tukey or Bonferroni).

## The theory

### Between-group and within-group variance

The total variation of the values splits into variation *between* the group means and variation *within* the groups. If the groups do not differ, both estimate the same noise.

### The F-ratio

F = mean square between / mean square within. Near 1: the groups differ no more than noise would make them. Far above 1: the group means differ more than chance explains. The p-value comes from the F-distribution with (k − 1, N − k) degrees of freedom.

### Why not many t-tests

With five groups there are ten pairs. At 0.05 each, the chance of at least one false positive is about 40 %. ANOVA tests all groups at once; post-hoc tests then compare pairs with a correction.

### Interaction effects

With two factors (say teaching method and gender), an interaction means the effect of one factor depends on the other: the method helps girls more than boys. Then the main effects alone mislead; look at the means per combination.

### Post-hoc tests

**Tukey** compares every pair using the studentized range and keeps the family-wise error at 5 %; with unequal group sizes it is the Tukey–Kramer form. **Bonferroni** multiplies each pair's p-value by the number of pairs: simple, a little conservative.

### Effect size η²

Partial eta squared = SS effect / (SS effect + SS error): the share of the variance not explained by other effects that this effect explains. 0.01 small, 0.06 medium, 0.14 large (Cohen).

## Worked example

Scores in three groups: low 4, 5, 6, 5; mid 7, 8, 6, 7; high 9, 10, 9, 8. F(2, 9) = 24.0, p = 0.0002. Tukey: high − low = 4.0 (p = 0.0002), high − mid = 2.0 (p = 0.018), mid − low = 2.0 (p = 0.018).

## How to read the output

*anova*: one row per factor (and interaction), then Error and Total. *means*: one block per factor, and for two factors per combination. *posthoc*: group_a minus group_b.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- ANOVA assumes roughly normal values and equal variances per group; with very unequal groups and variances, or skewed data, use Kruskal–Wallis (*Test without assumptions*).
- A significant F says some means differ, not which: read the post-hoc table.

## References

- Fisher, R. A. (1925). *Statistical Methods for Research Workers*. Oliver and Boyd.
- Tukey, J. W. (1949). Comparing individual means in the analysis of variance. *Biometrics*, 5(2), 99–114.
- Kramer, C. Y. (1956). Extension of multiple range tests to group means with unequal numbers of replications. *Biometrics*, 12(3), 307–310.
- Field, A. (2018). *Discovering Statistics Using IBM SPSS Statistics* (5th ed.). Sage. Chapters 12–14.
