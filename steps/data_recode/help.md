<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Recode values

*Module `data.recode`. Maps values to new values, or number ranges to classes.*

## What this step does

It looks at one column and gives every value a new value by rules you write. A **mapping** turns one value into another ("M" becomes "man"). A **range** turns numbers into classes (0 up to 18 becomes "child"). Rules are tried in order and the first that fits wins. A value no rule fits keeps its value, becomes missing, or gets one fixed value (*else*). The result replaces the column, or goes into a new column (*into*) so the original stays.

## The theory

### Levels of measurement

Stevens (1946) sorted variables into four levels. **Nominal**: names without order (region, party). **Ordinal**: an order without equal steps (education level, a 1–5 rating). **Interval**: equal steps, no true zero (temperature in °C, a year). **Ratio**: equal steps and a true zero (income, age). The level decides which statistics make sense: a mean of postcodes means nothing, a median of ratings does.

### Merging categories, and what you lose

Recoding usually moves a variable down a level or merges its categories: exact ages become age groups, twelve parties become left, centre and right. That makes tables readable and groups large enough to compare, but the detail inside a class is gone for good: after recoding, a 19-year-old and a 64-year-old are both "adult". Choose class borders for a reason you can name (a law, a convention such as 65 for retirement, equal widths), never after looking at which borders give the result you hoped for.

### Recoding versus binning

Recoding with ranges *is* binning with borders you choose. Equal-width bins (every 10 years) are easy to explain; bins with equal counts (quartiles) compare groups of the same size. Here min is included and max is not, so 18 falls in "18 to 65", never in two classes.

### Documenting a recode

Write the rules where a reader finds them: the step's parameters are that record, and the notebook shows them with the result.

## Worked example

Ages 12, 34, 67, 45, (missing), 18 with the ranges *up to 18* child, *18 to 65* adult, *from 65* senior give child, adult, senior, adult, (missing), adult. The 18 is an adult because a range includes its min.

## How to read the output

The table is the input with the recoded column. A new column holds numbers when every rule gives a number, else text.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- Gaps between ranges: a value between two ranges falls to *else*. With *else* "keep" it keeps its number, in a column of class names.
- Ranges need a number column; a column of numbers stored as text needs *Change column types* first.
- A missing value stays missing unless a mapping has an empty *from*.

## References

- Stevens, S. S. (1946). On the theory of scales of measurement. *Science*, 103(2684), 677–680.
- Agresti, A. (2018). *Statistical Methods for the Social Sciences* (5th ed.). Pearson. Chapter 1 on types of variables.
