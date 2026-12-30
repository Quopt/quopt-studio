<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Select and rename columns

*Module `data.select`. Keeps the columns you need, under names a reader understands, in the order you want.*

## What this step does

You list columns, one row each. A listed column is kept (or dropped, when you untick *keep*) and can get a new name. Listed columns come first, in the order of your list. The columns you did not list follow unchanged when *others* is `keep`, or disappear when it is `drop`. The rows and the values do not change.

## The theory

### Tidy data: one variable per column

Hadley Wickham described **tidy data** in 2014: every column is one variable, every row is one observation, and every table is one kind of observation. Most steps in this tool assume that shape. Selecting columns is the first, simplest step towards it: drop what is not a variable of your question (internal codes, notes, duplicate columns), and keep what is.

### Names are documentation

A column called `GemiddeldInkomen_3` tells a reader little; `Mean income (thousand euro)` tells them the measure and the unit. Good names:

- say **what** was measured and, for numbers, **in which unit**;
- are unique in the table (this step refuses two columns with the same name);
- stay stable: later steps refer to columns by name, so rename once, early, and use the new name everywhere after.

Short technical names (`income_k`) are handy inside a pipeline. Readable names with spaces are best in the last step before a chart or an export. Both are allowed; in *Compute column* a name with spaces goes in backticks: `` `Mean income` ``.

### Why dropping early speeds everything up

This tool works on columns: each column is one array in memory. A step that reads ten columns does ten times the work of one that reads one. With Parquet files the effect starts at the source, because a columnar file lets the reader skip the columns nobody asks for. So drop unneeded columns near the start of a pipeline, not at the end.

### Order helps the reader

People read a table from left to right. Put the columns that identify a row first (region, year), then the measures, the most important first. That is also the order a chart and an export will use.

## Worked example

A table with the columns `name, region, income, w`. The list

| column | keep | rename |
|---|---|---|
| income | ✓ | inc |
| w | ✗ | |

with *others* `keep` gives the columns `inc, name, region`: income first under its new name, `w` gone, the rest in their original order. With *others* `drop` and the list `region, name` you get exactly `region, name`.

## How to read the result

The step pane shows the output columns. Check that every later step still finds the names it uses: a rename here makes an old name disappear, and a later step that uses it gets a red **!**.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- Renaming a column that a later step uses breaks that step until you change the name there too.
- Dropping a column you later need for a filter or a group: select at the end what the *reader* needs, and at the start only drop what *nothing* needs.
- Two columns cannot get the same name; the step tells you which name clashes.

## References

- Wickham, H. (2014). Tidy data. *Journal of Statistical Software* 59(10).
- Abadi, D., Boncz, P., Harizopoulos, S., Idreos, S. and Madden, S. (2013). The design and implementation of modern column-oriented database systems. *Foundations and Trends in Databases* 5(3).
