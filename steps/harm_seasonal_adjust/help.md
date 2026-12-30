<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Adjust for season (approximation)

## What this step does
Removes the regular pattern within the year from a monthly or quarterly series, so it can be compared with a source that publishes seasonally adjusted figures. Statistical offices use X-13ARIMA-SEATS or TRAMO-SEATS with calendar and outlier corrections; those do not run in the browser. This step uses STL, and its output says it is an approximation.

## The theory
STL (Cleveland et al. 1990) splits the series into trend, seasonal and remainder by repeated local regression (loess): y = trend + season + remainder. The adjusted series is y − season. With a multiplicative season (the swing grows with the level) the step works on logarithms: y = trend × season × remainder. The seasonal window sets how fast the season may change (larger: steadier); robust fitting keeps outliers out of the season. Give the office's own adjusted series in `official` and the step reports how close the approximation is.

## Worked example
Eurostat's monthly unemployment rate for the Netherlands (not adjusted, 2015 to 2026): STL's adjusted series lies on average 0.07 points from Eurostat's own adjusted series, at most 0.25 points, with no systematic difference.

## How to read the output
- **data**: the input plus `_sa` (adjusted), `_trend`, `_seasonal` and `_remainder`.
- **summary**: period, window, model and the method note.
- **comparison**: with an official series, the mean and largest absolute difference, the mean difference and how well the month-to-month changes agree.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls
- STL needs at least two full seasons plus one value, without gaps.
- At the ends of the series the season is less certain; the last months can change when new data arrive (as with the offices' own adjustment).
- STL does not correct for working days, Easter or leap years.
- Do not adjust a series that the office already adjusted.

## References
- Cleveland, R. B., Cleveland, W. S., McRae, J. E. & Terpenning, I. (1990). STL: a seasonal-trend decomposition procedure based on loess. *Journal of Official Statistics*, 6(1), 3–73.
- Eurostat (2015). *ESS guidelines on seasonal adjustment*.
- U.S. Census Bureau (2017). *X-13ARIMA-SEATS Reference Manual*.

*Module `harm.seasonal_adjust`.*
