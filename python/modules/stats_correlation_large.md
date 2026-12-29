<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Correlate columns (large data)

*Module `stats.correlation_large`. Pearson correlations on tables of any size, in one pass.*

## What this step does

It computes the Pearson correlation between every pair of chosen number columns while the data stream past, batch by batch, so a table of many gigabytes never has to fit in memory. Per pair it gives r, the number of rows used, a confidence interval and a p-value, plus the correlation matrix. For Spearman or Kendall correlations, which need the whole column sorted, use *Correlate columns* on a smaller table or a sample.

## The theory

### Pearson's r

r = Σ(x − x̄)(y − ȳ) / √(Σ(x − x̄)² Σ(y − ȳ)²) measures how well a straight line describes the relation between two columns, from −1 to 1. It needs only five numbers per pair: n, the two means, the two sums of squared deviations and the sum of cross-products.

### One pass, exactly

Each batch gives these numbers for its own rows; two sets are combined with the update of Chan, Golub and LeVeque (1979): the new mean is the weighted mean, and the sums of squares grow by the squared difference of the means times n₁n₂/n. Every batch is first centred on its own means, so large values (coordinates, amounts in euros) keep their precision. The result equals a correlation on all rows at once, however the data are split, also across several Workers.

### Missing values

*Pairwise*: each pair uses the rows where both columns have a value, so different pairs may use different rows. *Listwise*: only rows complete in every chosen column, so all pairs use the same rows.

### Interval and p-value

The interval uses Fisher's z = atanh(r) with standard error 1/√(n − 3); the p-value tests r = 0 with t = r √((n − 2)/(1 − r²)) on n − 2 degrees of freedom. With millions of rows almost every r is "significant": look at its size, not at p.

## Worked example

The CBS 100 m grid 2017–2025 holds 3.7 million squares per year. Correlating the average WOZ value with the number of inhabitants over all of them takes one pass; the step gives r, n and an interval only a few thousandths wide.

## How to read the output

*pairs*: one row per pair: column_a, column_b, r, p, n, ci_low, ci_high. *matrix*: r for every pair, 1 on the diagonal.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. One read is enough. The memory grows with the number of pairs of columns: 100 columns give 4,950 pairs.

## Pitfalls

- Pearson's r measures a straight-line relation only; look at a scatter plot of a sample.
- With huge n, p is always tiny; the interval and the size of r carry the information.

## References

- Chan, T. F., Golub, G. H., & LeVeque, R. J. (1979). Updating formulae and a pairwise algorithm for computing sample variances. Stanford CS report STAN-CS-79-773.
- Welford, B. P. (1962). Note on a method for calculating corrected sums of squares and products. *Technometrics*, 4(3), 419–420.
- Fisher, R. A. (1921). On the probable error of a coefficient of correlation deduced from a small sample. *Metron*, 1, 3–32.
