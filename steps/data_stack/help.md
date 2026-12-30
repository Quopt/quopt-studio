<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Stack tables

*Module `data.stack`. Appends the rows of two to five tables.*

## What this step does

It puts the rows of the second table (and a third, fourth, fifth) under those of the first. Columns are lined up **by name** (default): the result has every column of every table, and a table without a column gets missing values there. Or **by position**: the first column with the first, whatever the names; then all tables need as many columns. A column that holds numbers in one table and text in another becomes text. A **source column** says which table each row came from.

## The theory

### Union versus join

**Stacking** (a union) adds *rows*: the same kind of record from several places, such as this year's file under last year's. A **join** adds *columns*: other facts about the same records, matched on a key. Ask: are these more of the same rows, or more about the same rows?

### Aligning columns

By name is safest: a column that moved place still lands right. By position is for files whose headers differ but whose layout is the same (a column renamed between two years). Check the result: a misspelled header by name gives two half-empty columns instead of one.

### Differing types

When "2023" is a number in one file and text in another, the stacked column becomes text, so nothing is lost; convert it back with *Change column types*.

### Keeping track of where each row came from

After stacking, the origin is gone unless you keep it: add a source column ("2023", "2024", or a region name). Most analyses of stacked data group by it.

## Worked example

Table one has region, year and v with rows (N, 2023, 1) and (S, 2023, 2). Table two has year, region, v as text and an extra column, with one row (2024, N, "3", 9). By name, with the source column *from* labelled old and new: region, year, v, extra, from; rows (N, 2023, "1", missing, old), (S, 2023, "2", missing, old), (N, 2024, "3", 9, new). v became text because table two holds it as text.

## How to read the output

One table; rows of the first input first. The run report shows the rows in (all inputs) and out.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- Stacking tables of different kinds (persons and households) gives nonsense with no error.
- Duplicate rows across the inputs stay; *Remove duplicates* takes them out.

## References

- Wickham, H. (2014). Tidy data. *Journal of Statistical Software*, 59(10), 1–23.
