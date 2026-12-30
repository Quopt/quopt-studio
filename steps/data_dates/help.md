<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Work with dates

*Module `data.dates`. Take dates and period codes apart.*

## What this step does

It reads each value of a column as a day or a period and adds the *parts* you ask for: year, quarter, month, ISO week and ISO year, day, weekday (1 = Monday), the first date of the period, and the kind of period. It reads ISO dates (2024-03-15), day-month-year (15-03-2024), month-day-year, Excel serial numbers and the period codes of CBS (2024JJ00, 2024KW02, 2024MM11) and SDMX (2024, 2024-Q3, 2024-07, 2024-W05). *difference to* adds the number of days to another date column.

## The theory

### Calendars and periods

A date is a day; a period is a stretch of days: a month, quarter or year. Statistics often come per period, and joining a monthly table to a quarterly one needs the quarter of each month.

### ISO weeks

ISO 8601 weeks start on Monday; week 1 is the week with the first Thursday of the year. So 30 December 2024 belongs to week 1 of 2025, and the ISO year can differ from the calendar year around New Year. Weekday 1 is Monday, 7 Sunday.

### Fiscal years

Many organisations have a fiscal year that does not start in January (the UK government in April). Compute it from the year and month with *Compute column*.

### CBS and SDMX period codes

CBS StatLine writes 2024JJ00 for a year, 2024KW01 for the first quarter and 2024MM03 for March. SDMX (Eurostat, OECD, ECB) writes 2024, 2024-Q1, 2024-03 and 2024-W05. This step reads both, so tables from different sources can be joined on year and quarter.

### Time zones and daylight saving

A date without a time has no time zone. Timestamps are cut to their date as written; convert them to one time zone first when the hour matters, because around midnight the date can differ between zones.

## Worked example

"2024-03-15" gives year 2024, quarter 1, month 3, ISO week 11, weekday 5 (Friday); "2024KW02" gives year 2024, quarter 2 and date 2024-04-01; "2024-W05" starts on 2024-01-29. Against a date column holding 2024-03-20, the difference is 5 days. The Excel serial number 45366 is 2024-03-15.

## How to read the output

New columns named prefix + part (by default column_year, column_month …); a part that a period does not have (the month of a year) is empty, as is everything for a value that does not read as a date.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- 03-04-2024 is 3 April in the Netherlands and 4 March in the United States: set the format.
- Excel's day numbers start in 1900 with a known leap-year bug; serial numbers above 60 are read correctly.

## References

- ISO 8601-1:2019. *Date and time — Representations for information interchange*.
- SDMX (2021). *SDMX Content-Oriented Guidelines: time formats*.
- CBS. *StatLine open data: period codes*. Statistics Netherlands.
