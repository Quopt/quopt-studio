<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Show distribution

*Module `viz.distribution`. Histogram, box plot, density curve or normal Q-Q plot.*

## What this step does

It shows how the values of one number column are spread, as a **histogram**, **box plot**, **density** curve or normal **Q-Q** plot, one small chart per group if you choose a *group by* column. With groups, the histogram bars are the same for every group, so the charts compare. Each chart has a line of text that says what it shows, for screen readers and for the assistant. The four tables behind the charts are outputs, so you can use them in later steps.

## The theory

### Reading a histogram

A histogram counts the values in bars of equal width. Look at the **centre** (where most values are), the **spread** (how wide), the **shape** (symmetric, skewed to the right like incomes, two peaks when two groups are mixed) and gaps or lone bars far away. The bar width changes the picture: the Freedman–Diaconis rule chooses the width 2 × IQR × n^(−1/3), which copes with skew; set *bins* to try others.

### The box plot

The box runs from the first quartile (Q1) to the third (Q3): the middle half of the values. The line inside is the median. The whiskers reach to the most extreme values that lie within 1.5 × IQR of the box (Tukey's rule); values beyond are drawn as points: outliers. Box plots compare groups at a glance, but hide two peaks.

### Density estimation

A density curve is a smoothed histogram: every value gets a small bell curve (a kernel), and they are added up. The width of the kernel (the bandwidth) plays the role of the bar width; Scott's rule, sd × n^(−1/5), is used here, as in SciPy.

### Q-Q plots for normality

A normal Q-Q plot puts the sorted values against the values a normal distribution with the same mean and sd would give at those positions. On the dashed line: normal. A curve bending up at the right end: a long right tail (skew). An S-shape: heavier or lighter tails than normal. With few values the points wander even when the data are normal; see *Test normality* for a test.

### Size on the page

*chart size* sets how large the charts are drawn: **small** (side by side), **medium** (two on a row) or **full** (one per row, over the full width). Left on *automatic*, they are small. The size changes only how the page draws the charts, not the figures, so no new run is needed. In the command bar, "make it bigger" and "make the charts full width" set it too; ⤢ on a chart shows it large once.

## Worked example

The ten values 2, 4, 4, 5, 6, 7, 7, 8, 9 and 30: Q1 = 4.25, median 6.5, Q3 = 7.75, IQR = 3.5. The upper fence is 7.75 + 5.25 = 13, so the whisker stops at 9 and 30 is an outlier. The mean, 8.2, is pulled above the median by that one value; the sd is 7.9. The histogram shows a heap from 2 to 9 and one lone bar at 30; the Q-Q plot bends up at the right end.

## How to read the output

The chart, one per group, with n, median, mean and sd under it. *histogram*: bars with bounds, count, percent and density (count / (n × width)). *box*: per group the five-number summary, whiskers, mean, sd and the number of outliers. *density*: the curve. *qq*: expected and observed value per point.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Quantiles are exact; they take a few reads instead of keeping every value. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- A histogram of few values (under 20) says little; use a dot plot or the values themselves.
- Weights are not used: the chart shows the rows, not the population.

## References

- Tukey, J. W. (1977). *Exploratory Data Analysis*. Addison-Wesley.
- Freedman, D., & Diaconis, P. (1981). On the histogram as a density estimator. *Zeitschrift für Wahrscheinlichkeitstheorie*, 57(4), 453–476.
- Scott, D. W. (2015). *Multivariate Density Estimation* (2nd ed.). Wiley.
- Wilk, M. B., & Gnanadesikan, R. (1968). Probability plotting methods for the analysis of data. *Biometrika*, 55(1), 1–17.
