<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Correlate columns

*Module `stats.correlation`. How strongly do columns move together?*

## What this step does

For every pair of the chosen number columns it gives the correlation r, its two-sided p-value and the number of rows used (*pairs*), and the correlations as a square table (*matrix*). **Pearson** measures a straight-line relation, **Spearman** the relation of the ranks, **Kendall** (tau-b) concordant against discordant pairs. Missing values **pairwise** (each pair uses every row with both values) or **listwise** (only rows complete in every column).

## The theory

### Covariance and correlation

Covariance is the average product of the deviations from the two means: positive when high goes with high. Its size depends on the units, so it is divided by both standard deviations: the correlation r, from −1 (a perfect falling line) through 0 (no straight-line relation) to +1 (a perfect rising line).

### What r = 0.3 looks like

A cloud of points with r = 0.3 shows only a slight tilt; r = 0.7 a clear band; r = 0.9 a narrow band. r² is the share of the variance of one column that the straight line explains: r = 0.3 explains 9 %.

### Anscombe's quartet

Four small datasets with the same means, variances and r = 0.816, and completely different pictures: a cloud, a curve, a line with one outlier, and a vertical stack with one far point. Always look at the scatter plot.

### Rank correlation for ordinal data

Spearman's rho is Pearson's r on the ranks: it catches any rising or falling relation, also a curved one, and fits answers on a scale (1–5). Kendall's tau counts pairs of rows that are in the same order on both columns against pairs in the opposite order; it is more robust with many ties.

### Correlation is not causation

Ice cream sales and drownings correlate because both rise in summer. A third variable, chance, or the reverse direction can explain a correlation.

## Worked example

Anscombe's first dataset (x 10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5 and y 8.04 … 5.68): r = 0.816, p = 0.002, n = 11. The other three datasets give the same r.

## How to read the output

*pairs*: column_a, column_b, r, p and n. *matrix*: one row per column; the diagonal is 1.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Pearson needs sums only. Spearman and Kendall need ranks, so they sort the values. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- A strong curved relation can give r near 0: look at the scatter plot.
- One outlier can make or break r.
- Pairwise missing values can give a matrix whose pairs rest on different rows.

## References

- Anscombe, F. J. (1973). Graphs in statistical analysis. *The American Statistician*, 27(1), 17–21.
- Spearman, C. (1904). The proof and measurement of association between two things. *American Journal of Psychology*, 15(1), 72–101.
- Kendall, M. G. (1938). A new measure of rank correlation. *Biometrika*, 30(1–2), 81–93.
