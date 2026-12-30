<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Compare two tables

*Module `data.compare`. What was added, removed or changed between two versions.*

## What this step does

It matches the rows of *left* (the old version) and *right* (the new version) on the *key* and reports every row **added**, **removed** and every value **changed**, with the old and new value and, for numbers, the difference. Numbers within the *tolerance* count as equal. *summary* counts the rows.

## The theory

### Diffing data

Text files are compared line by line; tables are compared row by row, which needs to know which row in the new table corresponds to which in the old one. That is what the key is for.

### Keys

A key identifies one row: a municipality code, a person id, or a combination (region and year). A key that occurs twice makes the match ambiguous, so the step stops and says which key.

### Tolerance for floating point

Computers store most decimal numbers approximately: 0.1 + 0.2 is 0.30000000000000004. Two results that should be equal can differ in the 15th digit. A tolerance (0.001, or half the last digit you publish) keeps such noise out of the report.

### Using comparisons to audit a change

Compare the result of the model before and after a change in its data or steps: every difference should be explainable by the change. The same works for a scenario against the base, or for a new delivery of a data file against the last.

## Worked example

Old: a 1.0, b 2.0, c 3.0. New: a 1.0005, b 2.5, d 4.0. With tolerance 0.001: c removed, d added, b changed (+0.5); a unchanged.

## How to read the output

*changes*: the key, status, the column that changed, the left and right value (as text) and the numeric difference. *summary*: rows in each table, added, removed, changed and unchanged.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It lines up the two tables by sorting them on the key. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Compare like with like: a column that was renamed shows as all changed or not compared at all.
- With many changes, filter *changes* on a column before reading.

## References

- Hunt, J. W., & McIlroy, M. D. (1976). An algorithm for differential file comparison. *Bell Laboratories CSTR*, 41.
- Goldberg, D. (1991). What every computer scientist should know about floating-point arithmetic. *ACM Computing Surveys*, 23(1), 5–48.
