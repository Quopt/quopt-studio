<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Compare norm versions

## What this step does
Puts an old norm table next to a new one. For every norm group and raw score it shows the old and the new norm score, the shift, and whether a person with that raw score lands in another category (for T-scores: very low, low, average, high, very high). It answers the question every renorming raises: how many people get a different result?

## The theory
Both tables are matched on the norm group columns and the raw score. The categories follow the usual bands of the scale: T below 30 very low, 30–40 low, 40–60 average, 60–70 high, above 70 very high (IQ: 70, 85, 115, 130; stanine and sten their own bands). Give your own boundaries with `cuts`. When the new table has a count column `n` (as **Build norm table** gives it), the mean shift and the share that changes category are weighted by how often each raw score occurs, so they estimate shares of people rather than of raw scores.

## Worked example
Men, raw score 3: old T 55, new T 61. The category moves from average to high. If 40 of 100 men in the new sample have raw score 3, the share changing category for men is 0.4. Women, whose norms did not move, show a shift of 0 and a share of 0.

## How to read the output
- **comparison**: one row per norm group and raw score; filter on `category_changed = yes` to see where results flip.
- **summary**: per norm group the mean and largest shift and the share changing category.
- **checks**: raw scores found in only one table (a changed score range, or groups that do not match).

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls
- The groups must have the same names in both tables; otherwise everything shows up as only old or only new.
- A shift of a few T points is normal sampling noise in small norm groups; look at the norm groups' sizes.
- The share changing category depends on where the boundaries are; use the boundaries your report uses.

## References
- American Educational Research Association, APA & NCME (2014). *Standards for Educational and Psychological Testing*, chapter 5 (scores, scales, norms).
- Evers, A., Lucassen, W., Meijer, R. & Sijtsma, K. (2010). *COTAN beoordelingssysteem voor de kwaliteit van tests*. NIP.
- Flynn, J. R. (1987). Massive IQ gains in 14 nations. *Psychological Bulletin*, 101(2), 171–191.

*Module `psy.norm_compare`.*
