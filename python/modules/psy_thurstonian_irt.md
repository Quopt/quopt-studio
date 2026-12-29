<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Score forced-choice test

## What this step does
Scores questionnaires where people must choose between two statements, such as the Edwards Personal Preference Schedule (EPPS). The classical score (how often a trait's statements were chosen) is ipsative: it only says which traits a person prefers relative to their other traits, and everybody's totals add up to the same number. This step estimates normative scores, which can be compared between people.

## The theory
Thurstone's law of comparative judgement: a person picks statement a over b when its utility is higher. Each statement's utility is t_i = μ_i + λ_i·η_s(i) + ε_i, with η the person's trait for the statement's scale. For a pair l:

P(a chosen) = Φ((−γ_l + λ_a η_a − λ_b η_b) / √2)

with γ_l the pair's threshold (Brown & Maydeu-Olivares 2011). A statement in several pairs keeps one loading; negatively keyed statements get negative loadings. Mixing positively and negatively keyed statements is what lets the model recover the overall trait level. The step estimates all person scores and item parameters together by maximum a posteriori with traits ~ N(0, Φ), re-estimating the trait correlations Φ between rounds. Each score gets a standard error from the curvature of its posterior, and each trait a reliability.

## Worked example
A synthetic EPPS-like set: 700 persons, five needs, six statements per need (half negatively keyed), 50 pairs between needs. The estimated scores correlate above 0.75 with the true traits, and a person's mean over the traits (their overall level) is recovered too. With only positively keyed statements the ipsative totals have zero spread: everybody gets the same total, which is exactly why ipsative scores cannot compare people.

## How to read the output
- **scores**: per person and trait the normative `score` (a z scale), its `se` and the classical `ipsative_score` for comparison.
- **traits**: reliability per trait (from the scores and their standard errors).
- **items**: the loading per statement; its sign should follow the key.
- **pairs**: thresholds and the observed against the predicted share choosing the first statement (large gaps point to badly fitting pairs).
- **correlations**: the trait correlations.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. In every round it finds the best scores person by person and then improves the items. There is no limit on the number of rows, and the step never takes a sample by itself. This is a heavy model: count on about a second per thousand people for one read, and longer in the browser.

## Pitfalls
- With only positively keyed statements the overall level is hardly identified; scores are then still mostly relative.
- Pairs within one scale are not supported in this version.
- Few pairs per trait give low reliability; the EPPS has many (15 needs, 225 pairs).
- The answer table needs one column per pair, named as in the design's `pair` column, with 1 for the first statement.

## References
- Brown, A. & Maydeu-Olivares, A. (2011). Item response modeling of forced-choice questionnaires. *Educational and Psychological Measurement*, 71(3), 460–502.
- Brown, A. & Maydeu-Olivares, A. (2013). How IRT can solve problems of ipsative data in forced-choice questionnaires. *Psychological Methods*, 18(1), 36–52.
- Thurstone, L. L. (1927). A law of comparative judgment. *Psychological Review*, 34(4), 273–286.
- Hicks, L. E. (1970). Some properties of ipsative, normative, and forced-choice normative measures. *Psychological Bulletin*, 74(3), 167–184.
- Edwards, A. L. (1959). *Edwards Personal Preference Schedule*. Psychological Corporation.

*Module `psy.thurstonian_irt`.*
