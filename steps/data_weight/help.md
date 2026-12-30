<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Weight cases

*Module `data.weight`. Make every later step count each row by its weight.*

## What this step does

It copies the chosen *weight* column into a column called `case_weight`, rescaled if you like: **to_n** makes the weights add up to the number of rows, **to_population** to a population total. Every later statistics step that has an empty weight parameter (frequencies, crosstabs, aggregates, regressions, weighted estimates) then counts each row by its case weight. *summary* gives the sum of weights, the effective sample size and the design effect.

## The theory

### Why surveys are weighted

A sample rarely mirrors the population: young people respond less, a region was oversampled on purpose. A weight says how many people of the population a respondent stands for. Without weights, groups that answered more count too much.

### Design weights and post-stratification

A **design weight** is 1 / the chance of being selected: someone drawn with a chance of 1 in 500 stands for 500 people. **Post-stratification** then adjusts the weights so the weighted sample matches known population totals (by age, sex, region, for instance from CBS): a group that is 10 % of the population but 7 % of the sample gets weight 10/7.

### Frequency weights versus probability weights

A frequency weight means "this row occurred w times" (aggregated data). A probability (sampling) weight means "this row stands for w people", while there is still just one respondent. Point estimates are the same; standard errors are not: treating probability weights as frequencies pretends you have more respondents than you do. Rescaling **to_n** keeps the sum at the real number of rows, which keeps simple tests closer to honest; the weighted estimates step gives proper survey standard errors.

### Effective sample size (Kish)

Unequal weights cost precision. Kish's effective sample size is (Σw)² / Σw²: with all weights equal it is n; with very unequal weights it is much smaller. The design effect n / n_eff says by how much the variance grows.

## Worked example

Four respondents with weights 1, 3, 2 and 2 (a fifth has no weight and counts 0): rescaled to n = 5, they become 0.625, 1.875, 1.25 and 1.25. The effective sample size is 8² / 18 = 3.6 of 4: a design effect of 1.13.

## How to read the output

*data*: the input with `case_weight`. *summary*: rows, rows with weight 0, sum of weights, effective sample size, design effect, smallest, largest and mean weight.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Rescaling the weights takes one extra read.

## Pitfalls

- Weights far apart (largest / smallest above 10) make estimates unstable; trimming extreme weights is common.
- A step that names its own weight ignores the case weight.

## References

- Kish, L. (1965). *Survey Sampling*. Wiley.
- Lohr, S. L. (2022). *Sampling: Design and Analysis* (3rd ed.). CRC Press. Chapters 2 and 8.
- CBS (2023). *Methods series: weighting*. Statistics Netherlands.
