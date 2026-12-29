<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Take first rows

*Module `data.head`. Keeps the first n rows of a table, in the order they are stored, and counts all rows.*

## What this step does

It passes on the first *n* rows (default 20, at most 1000) and counts every row it sees, so you get a peek and the size in one go.

## The theory

### Looking before analysing

The first rows show what the data really look like: column names, how numbers are written, whether a "date" is a date or text, which codes appear. Many problems are visible at a glance here and invisible in a summary.

### The first rows are not a sample

Files are often sorted: by region, by date, by size. The first 20 rows may all be from one province or one year. Use them to see the *shape* of the data, never to estimate anything about the whole. For estimates you need a **random sample**, in which every row has the same chance to be chosen; the step *Sample rows* does that (in the next set of steps).

## Worked example

A CBS file of 3.7 million grid squares sorted by coordinate: the first 20 rows are all from the south-west corner of the country, many of them sea or empty land with missing values. The peek tells you the columns and the missing-value codes; it says nothing about the average house value in the Netherlands.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps only the rows you asked for.

## Pitfalls

- Do not compute statistics on the first rows.
- The order is the file's order; a different file or a sort before this step gives different rows.

## References

- Tukey, J. W. (1977). *Exploratory Data Analysis*. Addison-Wesley. On looking at data before modelling it.
