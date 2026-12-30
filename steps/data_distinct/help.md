<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Remove duplicates

*Module `data.distinct`. Keeps one row per combination of key columns.*

## What this step does

It keeps one row for every combination of values in the **key** columns and drops the others. Without keys, all columns are the key, so only rows that are identical in every column go. You choose whether the **first** or the **last** row of each group stays; the kept rows keep their order. Missing values count as equal to each other.

## The theory

### Keys and uniqueness

A **key** is a set of columns that should identify a row: a person number, or person and year together. When a key is truly unique, the number of distinct key values equals the number of rows. Removing duplicates *on a key* says: one row per person; the other columns of the dropped rows are lost, so choose first or last with care (the last is often the most recent update).

### Exact versus near duplicates

This step finds **exact** duplicates: "Jansen" and "jansen " are different values. Near duplicates (typing errors, other spellings, a changed address) need record linkage, which compares how similar values are (Christen, 2012). Clean the values first (trim, one case) when you suspect them.

### Why duplicates appear after a join

When a join key is not unique on both sides, every match is made: a person with two addresses joined to three phone numbers gives six rows. Count the rows before and after every join; a jump means a key was not unique.

### Counting before and after

The run report shows the rows in and out of the step. The difference is the number of duplicates removed; write it down in your report.

## Worked example

Rows (a, 1), (b, 2), (a, 1), (a, 3), (missing, missing), (missing, missing). Without keys: (a, 1), (b, 2), (a, 3), (missing, missing): the exact copies go. With key *id* and keep first: (a, 1), (b, 2), (missing, missing). With keep last: (b, 2), (a, 3), (missing, missing).

## How to read the output

The input's columns, fewer rows. Compare the counts in the run report.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It remembers every different key. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Removing duplicates on too few key columns throws away real data.
- First and last follow the row order; sort first if "last" should mean "most recent".
- Near duplicates are not found; standardise the text first.

## References

- Christen, P. (2012). *Data Matching: Concepts and Techniques for Record Linkage, Entity Resolution, and Duplicate Detection*. Springer.
- Codd, E. F. (1970). A relational model of data for large shared data banks. *Communications of the ACM*, 13(6), 377–387. On keys.
