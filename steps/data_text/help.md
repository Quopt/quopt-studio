<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Clean text

*Module `data.text`. Trim, change case, replace, extract, split, normalise postcodes.*

## What this step does

One operation on a text column: **trim** (spaces at the ends and double spaces), **lower**, **upper**, **title** case, **remove_accents**, **replace** a text or pattern, **extract** the part that matches a pattern, **split** into several columns at a separator, **postcode** (a Dutch postcode as 1234 AB) or **length**. The result replaces the column, or goes into a new one (*into*).

## The theory

### Strings

Text is a string of characters. Two strings that look the same can differ: a trailing space, a non-breaking space, "Den Haag" against "den haag". Joins and counts treat them as different values, so clean before you combine.

### Regular expressions in ten examples

A regular expression is a small pattern language. `\d` is a digit, `\d+` one or more; `[A-Z]{2}` two capital letters; `^` and `$` the start and end; `( )` a group whose content *extract* returns; `.` any character; `\s` a space; `?` makes the previous part optional; `|` means or; `[^,]+` everything up to a comma. So `(\d{4})\s?([A-Z]{2})` finds a Dutch postcode with or without the space.

### Unicode and accents

Unicode writes é either as one character or as e plus an accent mark. Removing accents (Zoë becomes Zoe) makes names easier to match, but changes them; keep the original for display.

### Normalising names and postcodes

Dutch postcodes are four digits (not starting with 0) and two letters (never SA, SD or SS). Written as 1234 AB they join with CBS's postcode tables. Names are harder: change case and trim, but do not guess spellings.

## Worked example

"  Den  Haag " trimmed is "Den Haag"; "Zoë" without accents is "Zoe"; "1234ab" as postcode is "1234 AB"; extracting `(\d+)` from "abc-12-x" gives "12"; splitting it at "-" into three columns gives "abc", "12" and "x".

## How to read the output

The changed column, or the new column(s): split makes column_1, column_2 … A value without a match is empty.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- With regex off, find is literal text: a dot is a dot. With regex on, escape special characters (`\.`).
- Title case breaks names such as "van der Berg" and "McDonald".

## References

- Friedl, J. E. F. (2006). *Mastering Regular Expressions* (3rd ed.). O'Reilly.
- The Unicode Consortium. *Unicode Standard Annex #15: Unicode Normalization Forms*.
- PostNL. *Postcode format* (four digits and two letters).
