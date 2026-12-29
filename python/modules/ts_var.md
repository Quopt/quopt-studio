<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Model series together (VAR)

*Module `ts.var`. Series that push each other: interest rates, inflation and unemployment.*

## What this step does

It models two or more time series that affect each other, each as a function of its own past and the past of the others: a vector autoregression (VAR). It chooses the number of lags, gives the coefficients, shows how a shock to one series works through the others (impulse responses), how much of each series' forecast error comes from each shock, and forecasts with intervals. It also tests whether trending series share a long-run equilibrium (cointegration), and can fit an error-correction model.

## The theory

### Systems of time series

A VAR with p lags writes each series y_t (a vector) as y_t = c + A₁y_{t−1} + … + A_p y_{t−p} + e_t (Sims 1980). Every series has its own equation, with every series' lags on the right. The step uses statsmodels' VAR.

### Lags and information criteria

More lags fit better but cost parameters: k² per lag for k series. The information criteria AIC, BIC, HQIC and FPE trade fit against size; the step lists them per lag and uses the one you choose. BIC picks fewer lags than AIC.

### Impulse response functions

An impulse response shows what happens to every series in the periods after a one-standard-deviation shock to one series. Shocks are usually correlated; the orthogonalised responses separate them with a Cholesky decomposition in the order of the series: the first series' shock can move all others at once, the last one's only itself at once. The order is an assumption; try another to see whether it matters. Bands come from the asymptotic standard errors (Lütkepohl 2005).

### Forecast error variance decomposition

For each series and horizon, the share of the forecast error variance due to each shock. If most of unemployment's error after a year comes from interest rate shocks, interest rates drive unemployment in the model.

### Unit roots and spurious regression

Series with a stochastic trend (random walks, such as price levels) wander. Two independent random walks often look strongly related in a regression: a spurious regression (Granger & Newbold 1974). Difference such series first, unless they are cointegrated.

### Cointegration and error correction

Trending series are cointegrated when a combination of them does not wander: they share a long-run equilibrium, like prices of the same good in two cities (Engle & Granger 1987). The Engle–Granger test checks the residuals of one series regressed on another for a unit root; Johansen's trace test finds how many independent equilibrium relations there are (the rank; Johansen 1991). An error-correction model then describes the changes, with a term that pulls the series back towards equilibrium at an adjustment speed.

## Worked example

600 periods from a VAR(1) where b's past raises a by 0.2 and a's past lowers b by 0.1. The step recovers both within 0.06, equal to statsmodels (tested); b's orthogonalised shock does not move a at step 0; the variance shares of each response add up to 1; and the model is stable. Two random walks built on one common trend, p = w + noise and q = w/2 + noise, are cointegrated: Engle–Granger rejects no cointegration, Johansen gives rank 1, and the long-run relation has p − 2q = 0.

## How to read the output

- **coefficients**: per equation and term, B with standard error, t and p.
- **lag_selection**: the criteria per number of lags.
- **impulse_responses**: chart value against step per impulse and response, with the band.
- **variance_decomposition**: shares per horizon; they add up to 1 per response and step.
- **forecast**: forecasts with intervals.
- **cointegration**: Engle–Granger per pair and Johansen per rank with critical values; a trace statistic above its critical value rejects "rank at most r".
- **error_correction**: adjustment speeds and long-run relation.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- A VAR is about prediction and dynamics; causal readings rest on the ordering and the shocks' identification.
- Many series and lags eat degrees of freedom quickly: keep the system small.
- An unstable VAR (summary stable = 0) explodes; difference the series or change the lags.
- Do not difference cointegrated series and fit a VAR: you throw away the equilibrium. Use the error-correction model.

## References

- Sims, C. A. (1980). Macroeconomics and reality. *Econometrica*, 48(1), 1–48.
- Lütkepohl, H. (2005). *New introduction to multiple time series analysis*. Springer.
- Engle, R. F., & Granger, C. W. J. (1987). Co-integration and error correction. *Econometrica*, 55(2), 251–276.
- Johansen, S. (1991). Estimation and hypothesis testing of cointegration vectors in Gaussian vector autoregressive models. *Econometrica*, 59(6), 1551–1580.
- Granger, C. W. J., & Newbold, P. (1974). Spurious regressions in econometrics. *Journal of Econometrics*, 2(2), 111–120.
