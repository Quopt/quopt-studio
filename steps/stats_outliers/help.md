<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Find outliers

*Module `stats.outliers`. Flag, drop or cap values far from the rest.*

## What this step does

For the chosen number columns, per group if you like, it finds values outside limits set by the **iqr** rule, **zscore**s or the robust **mad** rule. Then it **flag**s them (a column outlier of 1 or 0), **drop**s their rows, or **cap**s them at the limit. *outliers* lists every one with its limits and how far out it is.

## The theory

### What an outlier is and is not

An outlier is a value far from the others. It can be an error (a typo: 1800 instead of 180 cm), a different kind of case (a multinational among small firms) or simply a rare but real value (a heatwave). Only the first should be corrected; the others are often the most interesting rows.

### The IQR rule

Tukey's fences: below Q1 − 1.5 × IQR or above Q3 + 1.5 × IQR, where the interquartile range IQR = Q3 − Q1. The box plot draws its whiskers there. It does not depend on the extreme values themselves.

### z-scores and their weakness

z = (value − mean) / standard deviation; beyond ±3 is rare for normal data. But the outliers pull the mean and inflate the standard deviation, so a large outlier can hide itself (masking), especially in small samples.

### Robust measures

The median and the median absolute deviation (MAD) barely move when a few values are extreme. A robust z-score uses them; Iglewicz and Hoaglin flag beyond 3.5.

### Winsorising

Capping extreme values at a limit (winsorising) keeps the row but limits its influence on means and regressions. It is a choice that must be reported.

### Never delete without a reason

Dropping rows changes the population you describe. Check each outlier, write down why it goes, and show results with and without.

## Worked example

The values 10, 11, 12, 13, 12, 11, 10 and 50: Q1 = 10.75, Q3 = 12.25, IQR = 1.5, upper fence 12.25 + 2.25 = 14.5. Only 50 is an outlier; capping sets it to 14.5. The MAD rule flags it too.

## How to read the output

*data*: with outlier (flag), without the rows (drop) or with capped values (cap). *outliers*: row number, column, group, value, both limits and a score (how many IQRs, standard deviations or MADs away).

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The quartiles and the median are exact; they take a few reads instead of keeping every value. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Skewed data (incomes) have many "outliers" on the long side by the IQR rule; consider a log scale first.
- Removing outliers and then testing makes p-values too optimistic.

## References

- Tukey, J. W. (1977). *Exploratory Data Analysis*. Addison-Wesley.
- Iglewicz, B., & Hoaglin, D. C. (1993). *How to Detect and Handle Outliers*. ASQC Quality Press.
- Leys, C., et al. (2013). Detecting outliers: do not use standard deviation around the mean, use absolute deviation around the median. *Journal of Experimental Social Psychology*, 49(4), 764–766.
