<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Read CSV

*Module `io.csv_source`. Reads a text file with values separated by commas (or semicolons, tabs or bars) in blocks, so files larger than memory work.*

## What this step does

It reads the file named by the dataset in blocks of a few megabytes. The column types (number or text) are inferred from the first block. Empty fields and the values you list as *missing values* become missing. With *columns* you read only some columns.

## The theory

### What a CSV file is

CSV ("comma-separated values") is the simplest table format: one line per row, values separated by a delimiter, usually a first line with column names. It is readable by every program, which is why statistical offices publish in it. It is also loose: there is no standard for the delimiter (the Netherlands often uses `;` because `,` is the decimal mark), for quotes, for dates or for missing values.

### Types are guessed

A CSV file stores only text. "42" could be a number or a code (postal codes, municipality codes "0344" where the leading zero matters). This step guesses from the first block: a column with only numbers there becomes a number column. A column that is empty in the first block becomes text. Check the types in the step pane after reading.

### Missing-value codes

Many sources write a special number when a value is unknown or kept secret. CBS, for example, uses codes such as −99995 and −99997 in some of its files; the table description says which codes mean what. Unless you list them under *missing values*, they are treated as real numbers and every mean is wrong. This is the single most important setting of this step for official statistics.

### Reading in blocks

The file is read a block at a time and every later step works on blocks too (streaming). Memory use stays small however large the file is.

## Worked example

```
gemeente;inwoners;inkomen
Utrecht;361000;33.9
Vlieland;1150;-99997
```

With delimiter `;` and missing values `[-99997]`, *inkomen* is a number column with one missing value. Without the missing-value setting, the mean income of these two would be about −49 982: a nonsense number that looks like a number.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Texts of very different lengths take no more room than their own length. There is no limit on the number of rows, and the step never takes a sample by itself. Steps after it read in blocks too; the information of a step says so when it is different.

## Pitfalls

- Wrong delimiter: everything ends up in one column.
- Decimal comma: "33,9" with delimiter `;` stays text; convert it later or ask the source for a decimal point.
- Leading zeros in codes are lost when a code column is read as a number.

## References

- Shafranovich, Y. (2005). RFC 4180: Common format and MIME type for CSV files.
- The description that comes with each CBS table, for its missing-value codes.
