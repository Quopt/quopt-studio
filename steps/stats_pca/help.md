<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Reduce dimensions

*Module `stats.pca`. Principal component analysis with an optional varimax rotation.*

## What this step does

It replaces many correlated number columns by a few **components** that keep most of their variation: per component how much variance it explains, how strongly each column is tied to it (the loadings), and a score per row.

## The theory

### Variance and covariance

Columns that move together (income, spending, house value) carry partly the same information. The correlation matrix (or, unstandardised, the covariance matrix) holds how much.

### Components as new axes

Picture the rows as a cloud of points. The first component is the direction in which the cloud is longest; the second the longest direction at right angles to the first; and so on. The **eigenvalue** of a component is the variance along it; on standardised columns the eigenvalues add up to the number of columns. Computation: the singular value decomposition of the standardised data.

### How many components

- **Kaiser**: keep components with eigenvalue above 1 (more than one column's worth);
- a share of the variance, for example 80 %;
- the **scree plot** (eigenvalue against component number): keep the components before the curve flattens.

### Loadings and rotation

A loading is the correlation of a column with a component. **Varimax** rotates the kept components so each column loads strongly on one and weakly on the others (Kaiser 1958), which makes them easier to name; the total explained variance stays the same.

### PCA and factor analysis

PCA summarises all variance; factor analysis models only the shared variance as caused by hidden factors. With high communalities they give similar loadings; for a measurement model (CFA) use the psychometrics steps.

## Worked example

Five columns: three driven by one hidden factor and two by another, each with noise. The eigenvalues are about 2.8, 1.9, 0.1, 0.1 and 0.1: Kaiser keeps two components explaining about 95 % of the variance. Unrotated, the first component mixes all columns; after varimax the first three columns load above 0.9 on one component and below 0.2 on the other, and the last two the other way round.

## How to read the output

- *variance*: `eigenvalue`, `share`, `cumulative` and `kept` (1 or 0) per component.
- *loadings*: per column its loading per kept component and its `communality` (the share of its variance the kept components explain).
- *scores*: PC1, PC2 … per row; the sign of a component is arbitrary (here its largest weight is positive).

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- Columns on different scales dominate unless standardised (the default).
- Components are mathematical summaries; naming them is interpretation.
- Outliers pull components towards themselves.
- More columns than rows, or columns without variation, cannot be analysed.

## References

- Jolliffe, I. T., & Cadima, J. (2016). Principal component analysis: a review and recent developments. *Philosophical Transactions of the Royal Society A*, 374, 20150202.
- Kaiser, H. F. (1958). The varimax criterion for analytic rotation in factor analysis. *Psychometrika*, 23(3), 187–200.
- Cattell, R. B. (1966). The scree test for the number of factors. *Multivariate Behavioral Research*, 1(2), 245–276.
- Field, A. (2018). *Discovering statistics using IBM SPSS Statistics* (5th ed.), ch. 18. SAGE.
