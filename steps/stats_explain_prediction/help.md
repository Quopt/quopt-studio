<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Explain a prediction of a regression or a forecast

*Module `stats.explain_prediction`. Splits a prediction into the part of every term of a regression, or a forecast into trend, season and rest. The why-analysis of a fitted model.*

## What this step does

It answers "why does the model predict this?" with the model's own numbers:

- **A regression** (linear, logistic, count, panel, quantile, IV): give the step's `coefficients` and the `data` it was fitted on. For one *row* the step compares the prediction with the prediction for the mean row of the data; with *by*, *from* and *to* it compares the mean prediction of two groups (Gentoo against Adelie penguins). Per term the part is *coefficient × (value − reference value)*.
- **A forecast** (the `forecast` output of `ts.forecast`): the series, past and forecast, is split into a straight trend line fitted on the past, a season (with *season*, the mean deviation from the trend per position, such as per month) and the rest. A forecast *period* then reads as trend + season + rest, and so does the change from the last actual value to it.

The assistant's tool `explain_prediction` runs this step on a regression or forecast step; for a trained machine learning model (`ml.train`) it runs `ml.explain` instead, which measures how much the model's score drops when one feature is shuffled.

## The theory

A linear model predicts *ŷ = b₀ + Σ bⱼ xⱼ*, so the difference between two predictions is exactly *Σ bⱼ (xⱼ − x′ⱼ)*: every term's part is its coefficient times how far its value is from the reference. A categorical predictor enters as 0/1 terms (`species=Gentoo`), so its part is the coefficient when the row has that value. For a logistic model the same holds on the scale of the log-odds; the step also gives the two probabilities and the odds ratio *exp(difference)*. For a count model it holds on the log of the rate, and *exp(difference)* is the rate ratio.

A forecast model (exponential smoothing, ARIMA) has no terms to split, so the step describes the series it produced: the trend line is the long-term growth, the season the regular pattern within a year, and the rest everything else, including the model's own curvature. The split is descriptive: the parts add up to every value, past and forecast.

## Worked example

Challenger's O-rings (models/engineering/challenger-o-rings.qs): the logistic regression of damage on the temperature. For the first flight, at 66 °F, the log-odds are −2.54 against −2.96 at the mean temperature of 69.6 °F: the 3.6 °F colder launch adds 0.41 (100% of the difference, the only term). As probabilities: 0.073 against 0.049, an odds ratio of 1.51.

The airline passengers forecast (models/showcase/time-series-forecast.qs), with a season of 12 months: December 2027 is forecast at 367 = trend 469 + season −59 + rest −42.

## How to read the result

- `text`: the explanation as short lines, for the assistant and the notebook.
- `contributions`, regression: per term the `coefficient`, the `reference_value` (the mean of the data or of the *from* group), the `value` (the row or the *to* group), the `contribution` and its `share_pct` of the difference. The constant is left out: it is the same on both sides.
- `contributions`, forecast: per period the `value` and its `trend`, `season` and `rest`; `kind` says whether it is actual or forecast.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- A part is the model's arithmetic, not a proven cause: a confounded coefficient gives a confounded part.
- Shares of a difference close to 0 are large and unstable.
- For a forecast, a large rest means the trend line is a poor summary: the model curves, or the series broke.

## References

- Molnar, C. (2022). *Interpretable Machine Learning*, 2nd ed., chapters 5.1 (linear models) and 8.5 (permutation feature importance).
- Hyndman, R. J. and Athanasopoulos, G. (2021). *Forecasting: Principles and Practice*, 3rd ed., chapter 3 (time series decomposition).
