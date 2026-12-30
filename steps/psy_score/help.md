<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Score a test

*Module `psy.score`. From item answers to scale scores.*

## What this step does

For each scale you list its items. The step turns reversed items round, adds up (or averages) the items of each scale, and handles missing answers: with up to *max missing* missing answers a sum is **prorated**, otherwise the score is empty. For forced-choice tests, **ipsative** scoring counts per scale how often the person chose the option that belongs to it. *scales* summarises each scale, with Cronbach's alpha. A consistency check flags people who gave the same answer everywhere (or, for ipsative tests, whose scale scores do not add up).

## The theory

### Raw scores

A raw score is the sum of the item scores of a scale: the number of right answers, or the sum of the ratings on a 1–5 scale. It only gets meaning when compared with others: see *Build norm table*.

### Reversed items

Questionnaires mix positively and negatively worded items ("I enjoy parties", "I prefer to be alone") to catch people who agree with everything. A negatively worded item is reversed before adding: on a 1–5 scale, 5 becomes 1 (min + max − answer).

### Prorating missing answers

If one of ten items is missing, the sum of nine is too low. Prorating fills in the person's own mean for the missing item: sum = mean of the answered items × number of items. It is fair when few items are missing; test manuals say how many may be missing.

### Normative versus ipsative measurement

In a normal (normative) test every item is rated on its own, so a person can be high on all scales. In a **forced-choice** test (the EPPS, many work-style tests), every item makes the person choose between statements belonging to different scales. Each point for one scale is a point not given to another, so the scale scores of every person add up to the same number. Ipsative scores show which needs are strongest *within* a person, not how strong they are compared with other people. Correlations between ipsative scales are pushed negative, and alpha and factor analysis do not apply; Thurstonian IRT can recover normative scores (Phase 3).

## Worked example

Three items on a 1–5 scale, q3 reversed, at most one missing answer. A person answering 1, 2 and 5 scores 1 + 2 + (6 − 5) = 4. A person answering 3, missing and 3 scores (3 + 3) / 2 × 3 = 9. In a forced-choice test with three pairs, a person choosing A, B and A gets one point for each scale whose option those were; the scores add up to 3, the number of answered items.

## How to read the output

*data*: per scale a column with the score and one with the number of missing answers (and the consistency columns if asked). *scales*: items, persons scored, mean, sd, minimum, maximum and alpha.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every person needs only their own row; scores against the group mean take one extra read.

## Pitfalls

- Set the scale minimum and maximum when not every answer occurs in the data, or reversing goes wrong.
- A prorated score of someone who skipped half the items is a guess, not a measurement.

## References

- Edwards, A. L. (1959). *Edwards Personal Preference Schedule manual*. Psychological Corporation.
- Brown, A., & Maydeu-Olivares, A. (2013). How IRT can solve problems of ipsative data in forced-choice questionnaires. *Psychological Methods*, 18(1), 36–52.
- Evers, A., Lucassen, W., Meijer, R., & Sijtsma, K. (2010). *COTAN beoordelingssysteem voor de kwaliteit van tests*. NIP.
