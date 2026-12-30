<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run Monte Carlo

*Module `sim.monte_carlo`. Uncertainty in the constants of a model, carried through to its results.*

## What this step does

It runs a simulation model many times. In every run the constants you name get a value drawn from a distribution you choose. The step collects all runs and gives, per time point, the median and the 5th and 95th percentile of every output (a *fan chart*), a summary with the mean and its confidence interval, the drawn values, and which uncertain constant matters most. Connect its input *model* to any output of a System dynamics or Discrete events step; the step runs that model again itself.

## The theory

### Why one run is not enough

A model's constants are rarely known exactly: a birth rate is estimated, a delay is a guess between 4 and 8 weeks. One run with the best guesses gives one line, which looks more certain than it is. *Uncertainty propagation* asks: if the inputs are this uncertain, how uncertain is the result?

### Distributions

- **Uniform (min, max)**: every value in the range equally likely: "somewhere between 4 and 8".
- **Triangular (min, mode, max)**: a most likely value with limits, the usual choice for expert guesses.
- **Normal (mean, sd)**: symmetric around an estimate, such as a measured value with its standard error.
- **Lognormal (mean, sd)**: only positive values, skewed to the right: durations, prices, rates. The step takes the mean and sd of the variable itself.

### Random and Latin hypercube sampling

Random draws can, by chance, leave parts of a distribution empty. **Latin hypercube** sampling (McKay, Beckman & Conover 1979) cuts every distribution into as many equally likely slices as there are runs and uses each slice exactly once, in a random order per constant. The percentiles settle with far fewer runs.

### Percentile bands

Per time point the step sorts the runs and reads the 5th, 50th and 95th percentile: 90 % of the runs lie inside the band. The band shows where the model *could* go given the uncertain inputs; it is not a forecast interval of the real world, because the model's structure itself is also uncertain.

### How many runs

The 5th and 95th percentile need more runs than the mean. 200 runs give stable bands for most models; run again with another seed: if the bands hardly move, there are enough.

### Which constant matters

The *sensitivity* output gives the Spearman rank correlation of every varied constant with every output at the end. A value near ±1 means that constant drives the outcome; near 0 that its uncertainty hardly matters. That tells you where better data pay off.

## Worked example

The bathtub fills at 10 to 14 litres a minute (uniform). With 50 Latin hypercube runs, each of the 50 slices of [10, 14] is used once. The water after 60 minutes is proportional to the tap flow, so the median band is the base run scaled by the median tap flow divided by 12, and the rank correlation of tap flow with water is exactly 1.

## How to read the output

*bands*: for a chart, plot the `_p5`, `_p50` and `_p95` columns of an output against time. *summary*: one row per time and output, with mean, sd, confidence interval of the mean and five percentiles. *draws*: the value of every constant in every run. *inputs*: the distributions as drawn, with the model's own value. *sensitivity*: which constants matter most.

## Pitfalls

- A band is about the inputs you varied, not about everything that is uncertain.
- Constants that move together (a high birth rate with a high death rate) should not be drawn independently; vary one and derive the other in the model.
- For a random model the step also gives every run its own seed, so the band holds chance as well; switch *vary seed* off to see only the effect of the constants.

## References

- McKay, M. D., Beckman, R. J., & Conover, W. J. (1979). A comparison of three methods for selecting values of input variables in the analysis of output from a computer code. *Technometrics*, 21(2), 239–245.
- Saltelli, A., et al. (2008). *Global Sensitivity Analysis: The Primer*. Wiley.
- Sterman, J. D. (2000). *Business Dynamics*, §21.4 Sensitivity analysis. McGraw-Hill.
