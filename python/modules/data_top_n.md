<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Keep top rows per group

*Module `data.top_n`. The n largest or smallest rows, per group.*

## What this step does

It keeps the *n* rows with the largest (or smallest) value of *order by*, per group if you like, and adds their *place*. With *ties* **keep_all**, rows tied with the last place are kept too; with **first**, exactly n rows remain.

## The theory

### Top-n queries

"The three largest municipalities per province" or "the ten products with the most returns" are top-n questions: sort within each group and keep the first n. In SQL it is a window function (ROW_NUMBER or RANK) followed by a filter.

### Ties

When the third and fourth place have the same value, "the top 3" is ambiguous. Keeping all tied rows is fair but gives more than n; keeping the first n by row order is arbitrary. Say which you did.

### Top-n versus percentiles

A top 10 is a fixed number of rows; the top 10 % grows with the group. For comparisons between groups of different size, percentiles (*Rank values*) are fairer.

## Worked example

Province x has municipalities a (5), b (9), c (7) and d (7); y has e (1). Top 2 per province: b (place 1) and c (place 2) in x, e in y. With keep_all, d is kept as well, also in place 2.

## How to read the output

The kept rows, per group from first to last place, with a column place; groups in the order they first appear.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. It sorts the rows. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run.

## Pitfalls

- Rows with a missing value in order by are never kept.
- A top-n of a sample says little about the population.

## References

- Carey, M. J., & Kossmann, D. (1997). On saying "enough already!" in SQL. *Proceedings of ACM SIGMOD*, 219–230.
