<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Explain the spread of an outcome over many runs

*Module `sim.explain_spread`. Ranks the inputs that were varied over many runs (Monte Carlo, sensitivity analysis, designed experiment) by how much of the outcome's spread they cause. The why-analysis of an uncertain outcome.*

## What this step does

It reads a table of runs, one row per run with the inputs that were varied and the outcome, such as the `runs` of `sim.sensitivity` or the `results` of `sim.experiment_design`, and answers "which uncertainty matters most?":

- the outcome's mean, standard deviation and 5th to 95th percentile;
- per input its **standardised regression coefficient** (SRC) and its share of the variance, its **Spearman rank correlation** with the outcome, and a **tornado** row: the outcome on the fitted line with that input at its 5th and at its 95th percentile, the other inputs at their mean;
- R², the part of the spread that a straight line in the inputs explains.

From the `sensitivity` output of `sim.monte_carlo` (the rank correlation of every varied constant with every output) it ranks the inputs by |ρ|.

The assistant's tool `explain_spread` runs this step on a Monte Carlo, sensitivity or experiment step; for the scenarios of a model it ranks the scenarios by how far they move a variable from the base, with what each scenario changes.

## The theory

Put the outcome and every input in standard deviations and fit a straight line: the coefficients are the SRCs. When the inputs were drawn independently, as in a Monte Carlo, SRC² is the share of the outcome's variance that comes from that input, and the shares add up to R². When R² is high (above 0.9) the ranking is reliable; when it is low the outcome depends on the inputs in curves or in combinations, or on chance between seeds, and the Spearman correlation (which only asks whether a higher input gives a higher outcome) or a variance-based method (Sobol, in `sim.sensitivity`) says more.

## Worked example

The customer model of models/showcase/simulation-steps.qs, with a sensitivity analysis of 50 runs on four constants. The number of customers at the end has a mean of 5,913 and a standard deviation of 2,919. A straight line explains 95% of the variance. Marketing comes first: SRC +0.81, 65% of the variance; from 10,000 to 30,000 it moves the customers from 3,422 to 9,865. Then the churn rate (21%), the cost per customer (12%) and the referral rate (3%).

## How to read the result

- `text`: the explanation as short lines, for the assistant and the notebook.
- `influence`, from runs: per input, most influential first, `src`, `variance_share_pct`, `spearman_r`, the input's 5th and 95th percentile (`input_p5`, `input_p95`), the outcome there on the fitted line (`output_at_p5`, `output_at_p95`) and the `swing` between them (the bar of a tornado chart).
- `influence`, from Monte Carlo correlations: per input `spearman_r` and `share_pct`, its ρ² as a share of all ρ².

## Pitfalls

- Shares hold for the ranges that were drawn: a wider range for an input makes it look more important.
- Correlated inputs share their influence; the SRCs then split it in a way that is hard to read.
- With few runs per input the ranking of two close inputs is chance.

## References

- Saltelli, A. et al. (2008). *Global Sensitivity Analysis. The Primer*, chapter 1 (SRC and the linear model).
- Helton, J. C. and Davis, F. J. (2003). Latin hypercube sampling and the propagation of uncertainty. *Reliability Engineering & System Safety* 81(1).
