<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run linear regression

*Module `stats.linear_regression`. How does a number column depend on one or more predictors?*

## What this step does

Ordinary least squares, as SPSS Regression. *coefficients*: per term the coefficient B, its standard error, t, p, the confidence interval, the standardised beta and the VIF. *fit*: R, R², adjusted R², the standard error of the estimate, F with its degrees of freedom and p, n, AIC, BIC and Durbin–Watson. *residuals*: per row used the observed and fitted value, the residual and the standardised residual. Text predictors, and those listed under *categorical*, become dummy variables against a reference group. A *weight* gives weighted least squares. *errors* chooses ordinary, robust (HC0–HC3), clustered or HAC standard errors.

## The theory

### Least squares

Through a cloud of points many lines can be drawn. Least squares picks the line that makes the sum of the squared vertical distances (the residuals) as small as possible. With several predictors it is a plane, or a surface in more dimensions, but the principle is the same.

### Interpreting a coefficient

B is the change in the dependent column for one unit more of the predictor, **all else equal**: with the other predictors held constant. The constant is the prediction when every predictor is 0, which may not be a meaningful situation. The standardised beta puts the predictors on one scale (standard deviations), so their sizes can be compared.

### Dummy variables

A group column such as province cannot enter as a number. Each group except the reference gets a 0/1 column; its coefficient is the difference with the reference group, all else equal. Change the reference to compare with another group.

### R² and adjusted R²

R² is the share of the variance of the dependent column that the model explains. It never falls when a predictor is added, even a useless one; adjusted R² corrects for the number of predictors.

### The assumptions and residual plots

Linearity (the relation is a straight line), independence (rows do not influence each other), equal variance (the spread of the residuals is the same everywhere: homoscedasticity) and normal errors (mainly for small samples). Plot the residuals against the fitted values: a funnel means unequal variance, a curve means a missing non-linear term.

### Robust and clustered standard errors

When the variance is unequal, the ordinary standard errors are wrong, even though the coefficients are fine. Heteroskedasticity-robust errors (HC3 is safest in small samples) fix that. When rows come in clusters (pupils in schools, years in regions), rows in a cluster are alike and the ordinary errors are too small; clustered errors allow for that. HAC (Newey–West) errors allow for autocorrelation in time series. The coefficients stay the same, but the conclusions can change.

### Multicollinearity

When predictors are strongly correlated, the model cannot tell their effects apart: large standard errors, unstable coefficients. The variance inflation factor (VIF) measures it per predictor; above 5 or 10 is a warning.

### Correlation is not causation

A coefficient describes an association in these data. A causal reading needs a design that rules out other explanations.

## Worked example

Anscombe's first dataset: y = 3.00 + 0.500 x. The slope has standard error 0.118, t = 4.24, p = 0.002; R² = 0.67. Anscombe's other three datasets give the same line and R², with completely different pictures: look at the residuals.

## How to read the output

*coefficients*: the constant first, then one row per predictor or dummy (named column=group). *fit*: a table of statistic and value; the last lines say which standard errors were used. *residuals*: row is the row number in the input table.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- Extrapolating beyond the range of the data.
- Many predictors on few rows: the model fits noise (as a rule, at least 10–20 rows per predictor).
- Leaving out an important variable biases the others (omitted variable bias).

## References

- Anscombe, F. J. (1973). Graphs in statistical analysis. *The American Statistician*, 27(1), 17–21.
- Wooldridge, J. M. (2019). *Introductory Econometrics: A Modern Approach* (7th ed.). Cengage. Chapters 2–8.
- Long, J. S., & Ervin, L. H. (2000). Using heteroscedasticity consistent standard errors in the linear regression model. *The American Statistician*, 54(3), 217–224.
- Cameron, A. C., & Miller, D. L. (2015). A practitioner's guide to cluster-robust inference. *Journal of Human Resources*, 50(2), 317–372.
