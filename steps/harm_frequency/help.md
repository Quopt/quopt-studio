<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Change frequency for comparison

## What this step does
Brings two series to the same frequency, in either direction. To a coarser frequency (months to quarters or years) it aggregates; to a finer one (years to quarters or months) it disaggregates by the Denton method, so the fine series adds up (or averages) to the coarse figures exactly.

## The theory
**Aggregation**: sum for flows (births, exports), mean for rates and averages (unemployment rate, prices), last or first for stocks (population on a date). A coarse period is only filled when all its parts are present; otherwise it is left out and listed, unless you allow incomplete periods (they are then flagged).

**Disaggregation** (Denton 1971, in Cholette's proportional form; IMF *Quarterly National Accounts Manual*, chapter 6): find the fine series x that

minimises Σ (x_t / i_t − x_{t−1} / i_{t−1})² subject to the sum (or mean) of x over each coarse period = the coarse figure,

with i an indicator: a related series at the fine frequency (for example the monthly rate of another source, or the not seasonally adjusted series). The result follows the indicator's movements and meets the coarse figures exactly. Without an indicator the step takes the smoothest path (the smallest squared changes). It solves one linear system per group.

## Worked example
- Months to years: the yearly mean of Eurostat's monthly unemployment rate for the Netherlands matches the published yearly figure within 0.05 points (2015–2025).
- Years to months: Eurostat's yearly rate disaggregated with the monthly seasonally adjusted series as indicator averages exactly to each year's figure and stays within 0.35 points of the published months.

## How to read the output
- **data**: one row per new period (per group), with the number of parts and a note (*incomplete* or *disaggregated*).
- **log**: the mode, and the periods left out.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls
- Choose the method by what the number is: summing rates or averaging flows gives nonsense.
- Disaggregated values are estimates, not observations; label them as such in a report.
- The indicator must cover every fine period and, for the proportional method, be positive.
- The periods must be consecutive; fill gaps first.

## References
- Denton, F. T. (1971). Adjustment of monthly or quarterly series to annual totals: an approach based on quadratic minimization. *Journal of the American Statistical Association*, 66(333), 99–102.
- Cholette, P. A. (1984). Adjusting sub-annual series to yearly benchmarks. *Survey Methodology*, 10(1), 35–49.
- Bloem, A. M., Dippelsman, R. J. & Mæhle, N. Ø. (2001). *Quarterly National Accounts Manual*, chapter 6. IMF.
- Eurostat (2018). *ESS guidelines on temporal disaggregation, benchmarking and reconciliation*.

*Module `harm.frequency`.*
