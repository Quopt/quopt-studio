<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Decompose time series

*Module `ts.decompose`. Trend, season and remainder by STL.*

## What this step does

It splits a series into three parts that add up to the original: a **trend** (the slow movement), a **seasonal** pattern that repeats every season (every 12 months, every 4 quarters) and the **remainder** (what is left). It also measures how strong the trend and the season are, from 0 (none) to 1 (strong).

## The theory

### Additive decomposition

value = trend + seasonal + remainder. When the seasonal swing grows with the level (a multiplicative pattern), decompose the logarithm of the series instead: then log value = trend + season + remainder.

### STL

STL (Seasonal and Trend decomposition using Loess, Cleveland et al. 1990) alternates two smoothers: it estimates the season by smoothing each month (or quarter) across the years, removes it, and smooths what is left into the trend; it repeats this until it settles. The season may change slowly over the years. With **robust** on, values far from the rest get less weight, so an outlier stays in the remainder instead of bending trend and season.

### Strength

Wang, Smith & Hyndman (2006): strength of trend F_T = max(0, 1 − Var(R)/Var(T + R)) and strength of season F_S = max(0, 1 − Var(R)/Var(S + R)). Near 1, the component dominates the remainder.

## Worked example

Six years of monthly values that rise by 0.5 a month and swing ±10 with the seasons, plus noise with standard deviation 1.5: the trend comes out as a straight rising line, the seasonal component as the same wave each year with an amplitude of about 10, and the remainder as noise around 0. Both strengths are above 0.9. A series of pure noise has a seasonal strength well below 0.5.

## How to read the output

- *components*: per period the original value and the three parts; a chart of the four lines is the usual picture.
- The seasonal component of a month says how much that month lies above or below the trend; the series minus the seasonal component is the **seasonally adjusted** series.
- *strength*: a seasonal strength below about 0.3 means there is little season worth adjusting for.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- STL needs more than two full seasons.
- This is not the official seasonal adjustment of statistical offices (X-13ARIMA-SEATS, JDemetra+): figures can differ, especially at the ends of the series.
- The ends are uncertain: a new value can still change the last months' trend.
- Trading-day and holiday effects (Easter moving between March and April) are not modelled.

## References

- Cleveland, R. B., Cleveland, W. S., McRae, J. E., & Terpenning, I. (1990). STL: A seasonal-trend decomposition procedure based on loess. *Journal of Official Statistics*, 6(1), 3–73.
- Wang, X., Smith, K. A., & Hyndman, R. J. (2006). Characteristic-based clustering for time series data. *Data Mining and Knowledge Discovery*, 13(3), 335–364.
- Hyndman, R. J., & Athanasopoulos, G. (2021). *Forecasting: principles and practice* (3rd ed.), ch. 3. OTexts.
