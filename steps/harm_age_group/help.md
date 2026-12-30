<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Combine age groups

## What this step does
Makes the age groups of two sources the same when one of them has a finer breakdown: for example 15–24 and 25–74 combined into 15–74. Counts are added; rates are rebuilt from their counts and denominators, because rates cannot be added or averaged without weights.

## The theory
For a target group G made of classes c:

count_G = Σ count_c, denominator_G = Σ denominator_c, rate_G = count_G ÷ denominator_G × 100.

When the data have a rate instead of a denominator, the denominator of each class is derived as count ÷ (rate ÷ 100). A target that needs a class the data do not have is reported in **issues**; the step never builds it from the classes it does have.

## Worked example
Eurostat's unemployed and unemployment rates for the Netherlands, 15–24 and 25–74, combined into 15–74: the unemployed add up to the published 15–74 figure (within the rounding to thousands) and the rebuilt rate matches the published 15–74 rate within 0.15 points in every year. Asking for 15–64 from the same data reports that the class 25–64 is missing.

## How to read the output
- **data**: per target group (and per kept column, such as year) the summed count, the denominator, the rate and the classes used.
- **issues**: target groups that could not be built and why.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls
- This is only a correction when the source has the breakdown; you cannot turn 15–74 into 15–64 without it. Then the relation stays Approximate.
- Rounded rates make derived denominators slightly inaccurate; prefer a denominator column when the source has one.
- The classes must not overlap.

## References
- ILO (2013). *Resolution concerning statistics of work, employment and labour underutilization*, 19th ICLS.
- Eurostat (2024). *EU Labour Force Survey: methodology* (age groups in `une_rt_a`).
- ADR-0036, Compare and harmonise statistics (Quopt Studio).

*Module `harm.age_group`.*
