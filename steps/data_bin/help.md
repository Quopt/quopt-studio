<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Group into bins

*Module `data.bin`. Turn a number column into classes.*

## What this step does

It adds a column with the class of each value: **equal_width** classes of the same width, **quantile** classes with about the same number of rows, or **custom** classes at break points you give (with open classes below the first and above the last). Labels are written as [18, 65), or you name them. *bins* counts the rows per class.

## The theory

### Histograms and bin width

A histogram counts values per class. Too few classes hide the shape; too many show noise. Sturges' rule, 1 + log₂(n) classes, works for moderate, roughly symmetric data (it is the default here); the Freedman–Diaconis rule sets the width to 2 × IQR × n^(−1/3) and copes better with skew and outliers.

### Quantile classes

Quantile classes split the sorted values into groups of equal size: quartiles (4), quintiles (5), deciles (10). Income statistics use them: the lowest 20 % against the highest 20 %. Their widths differ, which is the point.

### Open-ended classes

"65 and over" has no upper bound. It keeps rare extreme values together but has no midpoint; a mean of the class needs the raw values.

### Information lost by binning

Binning throws away detail: a 19-year-old and a 64-year-old land in the same class. Tests on binned data have less power, and class boundaries can create or hide effects. Bin for presentation; analyse the raw numbers where you can.

## Worked example

Ages 3, 17, 18, 40, 64, 65 and 90 with breaks 18, 65: "< 18" (3, 17), "[18, 65)" (18, 40, 64) and ">= 65" (65, 90): 2, 3 and 2 rows. With three equal-width classes from 3 to 90: [3, 32), [32, 61) and [61, 90].

## How to read the output

*data*: the input with the class column (empty for a missing value). *bins*: each class with its lower and upper bound and its number of rows.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Bins with equal numbers of rows need the exact quantiles, which take a few reads instead of keeping every value. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- [18, 65) excludes 65: check the boundaries match the definition you need (CBS age groups are "65 years and older").
- Quantile classes with many equal values can come out with fewer classes than asked.

## References

- Sturges, H. A. (1926). The choice of a class interval. *JASA*, 21(153), 65–66.
- Freedman, D., & Diaconis, P. (1981). On the histogram as a density estimator. *Zeitschrift für Wahrscheinlichkeitstheorie*, 57(4), 453–476.
