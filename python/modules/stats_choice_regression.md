<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run ordinal or multinomial logit

*Module `stats.choice_regression`. An outcome with more than two answers.*

## What this step does

**ordinal**: an ordered logit (or probit) for answers with an order, such as disagree – neutral – agree. **multinomial**: a multinomial logit for answers without an order, such as which party someone votes for, each against a *reference* answer. *coefficients*: per predictor (and for ordinal per threshold) the coefficient, standard error, z, p and odds ratio. *fit*: n, the log likelihood, the likelihood-ratio chi-square against the model without predictors with its df and p, McFadden R² and AIC. *predicted*: per answer the observed share and the predicted probability at the means of the predictors.

## The theory

### Ordinal versus nominal outcomes

Ordinal answers have an order but no fixed distances: "agree" is more than "neutral", not twice as much. Nominal answers have no order at all. Treating 1–5 answers as numbers in a linear regression assumes equal distances.

### Cut points and the proportional odds assumption

The ordinal model imagines a hidden continuous score. Thresholds (cut points) divide it into the answers: below the first threshold "disagree", between the first and the second "neutral", and so on. One coefficient per predictor shifts the whole score; the same odds ratio then holds for every split (low against higher, low-or-middle against high). That is the proportional odds assumption. Here, as in SPSS PLUM, a positive coefficient means higher answers.

### Multinomial logit as comparisons with a reference

With answers A, B and C and reference A, the model has one set of coefficients for B against A and one for C against A. A coefficient's odds ratio is the change in the odds of that answer rather than the reference.

### Predicted probabilities

Coefficients of these models are hard to read. Predicted probabilities, for typical values of the predictors, are the clearest way to report them.

## Worked example

Twenty people aged 20 to 68 rate a service low (0), medium (1) or high (2). The ordered logit gives 0.208 per year of age (standard error 0.068): each year multiplies the odds of a higher rating by 1.23. The thresholds are 7.52 (low | medium) and 11.28 (medium | high): at age 40 the hidden score is 8.3, just above the first threshold.

## How to read the output

*coefficients*: ordinal first the predictors, then the thresholds; multinomial one block per answer against the reference. *predicted*: observed shares next to the predicted probabilities at the means.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The best fit is found in rounds: every round reads the rows again and improves the coefficients, usually 5 to 15 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- An answer that hardly occurs makes the model unstable; merge it with a neighbour.
- For ordinal data check the proportional odds assumption when the effect differs between splits (a test comes later).
- Weights must be whole numbers here: each row is repeated.

## References

- McCullagh, P. (1980). Regression models for ordinal data. *Journal of the Royal Statistical Society B*, 42(2), 109–142.
- Agresti, A. (2010). *Analysis of Ordinal Categorical Data* (2nd ed.). Wiley.
- Long, J. S., & Freese, J. (2014). *Regression Models for Categorical Dependent Variables Using Stata* (3rd ed.). Stata Press.
