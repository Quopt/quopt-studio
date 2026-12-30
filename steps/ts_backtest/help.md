<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Compare forecasts

*Module `ts.backtest`. Rolling-origin evaluation: which forecast method would have done best on this series?*

## What this step does

It pretends to stand at several moments in the past, forecasts from there with each method, and compares the forecasts with what actually happened. Per method it reports the average errors and how often the actual value fell inside the prediction interval, and ranks the methods.

## The theory

### Rolling origin

A model always fits its own past well; the honest test is data it has not seen. With origins at the last *folds* points, each method is fitted on the data up to the origin and forecasts *horizon* periods (Tashman 2000). This is cross-validation for time series: the order of time is kept, the future is never used to forecast the past.

### Error measures

With e = forecast − actual:

- **MAE**: mean |e|, in the unit of the series.
- **RMSE**: √(mean e²); punishes large errors more.
- **MAPE**: mean |e/actual| × 100 %; undefined at zero and unfair to low values.
- **MASE**: MAE divided by the in-sample one-step error of the naive (or seasonal naive) method on the first training set (Hyndman & Koehler 2006). Below 1: better than the naive benchmark on average; comparable across series.
- **coverage**: the share of actual values inside the interval; for 95 % intervals it should be near 0.95.

### Why the simple method often wins

Complex models fit noise in the past and pay for it in the future. In the large M forecasting competitions simple methods and combinations held their own against complex ones (Makridakis et al. 2020).

## Worked example

A perfect line 1, 3, 5 … with five origins and a horizon of 2: the drift method is exact (MAE 0, rank 1). Naive is 2 off one step ahead and 4 off two steps ahead: MAE 3. The naive in-sample error is 2, so naive's MASE is 3/2 = 1.5.

## How to read the output

- *accuracy*: lowest MASE ranks first. A difference of a few per cent between methods is usually noise; look at coverage too.
- *errors*: each forecast with its origin and the step ahead; a chart of errors by step shows how fast accuracy falls with the horizon.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- Few origins give unstable rankings; use at least 5 to 10.
- The evaluation is only as good as the past is like the future.
- A method that fails to fit at an origin is left out there; `n` then counts fewer forecasts.

## References

- Tashman, L. J. (2000). Out-of-sample tests of forecasting accuracy: an analysis and review. *International Journal of Forecasting*, 16(4), 437–450.
- Hyndman, R. J., & Koehler, A. B. (2006). Another look at measures of forecast accuracy. *International Journal of Forecasting*, 22(4), 679–688.
- Makridakis, S., Spiliotis, E., & Assimakopoulos, V. (2020). The M4 Competition: 100,000 time series and 61 forecasting methods. *International Journal of Forecasting*, 36(1), 54–74.
- Hyndman, R. J., & Athanasopoulos, G. (2021). *Forecasting: principles and practice* (3rd ed.), §5.8–5.10. OTexts.
