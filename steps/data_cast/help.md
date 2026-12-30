<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Change column types

*Module `data.cast`. Converts text to numbers or dates, and back to text.*

## What this step does

It converts the columns you name to **numbers**, **text** or **dates**. Numbers written with a decimal comma ("1.234,5") or a decimal point ("1,234.5") are read by choosing the decimal sign. Dates are read with a format you give (%d-%m-%Y for 31-01-2024) and written as ISO 8601 (2024-01-31). A value that cannot be converted becomes missing, or stops the run with the row and the value.

## The theory

### Data types

A computer stores **integers**, **floating point** numbers, **text**, **dates** and **booleans** (true or false) differently. Quopt Studio keeps two kinds of columns: numbers and text; a date is text in ISO 8601 form, which sorts and compares correctly ("2024-01-31" < "2024-02-01"). A number stored as text cannot be summed, and a code stored as a number loses its leading zeros (postcode 0123 becomes 123): choose the type by what you will do with the column.

### Floating point

Numbers with decimals are stored in binary, in which 0.1 has no exact form, just as 1/3 has none in decimals. So 0.1 + 0.2 gives 0.30000000000000004, not 0.3 (Goldberg, 1991). For statistics this is harmless; when you compare, round first, and never test a computed decimal for exact equality.

### Date formats and ISO 8601

"01-02-2024" is 1 February in Europe and January 2 in the United States. ISO 8601 writes the largest unit first, year-month-day, and is the same everywhere. The format codes: %d day, %m month, %Y four-digit year, %y two-digit year, %H hour, %M minute. A date that does not exist (31 February) is a failure, not a guess.

### Time zones

A date without a time has no time zone. When times matter, store them in UTC and convert only for display; a local time jumps an hour twice a year.

## Worked example

With decimal sign ",": "1.234,5" becomes 1234.5, "12" becomes 12, "" stays missing and "abc" becomes missing (or stops the run with "row 4: 'abc' cannot become a number"). With the format %d-%m-%Y, "29-02-2024" becomes 2024-02-29 (2024 is a leap year) and "31-02-2024" becomes missing.

## How to read the output

The same table with the converted columns. Count the missing values before and after (the Data page shows them): every new gap is a value that did not convert.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- With the wrong decimal sign "1.234" becomes 1.234 instead of 1234. Look at the result.
- Converting to text and back keeps the value; converting a code to a number loses leading zeros.
- Choose *error* while you build a pipeline, so a surprise stops the run; *missing* when the bad values are known.

## References

- ISO 8601-1:2019. *Date and time — Representations for information interchange*. International Organization for Standardization.
- Goldberg, D. (1991). What every computer scientist should know about floating-point arithmetic. *ACM Computing Surveys*, 23(1), 5–48.
