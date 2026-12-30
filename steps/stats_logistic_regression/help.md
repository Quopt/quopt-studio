<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run logistic regression

*Module `stats.logistic_regression`. A yes/no outcome explained by predictors.*

## What this step does

Binary logistic regression (or probit), as SPSS Logistic Regression. *coefficients*: per term B, its standard error, z, Wald, p, the confidence interval, and for logit the odds ratio Exp(B) with its interval. *fit*: n, −2 log likelihood, the model chi-square against the model without predictors with its p, Cox & Snell, Nagelkerke and McFadden R², AIC. *classification*: observed against predicted at a cut-off of 0.5, with the percentage correct. *marginal_effects* (optional): the change in the probability per unit of each predictor. The *event* is the value of the outcome that counts as 1.

## The theory

### Probability, odds and log-odds

A probability of 0.8 is odds of 0.8 / 0.2 = 4 ("four to one"). The log of the odds runs from minus to plus infinity, so it can be a straight-line function of the predictors: log-odds = B₀ + B₁x₁ + …

### The S-curve

Turned back into a probability, that straight line becomes an S-curve: near 0 for low values, near 1 for high values, steepest in the middle. A linear regression on a 0/1 outcome would predict probabilities below 0 and above 1.

### Odds ratios

Exp(B) is the factor by which the odds change for one unit more of the predictor. An odds ratio of 2 doubles the odds; 0.5 halves them; 1 means no effect. An odds ratio is not a ratio of probabilities: doubling odds of 4 (p = 0.80) gives 8 (p = 0.89).

### Maximum likelihood

The coefficients are those under which the observed outcomes are most likely. The −2 log likelihood measures how badly the model fits; its drop from the model without predictors is the model chi-square.

### Pseudo-R²

There is no R² as in linear regression. Cox & Snell and Nagelkerke (which rescales to a maximum of 1) and McFadden are rough guides; McFadden values of 0.2–0.4 already mean a good fit.

### Probit and marginal effects

Probit uses the cumulative normal curve instead of the logistic one: almost the same S-curve, coefficients about 1.6 times smaller. Coefficients of either are hard to read directly; a marginal effect says by how many percentage points the probability changes for one unit more of a predictor, averaged over all rows or at the means of the predictors.

### Separation

When a predictor separates the outcomes perfectly (everyone above 50 passed), the coefficient runs off to infinity and the model does not converge. Then group the predictor or collect more data.

## Worked example

Twenty students, hours studied and whether they passed: B = 1.50 per hour (standard error 0.63), constant −4.08. The odds ratio is 4.5: each hour of study multiplies the odds of passing by 4.5. At 2 hours the probability is 0.26, at 4 hours 0.87. The −2 log likelihood drops from 27.7 to 16.1.

## How to read the output

*coefficients*: B on the log-odds scale; odds_ratio and its interval for logit. *fit*: the model chi-square tests all predictors together. *classification*: overall percent correct, also compare with always predicting the most common outcome. *marginal_effects*: only when chosen.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The best fit is found in rounds: every round reads the rows again and improves the coefficients, usually 5 to 15 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- A rare event (below 5 %) with few rows gives unstable estimates.
- The percentage correct flatters a model when one outcome is very common.
- Interactions in logistic models do not mean the same as in linear ones; use marginal effects.

## References

- Hosmer, D. W., Lemeshow, S., & Sturdivant, R. X. (2013). *Applied Logistic Regression* (3rd ed.). Wiley.
- Nagelkerke, N. J. D. (1991). A note on a general definition of the coefficient of determination. *Biometrika*, 78(3), 691–692.
- Long, J. S. (1997). *Regression Models for Categorical and Limited Dependent Variables*. Sage.
