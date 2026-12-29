<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Pivot to columns

*Module `data.pivot`. Long to wide: one column per value of a key.*

## What this step does

It groups the rows by the **row** columns and makes one new column for every value of the **key** column, holding the **values** of that group and key. When a group has a key more than once, the values are combined (**sum** by default; mean, count, min, max or first). A combination that does not occur is missing (0 for count). New columns are sorted by key value.

## The theory

### Long versus wide format

**Long** data have one row per observation: region, year, value. **Wide** data have one row per unit and one column per measurement: region, 2023, 2024. Long is what statistics and charts want (Wickham, 2014); wide is what people read in a report and what a spreadsheet shows. Pivoting goes from long to wide; *Unpivot to rows* goes back.

### Pivoting needs an aggregation when keys repeat

If region S has two rows for 2023, the single cell "S, 2023" must hold one number: their sum, their mean, or how many there are. Choose the function that answers your question; the wrong one is silent (a sum of percentages means nothing).

### The column explosion problem

Every distinct key value becomes a column. A key of person numbers gives a million columns. The step stops at *max columns* (default 200); filter or recode the key first.

### A pivot table with totals and shares

A spreadsheet pivot table shows several numbers per key at once, with totals. Give **measures** (for example the sum of the amount and the number of orders): each key value then gets one column per measure, named *2024_sum_amount*, *2024_count*. **Row totals** add a Total column per measure and **column totals** a last Total row. A total is computed over all the rows it covers, not by adding the cells, so the total of a mean is the mean of all those rows, not a sum of means. **Subtotals** add a row after each value of the first row column, such as a subtotal per region above its cities. **Percent** turns sums and counts into shares between 0 and 1 of the row total (how a region's amount is spread over the years), the column total (which region has the largest part of a year) or the grand total. A share of a mean has no meaning, so percent works on sums and counts only.

## Worked example

Rows (N, 2023, 1), (N, 2024, 2), (S, 2023, 3), (S, 2023, 4), (S, 2024, missing), pivoted with rows *region*, key *year*, values *v*: N gives 1 and 2; S gives 3 + 4 = 7 for 2023 and missing for 2024 (no value to add). With mean, S 2023 is 3.5; with count, S has 2 and 1.

## How to read the output

One row per combination of the row columns, in the order they first appear, then one column per key value.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Only the result is kept: one row per combination of the row columns. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- A key value that is also the name of a row column cannot become a column.
- Missing values in the key become a column called (missing).

## References

- Wickham, H. (2014). Tidy data. *Journal of Statistical Software*, 59(10), 1–23.
