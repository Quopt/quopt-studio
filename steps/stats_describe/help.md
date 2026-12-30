<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Describe (statistics)

*Module `stats.describe`. For every numeric column: how many values there are, how many are missing, the mean, the standard deviation, the smallest and largest value and the sum, optionally per group.*

## What this step does

It reads the table once, row by row, and keeps a few running totals per column. At the end it reports, per column (and per group if you choose a *group by* column):

| Output | Meaning |
|---|---|
| `count` | values that are present |
| `missing` | values that are missing (left out of everything else) |
| `mean` | the average |
| `std` | the sample standard deviation |
| `min`, `max` | the smallest and largest value |
| `sum` | all values added up |

## The theory

### Why describe at all?

Before you compare, test or model anything, you need to know what is in the data. A description answers four questions: *how many* (count, missing), *where is the middle* (mean), *how spread out is it* (standard deviation, min and max) and *how big is it in total* (sum). Most mistakes in analysis are found here: a column that is mostly missing, a minimum of −99997 that is really a code for "unknown", a maximum ten times larger than the rest.

### The mean: the balance point

The mean of *n* values x₁ … xₙ is

  x̄ = (x₁ + x₂ + … + xₙ) / n

Picture the values as weights on a plank: the mean is where the plank balances. That is also its weakness. One very large value moves the balance point a lot. Average income is higher than what most people earn, because a few very high incomes pull it up. When the data are skewed like that, the **median** (the middle value when sorted) tells you more about a typical case; the median and quartiles come with the next version of this step.

### The standard deviation: a typical distance from the mean

Each value lies some distance from the mean: xᵢ − x̄. Some distances are positive, some negative, and they always add up to zero, so we square them, average the squares and take the square root:

  s = √( Σ (xᵢ − x̄)² / (n − 1) )

Roughly: *s* is how far a typical value lies from the mean, in the same unit as the data. For data that are roughly bell-shaped, about two thirds of the values lie within one *s* of the mean and about 95 % within two.

**Why n − 1 and not n?** The mean x̄ was computed from the same data, so the values lie a little closer to x̄ than to the true mean of the population they come from. Dividing by *n − 1* instead of *n* corrects that (Bessel's correction). This is the *sample* standard deviation, the one SPSS, Excel's `STDEV.S` and most statistics books report. With a single value it is undefined, so this step leaves it empty when count < 2.

### Missing values

A missing value is not zero. If 3 of 10 people did not answer a question about income, the mean is over the 7 who did, and `missing` = 3 tells you so. Always look at `missing` before trusting a mean: if the people who did not answer differ from those who did, the mean is biased, and no formula can fix that.

### Per group

With *group by* (for example province), every statistic is computed separately per group. That is the first step of every comparison: "is the mean in Utrecht higher than in Groningen?" Missing group values form their own group, so nothing silently disappears.

### One pass, any size

The step does not keep the data in memory. It updates a count, a sum and a running sum of squared distances (Welford's method, which stays accurate where the naive "sum of squares minus square of sum" formula loses digits) as the rows stream past. That is why it works on files of millions of rows.

## Worked example

Five households have incomes (thousand euro) 30, 35, 40, 45 and 150.

- count = 5, missing = 0, sum = 300
- mean = 300 / 5 = **60**
- distances from the mean: −30, −25, −20, −15, 90; squares: 900, 625, 400, 225, 8100; sum 10 250
- s = √(10 250 / 4) = √2562.5 ≈ **50.6**
- min = 30, max = 150

Four of the five households earn less than the mean of 60. The one household with 150 pulls both the mean and the standard deviation up. Seeing a large *s* next to a max far above the mean is the signal to look at the distribution, not just the mean.

## How to read the result

- Compare `count + missing` with the number of rows you expected.
- Check `min` and `max` for impossible values (negative ages, codes like −99995).
- A `std` that is large compared with the `mean` means the data are spread out or skewed; the mean alone is then a poor summary.
- Per group: compare means only between groups with a reasonable `count`; a mean of 3 values says little.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. One read is enough.

## Pitfalls

- **Codes as numbers.** Statistical offices often store "unknown" as −99997 or similar. Declare them as missing values when reading the data, or every mean is wrong.
- **Mean of means.** The mean of province means is not the national mean unless every province has the same number of people.
- **Text columns** are not described; a number stored as text ("1.234,5") must be converted first.

## References

- Freedman, Pisani and Purves, *Statistics*, 4th ed., chapters 4–5 (average and standard deviation), Norton, 2007.
- Welford, B. P. (1962). Note on a method for calculating corrected sums of squares and products. *Technometrics* 4(3), 419–420.
