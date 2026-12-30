<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run confirmatory factor analysis

## What this step does
Tests a measurement model you specify in advance: these items measure factor A, those measure factor B. It estimates how strongly each item reflects its factor, how the factors correlate, how well the model reproduces the item covariances, and which changes would improve it most.

## The theory
The model says the item covariance matrix is Σ = Λ Φ Λ′ + Θ: loadings Λ, factor covariances Φ (variances fixed to 1, so factors are standardised and their covariances are correlations) and residual variances Θ (diagonal, unless you allow correlated errors). Estimation is maximum likelihood (Jöreskog 1969): it minimises

F = log|Σ| + tr(S Σ⁻¹) − log|S| − p, with χ² = N·F.

Standard errors come from the information matrix. Fit indices (Hu & Bentler 1999): **CFI** and **TLI** compare the model with the independence model (0.95 or higher is good), **RMSEA** measures misfit per degree of freedom (0.06 or lower is good, with a 90 % interval), **SRMR** is the average standardised residual covariance (0.08 or lower). **Modification indices** (Sörbom 1989) estimate how much χ² would drop if a fixed parameter (a cross-loading or an error covariance) were freed. **Omega** is the reliability of the factor's sum score.

## Worked example
800 persons, six items, two correlated factors, and an error covariance between x0 and x3 that the model leaves out. The model fits less than perfectly (CFI below 1), and the largest modification index is exactly x0 ~~ x3; freeing it lowers χ² by about the index's value and the model then fits (p > 0.01). With three items on one factor the model is just identified: χ² is 0 and the loading equals √(s01·s02/s12).

## How to read the output
- **parameters**: `=~` rows are loadings, `~~` rows variances and covariances; `standardised` is on the correlation scale (loadings above 0.5 are usually wanted).
- **fit**: χ² with df and p, CFI, TLI, RMSEA with interval, SRMR.
- **reliability**: omega per factor (0.7 or higher) and the average variance extracted (0.5 or higher).
- **modification_indices**: candidates to free, largest first, with the expected change.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls
- χ² rejects almost every model with large samples; judge fit with the indices together.
- Only free a parameter when it makes substantive sense; chasing modification indices overfits the sample.
- Maximum likelihood assumes roughly normal items; with 2–4 answer categories the loadings are underestimated.
- Rows with a missing item are left out (listwise).

## References
- Jöreskog, K. G. (1969). A general approach to confirmatory maximum likelihood factor analysis. *Psychometrika*, 34(2), 183–202.
- Bollen, K. A. (1989). *Structural Equations with Latent Variables*. Wiley.
- Hu, L. & Bentler, P. M. (1999). Cutoff criteria for fit indexes in covariance structure analysis. *Structural Equation Modeling*, 6(1), 1–55.
- Sörbom, D. (1989). Model modification. *Psychometrika*, 54(3), 371–384.
- McDonald, R. P. (1999). *Test Theory: A Unified Treatment*. Erlbaum.

*Module `psy.cfa`.*
