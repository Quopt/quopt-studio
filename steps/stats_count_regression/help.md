<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run count regression

*Module `stats.count_regression`. Counts explained by predictors: accidents, visits, claims.*

## What this step does

Poisson, negative binomial or zero-inflated Poisson regression. *coefficients*: per term the coefficient, its standard error, z, p, the confidence interval, and the rate ratio exp(coefficient) with its interval. *fit*: n, whether the model converged, the log likelihood, for Poisson the deviance and Pearson chi-square / df, for the negative binomial its dispersion alpha, AIC and BIC. An *exposure* column (inhabitants, kilometres, years at risk) makes it a model of rates.

## The theory

### Count data

Counts are whole numbers of 0 or more, often small and skewed: most roads have 0 or 1 accidents, a few have many. A linear regression would predict negative counts and treat the spread wrongly.

### The Poisson distribution

The number of independent events in a fixed time or space. Its variance equals its mean. Poisson regression models the log of the expected count as a straight line in the predictors.

### Rates and exposure

A city with twice the inhabitants has more accidents for that reason alone. With log(exposure) as an offset, the model explains the *rate*: accidents per 100,000 inhabitants. exp(coefficient) is then a rate ratio: 1.3 means a 30 % higher rate.

### Overdispersion and the negative binomial

Real counts usually vary more than Poisson allows (some roads are simply more dangerous). Then Poisson's standard errors are too small. Pearson chi-square / df well above 1 shows it. The negative binomial adds a dispersion parameter alpha; alpha near 0 brings it back to Poisson. Robust standard errors are another remedy.

### Excess zeros

When many units can never have an event (people who never visit a doctor), there are more zeros than Poisson expects. The zero-inflated model has a separate part for "always zero"; here with a constant only.

## Worked example

Two road types, each observed over 10 years: type A has 30 accidents, type B 60. The rates are 3 and 6 per year; a Poisson regression with a 0/1 for type B and log(years) as offset gives coefficient 0.693 for type B: a rate ratio of exactly 2.

## How to read the output

*coefficients*: rate_ratio is the multiplicative effect on the rate; for the negative binomial the last row is alpha. *fit*: compare AIC between Poisson and negative binomial; lower is better.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The best fit is found in rounds: every round reads the rows again and improves the coefficients, usually 5 to 15 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Forgetting the exposure turns a rate question into a size question.
- A huge alpha or failed convergence: too few rows, or a predictor that perfectly predicts zero.

## References

- Cameron, A. C., & Trivedi, P. K. (2013). *Regression Analysis of Count Data* (2nd ed.). Cambridge University Press.
- Lambert, D. (1992). Zero-inflated Poisson regression. *Technometrics*, 34(1), 1–14.
- Hilbe, J. M. (2011). *Negative Binomial Regression* (2nd ed.). Cambridge University Press.
