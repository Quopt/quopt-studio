<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Test autocorrelation

*Module `ts.autocorrelation`. ACF, PACF, Ljung–Box, and the stationarity tests ADF and KPSS.*

## What this step does

It measures how much a series resembles itself shifted by 1, 2, 3 … periods (the autocorrelation, ACF), the same after removing the shorter lags (the partial autocorrelation, PACF), and tests whether autocorrelation remains (Ljung–Box) and whether the series is stationary (ADF and KPSS).

## The theory

### Autocorrelation

The ACF at lag k is the correlation between y_t and y_{t−k}. A trend gives a slowly falling ACF; a season gives peaks at the season length (12, 24 for months). The bounds ±1.96/√n mark what pure noise would give 95 % of the time.

The PACF at lag k is the correlation between y_t and y_{t−k} after the lags in between are taken into account. An AR(1) process (each value 0.7 times the previous plus noise) has an ACF of 0.7, 0.49, 0.34 … and a PACF of 0.7 at lag 1 and about 0 after: the PACF shows the order of an AR model, the ACF that of an MA model (Box & Jenkins).

### Ljung–Box

Q = n(n+2) Σ ρ_k²/(n−k) over the lags tests whether all those autocorrelations are zero together. On the remainder of a model, a small p means the model missed a pattern.

### Stationarity: ADF and KPSS

A stationary series has a constant mean and variance over time. Many methods (correlation between series, regression on levels) mislead on non-stationary series: two unrelated trending series correlate strongly (spurious regression, Granger & Newbold 1974). The **ADF** test has as null hypothesis a unit root (not stationary): a small p says stationary. The **KPSS** test has the opposite null (stationary): a small p says not stationary. Read them together: ADF small and KPSS large is stationary; ADF large and KPSS small is not; when both are small or both large, the evidence is mixed.

## Worked example

200 values of an AR(1) process with coefficient 0.7: the ACF falls from about 0.7 at lag 1, the PACF is about 0.7 at lag 1 and inside the bounds from lag 2; Ljung–Box at 10 lags gives a p far below 0.05; ADF gives p < 0.05 (stationary). A random walk (the running sum of noise) gives a KPSS p of 0.05 or lower: not stationary; its changes are.

## How to read the output

- *acf*: plot `acf` and `pacf` per lag as bars with the bounds as lines; bars outside the bounds are autocorrelation.
- *tests*: `ljung_box_p`, `adf_p` and `kpss_p`. KPSS reports p only between 0.01 and 0.10; values outside are clipped to those ends.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- With many lags, one in twenty bars crosses the bounds by chance.
- A trend makes everything look autocorrelated: take differences (or decompose) first.
- Stationarity tests have low power on short series (under about 50 values).

## References

- Box, G. E. P., Jenkins, G. M., Reinsel, G. C., & Ljung, G. M. (2015). *Time series analysis: forecasting and control* (5th ed.). Wiley.
- Ljung, G. M., & Box, G. E. P. (1978). On a measure of lack of fit in time series models. *Biometrika*, 65(2), 297–303.
- Dickey, D. A., & Fuller, W. A. (1979). Distribution of the estimators for autoregressive time series with a unit root. *JASA*, 74(366), 427–431.
- Kwiatkowski, D., Phillips, P. C. B., Schmidt, P., & Shin, Y. (1992). Testing the null hypothesis of stationarity against the alternative of a unit root. *Journal of Econometrics*, 54(1–3), 159–178.
- Granger, C. W. J., & Newbold, P. (1974). Spurious regressions in econometrics. *Journal of Econometrics*, 2(2), 111–120.
