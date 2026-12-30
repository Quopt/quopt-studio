<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Explain model

*Module `ml.explain`. Permutation importance and partial dependence.*

## What this step does

It shows which features a trained model relies on and how its prediction changes when a feature changes, for any kind of model.

## The theory

### Why explain

A model that predicts well may do so for the wrong reasons: a leaked feature, a proxy for something it should not use. Explanations let people check the model against what they know, and are often required when decisions affect people.

### Permutation importance

Shuffle one feature's column, so its link with the target is broken while its values stay the same, and measure how much the score (R² or accuracy) drops. Repeat and average. A large drop: the model needs this feature. Near zero: it does not (Breiman 2001; Fisher, Rudin & Dominici 2019). Two strongly correlated features share their importance: shuffling one leaves the other to stand in for it.

### Partial dependence

Give every row the same value of one feature, predict, and average; do that for a grid of values (Friedman 2001). The line shows the average effect of the feature with the others as they are. For a linear model it is a straight line with the coefficient as slope.

### Importance is not causation

The model shows what predicts, not what causes. Changing a feature in the world need not change the outcome the way the model does.

## Worked example

A linear model y = 3·x1 − 2·x2 + 1.5·(South) on 400 rows: shuffling x1 drops R² by about 1.5, x2 by about 0.6, region by about 0.07, the noise column by about 0. The partial dependence of x1 rises by 3 per unit; that of region lies 1.5 higher for South than for North.

## How to read the output

- *importance*: `importance` is the drop in score, `sd` its spread over the repeats, `base_score` the score before shuffling. Needs the target column in the data.
- *dependence*: per feature, `value` (and `value_number` for numbers) against the mean prediction or class probability; chart it as a line per feature.
- *about*: what the dependence shows (which class) and how many rows were used (all).

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It uses all rows, not a sample. Every feature takes extra reads, so with many features and rows this takes long: use fewer repeats or choose the features.

## Pitfalls

- Partial dependence averages: opposite effects in subgroups can cancel out.
- Grid values that never occur together with the other features (a 20-year-old with 30 years of work experience) make the line unreliable.
- Use test rows or new rows, not the training rows, for importance.

## References

- Breiman, L. (2001). Random forests. *Machine Learning*, 45(1), 5–32.
- Fisher, A., Rudin, C., & Dominici, F. (2019). All models are wrong, but many are useful. *Journal of Machine Learning Research*, 20(177), 1–81.
- Friedman, J. H. (2001). Greedy function approximation: a gradient boosting machine. *Annals of Statistics*, 29(5), 1189–1232.
- Molnar, C. (2022). *Interpretable machine learning* (2nd ed.). https://christophm.github.io/interpretable-ml-book/
