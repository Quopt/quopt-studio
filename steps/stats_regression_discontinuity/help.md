<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Regression discontinuity

*Module `stats.regression_discontinuity`. The effect of a rule at its threshold.*

## What this step does

Many rules switch at a threshold: a benefit from age 65, a subsidy below an income limit, extra lessons below a test score. People just above and just below the threshold are alike in everything except the rule. This step measures the jump in the outcome at the threshold: the effect of the rule there. It chooses a bandwidth, re-estimates at other bandwidths, gives binned means for the picture, and tests whether people sorted themselves across the threshold.

## The theory

### Natural experiments at thresholds

If the outcome would change smoothly with the running variable (age, income, score) without the rule, a jump exactly at the threshold can only come from the rule (Thistlethwaite & Campbell 1960; Lee & Lemieux 2010). Units just above and just below are as good as randomly assigned, as long as they cannot place themselves precisely on one side.

### Sharp and fuzzy designs

In a **sharp** design everyone above the threshold is treated and nobody below. In a **fuzzy** design the chance of treatment jumps but not from 0 to 1 (not everyone eligible takes the benefit). The effect is then the jump in the outcome divided by the jump in the share treated: an instrumental-variables estimate with "above the threshold" as the instrument, valid for those whom the threshold moves (Hahn, Todd & van der Klaauw 2001).

### Local polynomial estimation

The step fits a straight line (or a polynomial of order 2 or 3) on each side within a window of half-width h around the threshold, with weights that fall linearly to zero at the window's edge (triangular kernel). The effect is the difference of the two lines at the threshold. High-order polynomials over the whole range are not used: they give erratic jumps (Gelman & Imbens 2019).

### Bandwidth and the bias–variance trade-off

A narrow window uses only comparable units (little bias) but few of them (much noise); a wide window the opposite. The Imbens & Kalyanaraman (2012) bandwidth balances the two from the data's curvature and noise near the threshold. Always look at the estimates at half and double the bandwidth: a stable estimate is reassuring.

### Manipulation tests

If people can push themselves just over the threshold (by under-reporting income), the groups are no longer comparable. Then the running variable's density jumps at the threshold. McCrary's (2008) test estimates the density just left and right of the threshold from a fine histogram and tests the log difference.

## Worked example

3,000 rows with a running variable uniform on −1 to 1, a curved relationship and a jump of 2 at 0. With h = 0.4 the step's estimate and robust standard error equal a weighted least squares fit with triangular weights in statsmodels (tested), and the estimate is within 0.15 of 2. The automatic bandwidth lies between 0.1 and 1 and gives an estimate within 0.2 of 2; the density test finds no sorting. In a fuzzy version where the share treated jumps from 0.2 to 0.8, the effect equals the outcome jump divided by the treatment jump and lies near 2. When 70 % of the rows just below the threshold move just above, the density test rejects clearly.

## How to read the output

- **effect**: the jump with standard error, p, interval, bandwidth and rows on each side; for a fuzzy design also the first stage and reduced form.
- **bandwidths**: the estimate at 0.5 to 2 times the bandwidth.
- **bins**: binned means for the classic picture: chart mean_outcome against x per side.
- **density_test**: the log density jump and its p.
- **summary**: cut-off, bandwidth and rows.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The best fit is found in rounds: every round reads the rows again and improves the coefficients, usually 5 to 15 times. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- The effect holds at the threshold, not for people far from it.
- Other rules that switch at the same threshold (another benefit at 65) mix in.
- A discrete running variable (age in whole years) gives few distinct values near the threshold: treat estimates with care.
- Do not search for the bandwidth that gives the answer you like; report the sensitivity table.

## References

- Lee, D. S., & Lemieux, T. (2010). Regression discontinuity designs in economics. *Journal of Economic Literature*, 48(2), 281–355.
- Imbens, G. W., & Kalyanaraman, K. (2012). Optimal bandwidth choice for the regression discontinuity estimator. *Review of Economic Studies*, 79(3), 933–959.
- McCrary, J. (2008). Manipulation of the running variable in the regression discontinuity design: A density test. *Journal of Econometrics*, 142(2), 698–714.
- Hahn, J., Todd, P., & van der Klaauw, W. (2001). Identification and estimation of treatment effects with a regression-discontinuity design. *Econometrica*, 69(1), 201–209.
- Gelman, A., & Imbens, G. (2019). Why high-order polynomials should not be used in regression discontinuity designs. *Journal of Business & Economic Statistics*, 37(3), 447–456.
- Thistlethwaite, D. L., & Campbell, D. T. (1960). Regression-discontinuity analysis. *Journal of Educational Psychology*, 51(6), 309–317.
