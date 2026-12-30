<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Forecast time series

*Module `ts.forecast`. Forecasts with prediction intervals: exponential smoothing, ARIMA and the benchmarks.*

## What this step does

It takes a series (one row per period, per group if you like) and forecasts the next periods. Each forecast comes with a prediction interval: the range the actual value will fall in with the chosen probability. The past and the forecast come out in one table (`kind` is *actual* or *forecast*), so a chart shows both. The table *fit* says per group which model was used.

## The theory

### Benchmarks first

Four simple methods are hard to beat and are the yardstick for anything cleverer (Hyndman & Athanasopoulos, ch. 5):

- **naive**: every forecast is the last value. Right for a random walk, such as many prices.
- **seasonal naive**: the value one season earlier (last January for next January).
- **drift**: the line from the first to the last value, extended.
- **mean**: the average of the past.

Their intervals follow from the spread σ of their one-step errors: naive σ√h, seasonal naive σ√(⌊(h−1)/m⌋+1), drift σ√(h(1+h/(T−1))), mean σ√(1+1/T), times 1.96 for 95 %.

### Exponential smoothing (ETS)

The forecast is a weighted average of the past with weights that fall off exponentially: recent values count more. Holt adds a trend, damped so it flattens out over the horizon (damped trends forecast better in practice, Gardner & McKenzie 1985); Holt-Winters adds a season. In the state-space form (ETS: Error, Trend, Season) every model has a likelihood, so models can be compared with AICc and intervals come from the model itself. **auto** fits ETS without trend, with trend and with a damped trend, each with and without an additive season when there are two full seasons, and takes the lowest AICc (Hyndman et al. 2002).

### ARIMA

ARIMA(1,1,1) models the period-to-period changes as depending on the previous change and the previous error, with a drift. It suits series where shocks carry on; it needs more data than ETS.

## Worked example

Five years of a count: 10, 12, 11, 15, 14. The naive forecast for the next three years is 14, 14, 14. The one-step changes are 2, −1, 4, −1, so σ = √((4+1+16+1)/4) = 2.35. The 95 % interval one year ahead is 14 ± 1.96 × 2.35 = 9.4 to 18.6; three years ahead 14 ± 1.96 × 2.35 × √3 = 6.0 to 22.0. The interval widens with the horizon: the further ahead, the less certain.

## How to read the output

- *forecast*: the rows with `kind` = forecast carry the forecast in the value column and the interval in `lower` and `upper`.
- *fit*: `method` is the model, for example ETS(A,Ad,A): additive errors, damped additive trend, additive season. `sigma` is the typical one-step error; `aicc` compares models on the same data only.
- An interval of 95 % means: if the model is right, 19 of 20 actual values fall inside. Real intervals are often too narrow, because the model itself is uncertain too.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- A forecast extends the past. A break (a crisis, a new law) is not in the data and not in the forecast.
- Compare with the benchmarks (*Compare forecasts*) before trusting a complex model.
- Gaps and double periods must be fixed first (*Change time frequency* with fill, or aggregate per period).
- Multiplicative seasons (the swing grows with the level) are better forecast on the logarithm: compute log(value) first and transform back.

## References

- Hyndman, R. J., & Athanasopoulos, G. (2021). *Forecasting: principles and practice* (3rd ed.). OTexts. https://otexts.com/fpp3/
- Hyndman, R. J., Koehler, A. B., Snyder, R. D., & Grose, S. (2002). A state space framework for automatic forecasting using exponential smoothing methods. *International Journal of Forecasting*, 18(3), 439–454.
- Gardner, E. S., & McKenzie, E. (1985). Forecasting trends in time series. *Management Science*, 31(10), 1237–1246.
- Box, G. E. P., Jenkins, G. M., Reinsel, G. C., & Ljung, G. M. (2015). *Time series analysis: forecasting and control* (5th ed.). Wiley.
