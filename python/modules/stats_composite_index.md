<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Build composite indicator

*Module `stats.composite_index`. Many indicators into one index, and how firm the ranking is.*

## What this step does

It combines several indicators into one index, like a well-being monitor or a liveability score: it turns indicators where lower is better around, puts them on one scale, weights them and adds them up. It gives every unit its index and rank, each indicator's contribution, and how much the ranking changes under other weights or when one indicator is left out.

## The theory

### Composite indicators

A composite indicator summarises a complex idea (well-being, competitiveness) in one number, which makes it easy to communicate and easy to misread. The OECD/JRC handbook (2008) lists the choices that shape the result: which indicators, how to normalise, how to weight, how to aggregate. Each is a choice, not a fact; the step makes them visible.

### Normalisation

Indicators come in different units (euros, percentages, counts). **min_max** maps each to 0–100 (worst to best); **z_score** to standard deviations from the mean; **rank** to the position; **distance_to_best** to a percentage of the best value. Indicators where lower is better are turned round first.

### Weighting choices and their effect

**Equal** weights are the most common and the easiest to explain, but they still imply a choice: an indicator split into two sub-indicators counts twice. **PCA** weights follow the indicators' common variation (Nicoletti et al. 2000): indicators that move together with others get more weight, which rewards redundancy as much as importance. **Given** weights come from experts or a public consultation.

### Aggregation

The arithmetic mean lets a high score compensate fully for a low one. The geometric mean (of the 0–100 scores shifted to 1–101) compensates less: a region cannot make up for very poor safety with high income.

### Sensitivity of rankings

The step recomputes the ranking with the other weightings and with each indicator left out, and reports the mean and largest rank shift and who comes first. A unit that moves ten places under a reasonable alternative should not be presented as clearly better or worse.

## Worked example

Regions A, B, C with income 20, 30, 40 and crime 5, 1, 3 (lower is better). Min–max: income 0, 50, 100; crime turned round 0, 100, 50. Equal weights give 0, 75, 75: B and C tie. With weights 3 for income and 1 for crime, C scores 87.5 and B 62.5. The geometric mean gives B and C √(51 × 101) − 1 ≈ 70.8 each and A 0.

## How to read the output

- **index**: per unit the index, its rank and each indicator's contribution (normalised value × weight).
- **weights**: per indicator its weight, direction and correlation with the index; a weight that is high but a correlation near zero means the indicator hardly drives differences.
- **sensitivity**: per alternative the mean and largest rank shift and who comes first.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- Indicators that measure the same thing twice get double weight in effect.
- Min–max depends on the extremes: one outlier squeezes all the others together.
- An index hides trade-offs: show the indicators next to it.
- Rank differences of a few places are usually within the uncertainty.

## References

- OECD & JRC (2008). *Handbook on constructing composite indicators: Methodology and user guide*. OECD Publishing.
- Nicoletti, G., Scarpetta, S., & Boylaud, O. (2000). Summary indicators of product market regulation with an extension to employment protection legislation. *OECD Economics Department Working Papers*, 226.
- Saisana, M., Saltelli, A., & Tarantola, S. (2005). Uncertainty and sensitivity analysis techniques as tools for the quality assessment of composite indicators. *Journal of the Royal Statistical Society A*, 168(2), 307–323.
