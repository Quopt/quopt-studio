<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Fit item response model

## What this step does
Fits an item response model to test items. Instead of adding up the items, it places items and persons on one scale: each item gets a difficulty (and discrimination), each person an ability with its own standard error. Use it to see which items work, how precise the test is at each level, and whether items behave differently for two groups.

## The theory
With ability θ ~ N(0, 1), the chance of answering category k or higher is

P(X ≥ k | θ) = 1 / (1 + exp(−a (θ − b_k)))

- **Rasch**: one common discrimination a for all items; only difficulties differ.
- **2PL**: each item its own a and b (0/1 items).
- **Graded response** (Samejima 1969): ordered answers 0..K−1 with ordered thresholds b_1 < … < b_{K−1}.

Estimation is marginal maximum likelihood with the EM algorithm over 61 quadrature points (Bock & Aitkin 1981). Persons get EAP scores (the mean of their posterior) with the posterior standard deviation as standard error. Item fit is the RMSD between the observed and expected item score along θ (above 0.1 is a warning). Test information I(θ) gives the standard error 1/√I(θ) at each ability.

**DIF** (with a group column): logistic regression of the item on the rest score, then adding the group (uniform DIF) and the group × rest-score interaction (non-uniform DIF) (Swaminathan & Rogers 1990), plus the Mantel–Haenszel Δ with the ETS classes A (negligible), B (moderate) and C (large: |Δ| ≥ 1.5 and significant).

## Worked example
2000 persons, 12 items with discriminations 0.7–2.2: the estimated discriminations correlate 0.99 with the true ones, the difficulties lie on average 0.04 off, and the EAP scores correlate 0.85 with the true abilities (marginal reliability 0.74). An item made one logit harder for one group is flagged as ETS class C; the others stay A or B.

## How to read the output
- **items**: `discrimination` (how sharply the item separates low from high ability; below 0.5 is weak), `difficulty` (mean of the thresholds, on the θ scale), `threshold_k` with standard errors, `rmsd` (fit).
- **persons**: `theta` and `theta_se`; two persons whose intervals overlap widely cannot be told apart.
- **information**: plot test information or `theta_se` against θ: the test is most precise where information peaks.
- **dif**: look at the ETS class and both p values.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. People with the same answers are taken together, and the model is improved in rounds. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls
- Items must be scored from 0: 0/1, or 0..K−1 for ordered answers.
- IRT assumes one dimension; check it first (for example with **Run confirmatory factor analysis** on one factor).
- Fewer than a few hundred persons make 2PL and graded estimates unstable; Rasch needs fewer.
- DIF on the rest score can be contaminated when many items have DIF; purify by removing flagged items and running again.

## References
- Bock, R. D. & Aitkin, M. (1981). Marginal maximum likelihood estimation of item parameters: application of an EM algorithm. *Psychometrika*, 46(4), 443–459.
- Samejima, F. (1969). Estimation of latent ability using a response pattern of graded scores. *Psychometrika Monograph Supplement*, 17.
- Swaminathan, H. & Rogers, H. J. (1990). Detecting differential item functioning using logistic regression procedures. *Journal of Educational Measurement*, 27(4), 361–370.
- Holland, P. W. & Thayer, D. T. (1988). Differential item performance and the Mantel–Haenszel procedure. In H. Wainer & H. Braun (Eds.), *Test Validity*. Erlbaum.
- Embretson, S. E. & Reise, S. P. (2000). *Item Response Theory for Psychologists*. Erlbaum.

*Module `psy.irt`.*
