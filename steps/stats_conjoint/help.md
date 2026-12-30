<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Analyse conjoint experiment

*Module `stats.conjoint`. Which features make people choose a candidate or a policy?*

## What this step does

In a conjoint survey, respondents choose between profiles (two candidates, two policy packages) whose features are drawn at random: age, party, experience, cost. This step estimates how much each feature level changes the chance that a profile is chosen (the average marginal component effect, AMCE), the share of profiles with each level that were chosen (marginal means), and how two subgroups differ.

## The theory

### Conjoint experiments

Asking people directly what matters invites socially desirable answers. In a conjoint experiment they choose between whole profiles, and the features vary at random from task to task. Because every feature is randomised independently, the effect of each one can be separated from the others (Hainmueller, Hopkins & Yamamoto 2014).

### Randomised attributes

Each profile's level of each attribute is drawn independently, so on average the profiles with a level and those without differ only in that level. The data have one row per profile shown, with whether it was chosen.

### AMCE

The AMCE of a level is the average change in the chance of being chosen when a profile has that level instead of the reference level, averaged over all other attributes. With independent randomisation it is the coefficient of the level's dummy in a linear regression of chosen on all attribute dummies. Each respondent answers several tasks, so standard errors are clustered by respondent.

### Marginal means

The marginal mean of a level is the share of profiles with that level that were chosen. In a task with two profiles, one is always chosen, so the marginal means average 0.5. They do not depend on a reference level, which makes them easier to read and to compare (Leeper, Hobolt & Tilley 2020).

### Subgroup comparisons and their pitfalls

Do the young prefer younger candidates more than the old do? Comparing AMCEs between groups can mislead, because an AMCE is a difference from the reference level, and the groups may differ in how much they like the reference level itself. Compare marginal means instead; the step gives the difference per level and its test.

## Worked example

300 respondents, 5 tasks of two profiles each, with age (40, 55, 70), party (left, right) and experience (none, mayor). Experience as mayor raises the chance of being chosen by 0.12 in the simulation; the step's AMCE lies within 0.04 of that, and it equals statsmodels' OLS with respondent-clustered errors in estimate and standard error (tested). The marginal means of each attribute average 0.5. Young respondents give the 40-year-old candidate an extra bonus; the subgroup comparison finds the difference clearly.

## How to read the output

- **amce**: per attribute level the effect against the reference level (0 for the reference itself), with standard error, p and interval. Chart them as dots with intervals, grouped by attribute.
- **marginal_means**: per level the share chosen, with interval.
- **subgroups**: per level both groups' marginal means, their difference and p.
- **summary**: respondents, tasks and profiles.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- Attributes must be randomised independently; restrictions (no 30-year-old with 40 years of experience) change the AMCE's meaning.
- An AMCE is an average over respondents; a zero AMCE can hide two groups pulling in opposite directions.
- Too many attributes tire respondents; seven or eight is a common maximum.
- Results are about choices between hypothetical profiles, not real votes.

## References

- Hainmueller, J., Hopkins, D. J., & Yamamoto, T. (2014). Causal inference in conjoint analysis: Understanding multidimensional choices via stated preference experiments. *Political Analysis*, 22(1), 1–30.
- Leeper, T. J., Hobolt, S. B., & Tilley, J. (2020). Measuring subgroup preferences in conjoint experiments. *Political Analysis*, 28(2), 207–221.
- Bansak, K., Hainmueller, J., Hopkins, D. J., & Yamamoto, T. (2021). Conjoint survey experiments. In *Advances in experimental political science* (pp. 19–41). Cambridge University Press.
