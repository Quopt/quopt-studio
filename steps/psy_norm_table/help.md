<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Build norm table

*Module `psy.norm_table`. Raw scores to percentiles, T-scores, stanines and more, per norm group.*

## What this step does

From a norm sample it makes a table that turns every raw score into a **percentile rank**, **z**, **T** (mean 50, sd 10), **stanine** (1–9), **sten** (1–10) and **IQ scale** (mean 100, sd 15), per norm group (for example sex and age band), weighted if you give a weight. Every person also gets their own norm scores. *groups* warns about norm groups that are too small.

## The theory

### Norm-referenced scores

A raw score of 23 says nothing on its own. A norm compares it with a reference group: "higher than 80 % of women aged 18–25". The norm group must be the group the person is compared with.

### Percentile ranks: the mid-point definition

The percentile rank of a score is the percentage of the norm group below it, plus half of those with exactly that score: 100 × (below + ½ equal) / n. Counting half of the equal scores keeps the scale symmetric.

### Normalised versus linear scores

**Linear** z-scores, (x − mean) / sd, keep the shape of the raw distribution: on a skewed test, T = 70 does not mean the top 2 %. **Normalised** scores first take the percentile rank and then the z that a normal distribution has at that percentile (the area transformation): T = 70 always means the top 2.3 %. Most Dutch test manuals use normalised scores.

### Stanines and stens

Stanines (standard nines) split the scale in nine classes of half an sd, with 5 in the middle (−0.25 < z < 0.25); stens split it in ten classes of half an sd. Coarse classes stop people from reading too much into small differences.

### Representativeness and weighting

A norm sample must look like the population: if it has too many highly educated people, weight it to the population margins (for example CBS figures by sex, age and education) with *Weight cases* or a weight column.

### How large a norm group must be

The COTAN rates a norm group of fewer than 300 people as insufficient for important decisions, 300–400 as sufficient and more as good. The minimum here (default 100) only produces a warning.

## Worked example

Eight people score 10, 12, 12, 14, 15, 15, 15 and 18. For a raw score of 12, one person is below and two are equal: PR = 100 × (1 + 1) / 8 = 25. The normal distribution has z = −0.67 at the 25th percentile, so T = 43.3, stanine 4 and sten 4. A raw score of 11 occurs in nobody, but is listed: PR = 12.5.

## How to read the output

*norms*: per group and raw score the number of people, the cumulative %, the percentile rank and the norm scores. *data*: each person's score_percentile, score_z, score_T, score_stanine, score_sten and score_IQ. *groups*: n, sum of weights, mean, sd and a warning.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It counts the people per raw score, so the memory grows with the number of different scores, not with the number of people. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Norms age: populations change (the Flynn effect for ability tests). Note the year of the norm sample.
- The extremes of a norm table rest on few people; percentile ranks are clipped to 0.1–99.9 for z.

## References

- Crocker, L., & Algina, J. (1986). *Introduction to Classical and Modern Test Theory*. Holt, Rinehart and Winston. Chapter 19.
- Evers, A., Lucassen, W., Meijer, R., & Sijtsma, K. (2010). *COTAN beoordelingssysteem voor de kwaliteit van tests*. NIP.
- Angoff, W. H. (1971). Scales, norms, and equivalent scores. In R. L. Thorndike (Ed.), *Educational Measurement* (2nd ed.). American Council on Education.
