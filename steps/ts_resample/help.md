<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Change time frequency

*Module `ts.resample`. Days, months or quarters to longer periods, with the right aggregation.*

## What this step does

It turns a series into a longer period: days into weeks, months, quarters or years; months into quarters or years; quarters into years. Every value column is aggregated per new period with one function. Optionally, periods without any data between the first and the last get a row, filled with zero, the previous value or a straight line.

## The theory

### Flows, stocks and rates

How to aggregate depends on what the number is:

- a **flow** happens during the period (sales, births, rainfall): **sum** the months into the quarter;
- a **stock** is a level at a moment (population, stock on hand, a balance): take the **last** value of the period (or the first, by convention);
- a **rate or price** (unemployment rate, average price): take the **mean**, ideally weighted.

Summing a stock or averaging a flow gives numbers that look plausible and are wrong.

### Calendars

Weeks start on Monday (ISO 8601) and are labelled with that Monday's date. Quarters run January–March and so on.

### Filling gaps

*zero* suits flows where no row means nothing happened; *previous* suits stocks (the level stays until it changes); *linear* draws a straight line between the neighbours, an interpolation that invents values: mark it in a report.

## Worked example

Monthly sales 1, 2, 3 (January–March) and 4, 5, 6 (April–June) with function sum become 2024Q1 = 6 and 2024Q2 = 15. A stock measured monthly 0 … 23 over 2023–2024 with function last becomes 2023 = 11 and 2024 = 23. Two quarterly values, 2 in 2020Q1 and 6 in 2022Q3, resampled to years with mean and fill linear give 2020 = 2, 2021 = 4 (filled), 2022 = 6.

## How to read the output

- One row per new period, labelled 2024, 2024Q1, 2024-03 or (for weeks) the Monday's date.
- `rows` counts the input rows in the period: a period with fewer rows than usual (a quarter with two months of data) is incomplete, and its sum is too low.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps the totals per group and period. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- An incomplete first or last period: drop it or mark it.
- Going to a shorter period (years to months) invents detail and is not offered.
- Weekly figures do not add up to months: weeks cross month borders.

## References

- Eurostat (2018). *Handbook on quarterly national accounts*, ch. 5 (temporal disaggregation and aggregation). Publications Office of the EU.
- ISO 8601-1:2019. *Date and time — Representations for information interchange*.
