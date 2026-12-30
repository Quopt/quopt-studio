<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Analyse sensitivity

*Module `sim.sensitivity`. Which constants of a model matter for an outcome.*

## What this step does

A model has many constants, and most are uncertain. This step tells which ones matter for one outcome, such as the population in 2100 or the mean waiting time. Connect its input to an output of a simulation step (System dynamics, Discrete events, Agents, Supply chain or World3), give each constant a range, and choose a method. The step runs the model again for every point and ranks the constants. With more than one worker, the page splits the runs over the workers.

## The theory

### Local and global sensitivity

Local sensitivity changes one constant a little around its value: the derivative. It is cheap, but it says nothing about the rest of the range or about constants that only matter together. Global methods vary all constants over their whole ranges at once (Saltelli et al. 2008).

### One at a time and the tornado chart

Each constant is set to its low and then its high value, with the others at the model's value. The swing |y(high) − y(low)| orders the bars of a tornado chart. Simple and easy to explain, but it misses interactions: if two constants only matter together, each swing looks small.

### Morris screening

Morris (1991) walks r random paths through a grid of p levels per constant, changing one constant per step by Δ = p / (2(p − 1)) of its range. Each step gives an elementary effect: the change in the outcome divided by Δ. Per constant, μ* (the mean of the absolute effects, Campolongo et al. 2007) measures importance and σ (their spread) shows non-linearity or interaction. The effects are per whole range of the constant, so they can be compared. It needs only r × (k + 1) runs for k constants, so it suits screening many constants.

### Sobol indices

Sobol indices split the variance of the outcome. The first-order index S_i is the share explained by constant i alone; the total index ST_i also counts every interaction with others. ST_i close to 0 means the constant can be fixed at any value in its range. The step uses Saltelli's scheme: two sample matrices A and B from a scrambled Sobol sequence, and for each constant A with that column taken from B, so N × (k + 2) runs; S_i by Saltelli et al. (2010), ST_i by Jansen (1999), and 95 % intervals by bootstrap. The indices sum to at most 1 (first-order) and at least 1 (total) up to sampling error.

## Worked example

The Ishigami function y = sin x₁ + 7 sin² x₂ + 0.1 x₃⁴ sin x₁, every x in [−π, π], is the standard test. Its exact indices are S = 0.314, 0.442, 0 and ST = 0.558, 0.442, 0.244. With N = 2,048 (10,240 runs) the step gets each within 0.03. x₃ has first-order index 0 but total index 0.24: it acts only together with x₁, which one-at-a-time would miss.

## How to read the output

- **indices**, most important first: for one at a time the low and high outcome and the swing; for Morris μ, μ* and σ; for Sobol first-order and total indices with 95 % intervals.
- **runs**: the value of every constant in every run and the outcome, for a scatter plot of outcome against each constant.
- A constant with a total index or μ* near zero hardly matters within its range.

## Pitfalls

- The result depends on the ranges: a constant with a narrow range looks unimportant. Choose ranges you believe.
- Sobol needs many runs; start with Morris to find the few constants worth a Sobol analysis.
- A random model adds noise: the step uses the same seed in every run (common random numbers), but noise still enters the indices.
- Negative first-order estimates near zero are sampling error: read them as zero.

## References

- Saltelli, A., Ratto, M., Andres, T., Campolongo, F., Cariboni, J., Gatelli, D., Saisana, M., & Tarantola, S. (2008). *Global sensitivity analysis: The primer*. Wiley.
- Saltelli, A., Annoni, P., Azzini, I., Campolongo, F., Ratto, M., & Tarantola, S. (2010). Variance based sensitivity analysis of model output. *Computer Physics Communications*, 181(2), 259–270.
- Morris, M. D. (1991). Factorial sampling plans for preliminary computational experiments. *Technometrics*, 33(2), 161–174.
- Campolongo, F., Cariboni, J., & Saltelli, A. (2007). An effective screening design for sensitivity analysis of large models. *Environmental Modelling & Software*, 22(10), 1509–1518.
- Jansen, M. J. W. (1999). Analysis of variance designs for model output. *Computer Physics Communications*, 117(1–2), 35–43.
