<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Unpivot to rows

*Module `data.unpivot`. Wide to long: many columns become key–value rows.*

## What this step does

The **kept** columns stay as they are. Every other column (or the ones you list) becomes rows: a **key** column holds the old column name and a **value** column its value. A table with region, 2023 and 2024 becomes region, year, value with two rows per region. The step streams, so it works on tables of any size.

## The theory

### Why most statistics and charts want long data

A chart of a value over the years needs a year column, not one column per year; a regression needs one row per observation. Tables published by statistical offices and kept in Excel are often wide, because they are made to be read. Unpivoting turns them into data (Wickham, 2014).

### Years as columns in CBS and Excel tables

A header such as "2023" becomes text in the key column. Use *Change column types* to make it a number before you compute with it or draw it on a time axis.

### Reversing a pivot

Unpivot followed by *Pivot to columns* (with the same keys) gives the original table back, except that missing cells may become missing rows; *drop missing* leaves those out.

## Worked example

Region N with 2023 = 1 and 2024 = 2, and S with 2023 = 7 and 2024 missing, unpivoted with *keep* region, key name year and value name v: (N, "2023", 1), (N, "2024", 2), (S, "2023", 7), (S, "2024", missing). With drop missing, the last row goes.

## How to read the output

The kept columns, then the key and the value. Rows: for each input row, one per unpivoted column, in column order. When the unpivoted columns mix numbers and text, the value column is text.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- Unpivoting columns of different meanings (income and age) mixes them in one value column.
- The key column is text, also when the headers look like numbers.

## References

- Wickham, H. (2014). Tidy data. *Journal of Statistical Software*, 59(10), 1–23.
