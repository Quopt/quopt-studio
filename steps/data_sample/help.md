<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Sample rows

*Module `data.sample`. The first n rows, a random n rows, or a random share of the rows.*

## What this step does

It keeps a part of the rows: the **first** n (a peek), **random** n rows drawn without replacement, or a random **share** (0.1 is 10 %). With *by* it does this per group, so every group is in the sample (a **stratified** sample). The **seed** fixes the draw: the same seed gives the same rows every run. The kept rows stay in their original order.

## The theory

### Random sampling

In a **simple random sample** every row has the same chance to be chosen, and every set of n rows too. That is what makes it possible to say how far a mean of the sample may be from the mean of all rows. A sample is useful when the full data are too large to try things on, or when only a sample can be checked by hand.

### Why "the first 1,000 rows" is not a sample

Files are often sorted: by region, by date, by size. The first rows may all come from one province or one year. Use *first* to see what the data look like, never to estimate anything.

### Stratified sampling

When groups differ in size, a simple random sample may hold few rows of a small group, or none. Sampling **per group** guarantees each group its share and makes estimates per group and overall more precise when the groups differ (Cochran, 1977). With *share* every group gets the same share; with *n* every group gets n rows, so small groups are over-represented: weight them back when you estimate totals.

### Seeds and reproducibility

A computer draws "random" numbers from a formula that starts at a seed. The same seed gives the same draw, so a result can be checked and repeated; another seed gives another sample. Report the seed.

### Sample size and precision

The standard error of a mean is the standard deviation divided by √n: four times as many rows halve the error. Without replacement from N rows it is a little smaller, by the factor √((N − n) / (N − 1)).

## Worked example

From the numbers 0 to 999 (mean 499.5, standard deviation 288.7) a random sample of 200 has a standard error of 288.7 / √200 × √(800 / 999) = 18.3. So its mean lies within about 37 (two standard errors) of 499.5 in 95 of 100 samples. A 5 % share per group from groups of 600 and 400 rows gives 30 and 20 rows.

## How to read the output

The input's columns, fewer rows, in their original order. The run report shows the rows in and out.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the sample is the one you choose here. The same seed gives the same rows, wherever a block ends.

## Pitfalls

- *first* is not random.
- A sample of 100 from a group of 20 is the whole group: n is a maximum.
- Changing the seed after seeing a result, until the result looks better, is cheating.

## References

- Cochran, W. G. (1977). *Sampling Techniques* (3rd ed.). Wiley.
- Lohr, S. L. (2019). *Sampling: Design and Analysis* (2nd ed.). CRC Press.
