<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Check scale reliability

*Module `stats.reliability`. Do the items of a scale measure the same thing?*

## What this step does

For the item columns of one scale (for example four statements answered 1–5) it gives Cronbach's alpha and the standardised alpha (*summary*), and per item the mean, the standard deviation, the corrected item-total correlation and alpha if the item were deleted (*items*), as SPSS Reliability. Items worded the other way round are reversed first (min + max − value). Rows with a missing item are left out.

## The theory

### Constructs and scales

A construct such as job satisfaction cannot be measured with one question; a scale adds several items. Likert items ask how much someone agrees, usually on 5 or 7 points.

### Reliability versus validity

Reliable means consistent: the items agree with each other and the score would be similar next week. Valid means it measures what it should. A scale can be reliable and measure the wrong thing.

### Cronbach's alpha

α = k / (k − 1) × (1 − sum of item variances / variance of the total score). When items agree, the total varies much more than the items on their own and α approaches 1. Rules of thumb: 0.7 acceptable for research, 0.8 good, 0.9 for decisions about individuals.

### Its limits

Alpha rises with the number of items, so a long scale can have a high alpha with weak items. It assumes every item weighs the same (tau-equivalence); McDonald's omega does not. A very high alpha (above 0.95) can mean redundant items.

## Worked example

Six people answer four items (rows 4 5 4 5, 2 2 3 2, 5 4 5 5, 3 3 2 3, 4 4 4 3 and 1 2 1 2): the item variances add up to 7.67 and the variance of the total score is 26.8, so alpha = 4/3 × (1 − 7.67/26.8) = 0.95. The corrected item-total correlation shows how well each item goes with the rest; an item with a low one, whose deletion raises alpha, is a candidate to drop or to reverse.

## How to read the output

*summary*: alpha, standardised alpha, number of items and rows used. *items*: reversed items are marked; alpha_if_deleted above the overall alpha points at a weak item.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- Forgetting to reverse negatively worded items gives a low or negative alpha.
- Alpha does not show that a scale is one-dimensional; a factor analysis does.
- Alpha is not valid for ipsative (forced-choice) scales.

## References

- Cronbach, L. J. (1951). Coefficient alpha and the internal structure of tests. *Psychometrika*, 16(3), 297–334.
- McDonald, R. P. (1999). *Test Theory: A Unified Treatment*. Erlbaum.
- Nunnally, J. C., & Bernstein, I. H. (1994). *Psychometric Theory* (3rd ed.). McGraw-Hill.
