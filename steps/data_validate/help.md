<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Check data quality

*Module `data.validate`. Rules per column, an issues table, and a stop when it matters.*

## What this step does

It checks the rules you set, one per row: a column must be **not_empty**, in a **range** (0-120), **unique**, one of a list (**in_list**), match a **pattern**, or be a **number**. The table passes through unchanged; *issues* lists every row that breaks a rule, *summary* counts them per rule. With *on failure* **stop**, the pipeline stops with a red ! that names the first broken rule.

## The theory

### Data quality dimensions

Common dimensions: **completeness** (are values missing?), **validity** (do values fit the rules: an age of 150?), **uniqueness** (does a person occur twice?), **consistency** (does the same fact agree across tables?) and **timeliness** (is the data recent enough?). Statistics offices report on these in their quality frameworks.

### Validation as part of a pipeline

Checks written once run on every new delivery of the data. A stop rule protects the results: a model never quietly runs on a file with duplicate keys. A warn rule records issues without blocking.

### How to report issues

List the row, the value and what is wrong, so whoever delivers the data can fix it at the source. Count issues per rule over time to see whether quality improves.

## Worked example

Rules: id unique, age 0-120, age not empty, sex in f, m. On four rows with ids 1, 2, 2, 4, ages 30, 150, empty and 40, and sexes f, m, x, f: each rule is broken once. Row 3's id "also in row 2", age 150 "is outside 0-120", row 3's age "is empty" and "x" "is not in the list".

## How to read the output

*data*: the input. *issues*: rule number, the check, column, row number, value and problem. *summary*: per rule the rows checked and broken.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. The rule *unique* must remember every value it has seen. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run.

## Pitfalls

- An empty value only breaks not_empty and number; add not_empty when a value is required.
- A pattern must match the whole value: `\d{4}` does not accept "1234 AB".

## References

- Eurostat (2019). *Quality Assurance Framework of the European Statistical System*, version 2.0.
- van der Loo, M., & de Jonge, E. (2018). *Statistical Data Cleaning with Applications in R*. Wiley.
