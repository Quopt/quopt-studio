<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Change reference period

## What this step does
Corrects differences in the reference period between two sources: an index on another base year, a figure on a moment against a period average, or a label for the end of one period against the start of the next.

## The theory
- **Rebase**: index_new = value ÷ mean(value over the base period) × 100. The base can be one period (2015) or a range (2015-01 to 2015-12, the usual base for a monthly index). Rebasing a published index this way agrees with the office's own rebased series up to the rounding of the published index.
- **Average of adjacent moments**: a stock measured on 1 January becomes an average for the year as the mean of 1 January this year and 1 January next year. This is how Eurostat derives the average population from the population on 1 January.
- **Shift**: moves the period labels by a number of periods (the end of 2024 is the start of 2025).

## Worked example
Eurostat's yearly unemployment rate rebased to 2015 = 100: 2016 becomes 7.0 / 7.9 × 100 = 88.6. A population of 100 on 1 January 2020 and 110 on 1 January 2021 gives an average population of 105 for 2020.

## How to read the output
- **data**: the input plus the corrected column (or the shifted period labels).
- **log**: per group the change, the base value and how many periods it rests on; a note when the base period is incomplete.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls
- Rebasing a rate or a level is rarely meaningful for comparison; it is meant for indices.
- The last period has no next moment, so its average stays empty.
- A chain-linked index rebased to another year keeps its own growth rates but not additivity of its components.

## References
- ILO, IMF, OECD, Eurostat, UNECE & World Bank (2020). *Consumer Price Index Manual: Concepts and Methods*, chapter 9 (rebasing and chain linking). IMF.
- Eurostat (2023). *Demography: average population* (metadata of `demo_gind`).
- ADR-0036, Compare and harmonise statistics (Quopt Studio).

*Module `harm.reference_period`.*
