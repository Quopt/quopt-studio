<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Analyse items

*Module `psy.item_analysis`. Classical item analysis: difficulty, discrimination, alpha and omega.*

## What this step does

For the items of one scale it gives per item the mean, the difficulty **p**, the standard deviation, the **item-rest correlation**, **alpha if deleted**, the loading on the common factor and the answer distribution, and for the scale **Cronbach's alpha**, standardised alpha, **McDonald's omega** and the mean inter-item correlation. With a *key* (q1=B, q2=D…) the items of a knowledge or ability test are first scored right (1) or wrong (0).

## The theory

### Classical test theory

Every observed score is a true score plus measurement error. Reliability is the share of the score's variance that is true-score variance: how much of the differences between people is real.

### Item difficulty

For right-or-wrong items, p is the proportion that answered right: p = 0.9 is easy. For rating items, p here is the mean on a 0–1 scale, (mean − min) / (max − min). Items with p near 0 or 1 tell little apart: nearly everybody answers them the same.

### Discrimination

The item-rest correlation is the correlation between the item and the sum of the *other* items. High (above 0.3): people who score high on the scale also score high on the item. Near zero or negative: the item measures something else, is badly worded, or should have been reversed.

### Alpha versus omega

Cronbach's alpha assumes every item measures the true score equally well (tau-equivalence). When loadings differ, alpha underestimates reliability. McDonald's omega uses the loadings of a one-factor model: ω = (Σλ)² / ((Σλ)² + Σ(1 − λ²)). It is computed here from the correlation matrix by iterated principal axis factoring, which gives the minimum-residual solution. Neither says the scale is one-dimensional; a high alpha can come from many items.

### Why alpha is not valid for ipsative scales

In forced-choice scoring, a point for one scale is a point taken from another. The items of a scale are then not independent measurements, and alpha is meaningless.

### What to do with bad items

Look at the wording before deleting. An item with a negative item-rest correlation may need reversing. Deleting items because alpha rises capitalises on chance in a small sample; check in a new sample.

## Worked example

On an exact one-factor structure with loadings 0.8, 0.7, 0.6 and 0.5, Σλ = 2.6 and Σ(1 − λ²) = 2.26, so ω = 6.76 / 9.02 = 0.75. On a knowledge test where three of four people answer q1 with the right answer A, p = 0.75 and the answer distribution is A: 75 %, B: 25 %.

## How to read the output

*items*: n, mean, p, sd, item_rest_r, alpha_if_deleted, loading and answers. *summary*: items, persons used and left out, alpha, standardised alpha, omega, mean inter-item correlation, mean and sd of the score.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- Persons with a missing item are left out of everything.
- With fewer than about 100 persons, item statistics are unstable.

## References

- Lord, F. M., & Novick, M. R. (1968). *Statistical Theories of Mental Test Scores*. Addison-Wesley.
- McDonald, R. P. (1999). *Test Theory: A Unified Treatment*. Erlbaum.
- Sijtsma, K. (2009). On the use, the misuse, and the very limited usefulness of Cronbach's alpha. *Psychometrika*, 74(1), 107–120.
- Revelle, W., & Zinbarg, R. E. (2009). Coefficients alpha, beta, omega, and the glb. *Psychometrika*, 74(1), 145–154.
