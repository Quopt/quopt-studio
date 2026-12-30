<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Build continuous norms

## What this step does
Builds norms that change smoothly with age. Classical norm tables split the sample into age bands and give a child born one day later a jump in norm score at the band edge; with small bands every band also has few people. Continuous norming uses the whole sample at once and gives a norm score for every age.

## The theory
The method follows Lenhard, Lenhard, Suggate & Segerer (2018). First the raw scores are ranked within age groups and turned into normal scores L (the z of the percentile rank). Then the raw score is modelled as a polynomial in L and age A:

r = Σ c_ij · L^i · A^j, with i, j = 0..k (k = 4 by default)

Terms are added one at a time, each time the one that raises the adjusted R² most, until it reaches the target (0.99 by default). To find a norm score, the model is inverted: for a given age and raw score, the step looks for the L at which the model gives that raw score. Age is scaled to [−1, 1] internally so the powers stay well conditioned.

## Worked example
3000 children aged 6 to 16, raw score mean 10 + 2·age and spread 3 + 0.2·age. With degree 4 the model reaches R² ≈ 0.99 with a handful of terms. At age 11 a raw score of 32 is exactly the mean and gets z ≈ 0 (T ≈ 50, percentile ≈ 50); the estimated norm scores lie on average within 0.1 z of the true ones.

## How to read the output
- **norms**: the norm table, per age and raw score. A note says when a raw score lies outside the norm range (beyond ±3.5 z); those are clipped.
- **data**: each person's norm score at their own exact age.
- **percentile_curves**: the raw score at percentiles 2, 16, 50, 84 and 98 per age. Plot it as a line chart to see whether the curves are smooth and do not cross.
- **selection** and **model**: which terms were chosen and their coefficients.
- **checks**: ages where the raw score does not rise with L. That means the model is implausible there: lower the degree or fix the number of terms.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The curves are improved in rounds that read the rows again. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls
- Continuous norming needs a sample spread over the whole age range; at the edges the polynomial is extrapolating.
- Too many terms overfit; watch the checks and the percentile curves.
- The age groups for the first ranking matter little, but not nothing: try another number if the curves look wavy.
- Weighted samples: give a weight column so the ranks follow the population.

## References
- Lenhard, A., Lenhard, W., Suggate, S. & Segerer, R. (2018). A continuous solution to the norming problem. *Assessment*, 25(1), 112–125.
- Lenhard, W., Lenhard, A. & Gary, S. (2019). *cNORM: Continuous norming* (the method's description; this step is built from the papers, not from the AGPL software).
- Zhu, J. & Chen, H.-Y. (2011). Utility of inferential norming with smaller sample sizes. *Journal of Psychoeducational Assessment*, 29(6), 570–580.

*Module `psy.continuous_norms`.*
