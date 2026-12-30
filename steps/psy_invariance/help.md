<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Test measurement invariance

## What this step does
Checks whether a test measures the same thing in different groups (men and women, two languages, paper and online). Only when it does can you compare the groups' scores. It fits a series of increasingly strict multi-group factor models and says which level holds.

## The theory
The levels (Meredith 1993; Vandenberg & Lance 2000):
1. **Configural**: the same items load on the same factors in every group.
2. **Metric**: equal loadings. A one-point difference on the factor means the same in every group, so correlations and regressions can be compared.
3. **Scalar**: equal intercepts too. Now group means can be compared; the latent mean difference is estimated.
4. **Strict**: equal residual variances too. Observed sum scores are then equally reliable in all groups.

The first group's factor variances are 1 and its means 0; from metric on the other groups' variances are free, from scalar on their means. Each level is compared with the one before: Δχ² with its p, ΔCFI (a drop of more than 0.01 means invariance fails; Cheung & Rensvold 2002) and ΔRMSEA (a rise of more than 0.015; Chen 2007). When scalar invariance fails, free the intercept of the offending item (`free_intercepts`) for partial invariance.

## Worked example
Two groups of 700, six items, a latent mean difference of 0.5. All four levels hold and the scalar model recovers the mean difference (≈ 0.5). Make item x2 0.6 easier in the second group: metric still holds, scalar fails (Δχ² p < 10⁻⁶) and the highest level is metric. Freeing x2's intercept restores scalar invariance.

## How to read the output
- **fits**: per level the fit indices, the change from the level before and `holds`.
- **parameters**: per level and group the loadings, intercepts, residual variances, factor means and variances.
- **summary**: the highest level that holds in a row.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls
- Δχ² is significant for trivial differences in large samples; give ΔCFI and ΔRMSEA more weight.
- Partial invariance needs at least two invariant items per factor.
- Small groups (below about 200) make the tests weak.
- Configural fit must be acceptable to begin with; otherwise fix the model first with **Run confirmatory factor analysis**.

## References
- Meredith, W. (1993). Measurement invariance, factor analysis and factorial invariance. *Psychometrika*, 58(4), 525–543.
- Vandenberg, R. J. & Lance, C. E. (2000). A review and synthesis of the measurement invariance literature. *Organizational Research Methods*, 3(1), 4–70.
- Cheung, G. W. & Rensvold, R. B. (2002). Evaluating goodness-of-fit indexes for testing measurement invariance. *Structural Equation Modeling*, 9(2), 233–255.
- Chen, F. F. (2007). Sensitivity of goodness of fit indexes to lack of measurement invariance. *Structural Equation Modeling*, 14(3), 464–504.
- Byrne, B. M., Shavelson, R. J. & Muthén, B. (1989). Testing for the equivalence of factor covariance and mean structures: the issue of partial measurement invariance. *Psychological Bulletin*, 105(3), 456–466.

*Module `psy.invariance`.*
