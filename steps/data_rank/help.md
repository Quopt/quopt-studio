<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Rank values

*Module `data.rank`. Ranks, percentiles and n-tiles, per group.*

## What this step does

It adds a rank column for a number column, per group if you like: **rank** (1 for the lowest, or the highest with descending; ties as you choose), **dense** (ties share a rank, no numbers skipped), **percent_rank** (from 0 to 1), **percentile** (the mid-point percentile rank, 0–100) or **ntile** (group number 1 to n: quartiles, quintiles, deciles).

## The theory

### Ranks and ties

Ranking orders the values 1, 2, 3 … When two values are equal they tie: SPSS gives both the mean of their ranks (2.5 and 2.5), sports give both the lowest (two silver medals, no bronze), and dense ranking gives both 2 and the next 3.

### Percentiles and percentile ranks

The percentile rank says what share of the values lies below a value. The mid-point definition counts half of the equal values: 100 × (below + equal / 2) / n. A pupil at percentile 80 scored higher than about 80 % of the group.

### Deciles and quintiles in income statistics

Income statistics sort households by income and split them into ten (deciles) or five (quintiles) equal groups. The ratio between the top and bottom quintile (S80/S20) is a measure of inequality used by Eurostat.

## Worked example

The values 10, 20, 20 and 40: rank 1, 2.5, 2.5, 4; dense 1, 2, 2, 3; percentile 12.5, 50, 50, 87.5. Descending with ties as min: 4, 2, 2, 1.

## How to read the output

One new column, named *into* or method_column. Missing values get no rank and do not count in n.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Ranking needs the order of the values, so it sorts them. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- n-tiles with many ties split equal values over two groups (as SQL NTILE does); percentile classes from *Group into bins* keep them together.
- Ranks per group are only comparable within the group.

## References

- Hyndman, R. J., & Fan, Y. (1996). Sample quantiles in statistical packages. *The American Statistician*, 50(4), 361–365.
- Eurostat. *Income quintile share ratio S80/S20* (indicator ilc_di11).
