<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Use instrumental variables

*Module `stats.iv_regression`. A causal effect when the predictor itself is tangled with the error.*

## What this step does

It estimates the effect of a predictor that is correlated with the unobserved part of the outcome, using instruments: variables that move the predictor but affect the outcome only through it. The step runs two-stage least squares (2SLS), gives ordinary regression alongside, and checks the instruments: are they strong enough, and are they consistent with each other? It also tests whether the predictor was endogenous at all.

## The theory

### Endogeneity and omitted variables

Ordinary regression assumes the predictors are unrelated to the error. That fails when something unmeasured affects both: ability raises both schooling and wages, so the wage gain per year of schooling is overstated. It also fails with measurement error and when the outcome affects the predictor.

### What an instrument is

An instrument must be **relevant** (it moves the endogenous predictor) and **excluded** (it has no path to the outcome except through that predictor). In the returns-to-schooling example, the quarter of birth moves years of schooling through school-entry and leaving-age laws, and is unrelated to ability (Angrist & Krueger 1991). Relevance can be tested; exclusion cannot, it must be argued.

### 2SLS step by step

1. Regress each endogenous predictor on all instruments (the excluded instruments and the exogenous predictors): the first stage.
2. Replace it by its fitted value and regress the outcome on these: the second stage. The fitted value keeps only the variation that comes from the instruments.

The step does both in one matrix formula and computes the residuals with the actual predictor, so the standard errors are right.

### Weak instruments

If the instruments barely move the predictor, 2SLS is biased towards OLS and its intervals are wrong. The first-stage F-statistic of the excluded instruments should exceed about 10 (Staiger & Stock 1997; Stock & Yogo 2005); the step flags lower values as weak.

### Overidentification and endogeneity tests

With more instruments than endogenous predictors, Sargan's test checks whether they point to the same estimate (n·R² of the 2SLS residuals on the instruments). A small p means at least one is probably invalid. The Wu–Hausman test adds the first-stage residuals to the ordinary regression; a significant coefficient means the predictor was endogenous and OLS is biased.

### Local average treatment effect

With a different effect per person, 2SLS estimates the effect for the people whose predictor the instrument moves (the compliers): a local average treatment effect (Imbens & Angrist 1994), which need not equal the effect for everyone.

## Worked example

2,000 rows where x shares an error u with y and the true effect of x is 2. OLS gives more than 2.15, biased upwards. 2SLS with instruments z1 and z2 gives 2 within 0.1, and equals statsmodels' IV2SLS in coefficient and standard error (tested). The first-stage F is above 100, the Wu–Hausman test rejects exogeneity, and Sargan does not reject the instruments. With an instrument that barely moves x, the step marks it weak.

## How to read the output

- **coefficients**: the 2SLS estimates.
- **ols**: ordinary regression, to see the size of the bias.
- **first_stage**: per endogenous predictor the F-statistic, partial R² and the weak flag.
- **tests**: Sargan (only when overidentified) and Wu–Hausman.
- **summary**: rows, instruments and overidentifying restrictions.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- A valid instrument is rare: argue the exclusion restriction in words, the data cannot prove it.
- Weak instruments make 2SLS worse than OLS: check the first stage first.
- 2SLS standard errors are larger than OLS's; that is the price of removing the bias.
- Many weak instruments do not add up to a strong one.

## References

- Angrist, J. D., & Pischke, J.-S. (2009). *Mostly harmless econometrics*, chapter 4. Princeton University Press.
- Angrist, J. D., & Krueger, A. B. (1991). Does compulsory school attendance affect schooling and earnings? *Quarterly Journal of Economics*, 106(4), 979–1014.
- Imbens, G. W., & Angrist, J. D. (1994). Identification and estimation of local average treatment effects. *Econometrica*, 62(2), 467–475.
- Staiger, D., & Stock, J. H. (1997). Instrumental variables regression with weak instruments. *Econometrica*, 65(3), 557–586.
- Stock, J. H., & Yogo, M. (2005). Testing for weak instruments in linear IV regression. In *Identification and inference for econometric models* (pp. 80–108). Cambridge University Press.
- Sargan, J. D. (1958). The estimation of economic relationships using instrumental variables. *Econometrica*, 26(3), 393–415.
