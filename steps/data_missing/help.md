<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Handle missing values

*Module `data.missing`. Drops rows with a gap, or fills the gaps.*

## What this step does

For the columns you name (all by default) it either **drops** every row with a gap in one of them, or **fills** the gaps: with a fixed value, the **mean** or **median** of the values that are there, or the **previous** or **next** value in the table. Filling can be done **per group** (*by*): the mean income of the same region, the previous value of the same person.

## The theory

### Why data is missing

Rubin (1976) named three situations, and they decide what a method does to your results.

- **Missing completely at random (MCAR)**: the gap has nothing to do with anything, like a page lost in the post. The rows that remain are a fair sample; dropping them costs precision, not truth.
- **Missing at random (MAR)**: the gap depends on things you *did* measure, for example older people skip the income question more often. Within an age group the gaps are random, so filling per age group (*by*) is much better than one overall value.
- **Missing not at random (MNAR)**: the gap depends on the missing value itself, for example high earners refuse to give their income. No method in the data can repair this; say so in the report.

### What each method does

- **Drop (listwise deletion)**: honest and simple, but every dropped row is lost for all columns, and under MAR or MNAR the rest is no longer representative.
- **Mean**: keeps the mean, but every filled value sits exactly on it, so the **variance shrinks** and correlations weaken; standard errors look smaller than they are.
- **Median**: the same, robust against outliers; the median is unchanged.
- **Previous / next** (last observation carried forward): for series in time order, such as a meter that skipped a reading; wrong when the order means nothing.
- **Constant**: for a gap that has a meaning, such as "no answer" or 0 for "nothing sold".

Better methods (multiple imputation) draw several plausible values and combine the results; they are planned as a later step.

## Worked example

Incomes 30, (gap), 40, 20, 10, (gap). The mean of the four present values is (30 + 40 + 20 + 10) / 4 = 25, so both gaps become 25. Per region instead: the gap in the north becomes (30 + 40) / 2 = 35, the one in the south 10. The standard deviation of the six numbers after mean filling is lower than that of the four originals: that is the shrinking variance.

## How to read the output

The same columns; fewer rows after *drop*, filled values otherwise. Count the rows before and after (the run report shows both).

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Filling with the median, or with the value before or after, needs the order of the values or rows. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Never fill and then report the filled values as measured. Say how many were filled.
- Mean and median need number columns; use constant, previous or next for text.
- *Previous* and *next* follow the order of the rows: sort first if that order is not meaningful.

## References

- Rubin, D. B. (1976). Inference and missing data. *Biometrika*, 63(3), 581–592.
- Little, R. J. A., & Rubin, D. B. (2019). *Statistical Analysis with Missing Data* (3rd ed.). Wiley.
- van Buuren, S. (2018). *Flexible Imputation of Missing Data* (2nd ed.). CRC Press. Free online.
