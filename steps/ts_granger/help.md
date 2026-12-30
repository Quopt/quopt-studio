<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Test causal direction

*Module `ts.granger`. Which series moves first: cross-correlations and Granger tests.*

## What this step does

It looks at two or more time series and asks which one leads: does unemployment follow the economy with a lag, do house prices follow interest rates? It gives the cross-correlations at every lag, and Granger causality tests in both directions for every lag up to a maximum.

## The theory

### Lead and lag

If x today goes with y two periods later, x leads y by two periods. The cross-correlation r(k) = corr(x_t, y_{t+k}) measures this for every lag k: a peak at a positive k means x leads; at a negative k, y leads.

### Granger causality

x Granger-causes y if the past of x helps predict y beyond what the past of y already tells (Granger 1969). The step fits two regressions of y on its own p past values, one with and one without p past values of x, and compares them with an F-test: F = ((SSR_restricted − SSR_unrestricted)/p) / (SSR_unrestricted/(n − 2p − 1)). A small p means the past of x adds information. This is the ssr F-test of statsmodels, and the step's numbers equal it (tested).

### Why it is not real causality

Granger causality is about prediction. A third series that moves both x and y, with different delays, makes x "Granger-cause" y without any effect of x on y: Christmas shopping and December sales both follow the calendar. Expectations reverse the order: share prices move before the news they anticipate. Use the test to find leads and lags, not to prove an effect.

### Stationarity

The tests assume series without trend. Two trending series look related at every lag. Difference trending series first (the change per period); check with the autocorrelation step's ADF and KPSS tests.

## Worked example

y_t = 0.4·y_{t−1} + 0.8·x_{t−2} + noise, 200 periods. The cross-correlation of x with y peaks at lag 2. x → y is significant (p far below 0.05) at lags 2 and 3; y → x is not. The F-statistics equal statsmodels' grangercausalitytests for lags 1 to 3.

## How to read the output

- **summary**: per direction the lag with the smallest p and whether it Granger-causes at 5 %.
- **granger**: every direction and lag with F, degrees of freedom and p.
- **cross_correlation**: per pair and lag the correlation; chart r against lag.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- Testing many lags and pairs gives some small p-values by chance.
- Too few lags miss a slow effect; too many waste degrees of freedom. Choose max lag from what is plausible (four quarters, twelve months).
- Missing time points break the lags: the step drops rows where any series is missing.
- Seasonal series need seasonal differencing or seasonally adjusted data first.

## References

- Granger, C. W. J. (1969). Investigating causal relations by econometric models and cross-spectral methods. *Econometrica*, 37(3), 424–438.
- Hamilton, J. D. (1994). *Time series analysis*, chapter 11. Princeton University Press.
- Hyndman, R. J., & Athanasopoulos, G. (2021). *Forecasting: Principles and practice* (3rd ed.). OTexts.
