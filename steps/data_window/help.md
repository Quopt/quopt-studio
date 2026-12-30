<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Calculate over time

*Module `data.window`. Running totals, moving averages, lags and changes, per group.*

## What this step does

Within each group (for example per country), in the order of *order by* (usually the year), it computes one of: **running_total**, **moving_average** of the last *size* rows (or centred), **lag** and **lead** (the value *size* rows before or after), **change** and **percent_change** against *size* rows before, **share_of_group** (% of the group total) or **row_number**. The result is a new column; the rows keep their original order.

## The theory

### Windows and frames

A window is the set of rows a calculation looks at for one row: here the rows of the same group, in time order. The frame is the part of the window used: all rows so far (running total), the last three (a moving average), or one row back (a lag). SQL calls these window functions; *Run SQL query* can write any frame.

### Moving averages and smoothing

A moving average replaces each value by the mean of its neighbours, so short ups and downs cancel out and the trend shows. A trailing average (the last *k* rows) is what you can know at that moment; a centred one is better for describing the past. A 12-month moving average removes a yearly season from monthly data.

### Absolute and relative change

Change is the difference with the previous period; percent change divides it by the previous value. A rise from 2 to 4 and from 200 to 202 are both +2, but +100 % and +1 %. Percent change is meaningless when the previous value is 0 or changes sign.

### Year-on-year change for seasonal data

For monthly or quarterly data, compare with the same period a year earlier (a lag of 12 or 4), so the season does not look like a trend: December sales against November always rise.

## Worked example

Group x has 10 (2019), 20 (2020), 30 (2021) and 40 (2022). Running total: 10, 30, 60, 100. Moving average over 2: –, 15, 25, 35. Percent change: –, 100, 50, 33.3. Lag 1: –, 10, 20, 30.

## How to read the output

One new column, named *into* or function_column; empty where the window is not full (the first rows of a moving average or lag).

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Running totals, previous values and moving averages need the order, so it sorts the rows per group. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Missing periods are not filled in: a lag of 1 then compares with an older period. Complete the series first.
- Sort order on text periods is alphabetical; use a number or a date column.

## References

- Hyndman, R. J., & Athanasopoulos, G. (2021). *Forecasting: Principles and Practice* (3rd ed.). OTexts. Chapter 3.
- ISO/IEC 9075 (SQL), window functions.
