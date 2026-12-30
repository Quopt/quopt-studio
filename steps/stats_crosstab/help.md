<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Crosstab

*Module `stats.crosstab`. A two-way table of counts with row, column and total percentages.*

## What this step does

It counts how often each combination of two columns occurs: one row per value of the **rows** column, one column per value of the **columns** column, with a Total column and a Total row. The cells show **counts**, **row %** (every row adds to 100), **column %** (every column adds to 100) or **total %** (all cells add to 100). Rows with a missing value in either column are left out and counted in the second output. With a **weight** column each row counts its weight.

## The theory

### Contingency tables

A crosstab (contingency table) shows how two categorical variables go together. If they were unrelated, every row would have the same percentages; differences between the rows are the relation.

### Which percentage answers which question

Put the variable that *explains* in the rows and use **row %**: "of the renters, how many are poor?" compares the groups fairly when they differ in size. **Column %** answers the other question: "of the poor, how many rent?". Both are right; they answer different questions, and mixing them up is a classic error.

### Marginal totals

The Total row and column are the **marginal** distributions: each variable on its own. The grand total is the number of rows used.

### Simpson's paradox

A relation in every group can reverse when the groups are added up. Kidney stones (Charig et al., 1986): treatment A succeeded in 273 of 350 cases (78.0 %), treatment B in 289 of 350 (82.6 %), so B looks better. But for small stones A succeeded in 81 of 87 (93.1 %) against 234 of 270 (86.7 %) for B, and for large stones in 192 of 263 (73.0 %) against 55 of 80 (68.8 %). A is better for both sizes. It got more of the hard cases (large stones), which pulls its total down. Look at a crosstab per group (filter on the third variable) before you conclude.

### Testing the relation

Switch on **test** for the chi-square test of independence. Under independence the expected count of a cell is row total × column total / grand total. The χ² statistic adds (observed − expected)² / expected over all cells; with (rows − 1) × (columns − 1) degrees of freedom it gives the p-value. The likelihood ratio is an alternative with the same degrees of freedom. The test is only reliable when no more than 20 % of the cells expect fewer than 5 rows (the rule of 5); the output counts them. For a 2×2 table Fisher's exact test holds also with small counts, and Yates's continuity correction is shown as SPSS does.

### Cramér's V

χ² grows with the number of rows, so it says nothing about strength. Cramér's V = √(χ² / (n × (min(rows, columns) − 1))) runs from 0 (no relation) to 1; 0.1 is weak, 0.3 moderate, 0.5 strong.

## Worked example

The kidney stone data with rows *treatment* and columns *result*: A has 77 failures and 273 successes (350), B 61 and 289 (350), total 138 and 562 (700). With row %: A 22.0 % and 78.0 %, B 17.4 % and 82.6 %. With test on: χ² = 2.31 with 1 degree of freedom, p = 0.13, Cramér's V = 0.06; every cell expects at least 69 rows.

## How to read the output

*table*: the first column holds the row values, then one column per value of the columns variable, then Total. *missing*: how many rows were left out for a missing value, and how many were used. *test* (with test on): Pearson chi-square, likelihood ratio, for 2×2 Yates and Fisher, Cramér's V and the expected-count check. *expected* (with expected on): the expected counts.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps one count per item, so the memory grows with the number of cells, not with the number of rows. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Percentages over small counts jump around: show the counts too.
- Values with the same name as the rows column, or the word Total, must be recoded first.

## References

- Charig, C. R., Webb, D. R., Payne, S. R., & Wickham, J. E. (1986). Comparison of treatment of renal calculi by open surgery, percutaneous nephrolithotomy, and extracorporeal shockwave lithotripsy. *BMJ*, 292(6524), 879–882.
- Simpson, E. H. (1951). The interpretation of interaction in contingency tables. *Journal of the Royal Statistical Society B*, 13(2), 238–241.
- Agresti, A. (2018). *Statistical Methods for the Social Sciences* (5th ed.). Pearson. Chapter 8.
