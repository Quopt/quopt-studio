<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Group and aggregate

*Module `stats.aggregate`. Splits the rows into groups and computes one summary number per group: a count, total, mean, median, minimum, maximum, spread or share.*

## What this step does

*group by* names the columns whose combinations form the groups, for example `province`, or `province` and `year`. *aggregates* lists what to compute, one row each: a function (`count`, `count_distinct`, `missing`, `sum`, `mean`, `median`, `min`, `max`, `std`, `share`), the column it works on, and optionally a name for the result. The result has one row per group, ordered by the group values; rows with a missing group value form their own group, at the end. Without *group by* you get one row for the whole table. *weight* lets every row count as many times as its weight, and *totals* adds a last row over all rows.

## The theory

### Split, apply, combine

Almost every summary table is made in three moves, which Hadley Wickham called **split–apply–combine**:

1. **split** the rows into groups by the values of one or more columns;
2. **apply** a summary to each group separately;
3. **combine** the results into a new, smaller table.

It is the same as *GROUP BY* in SQL, a pivot table in a spreadsheet, *Aggregate* in SPSS and the *Group* recipe in Dataiku. The new table is about **groups**, not about the individual rows any more.

### Mean versus median

The **mean** is the sum divided by the count. The **median** is the middle value when the values are sorted: half of the rows are below it, half above. With an even number of values it is the average of the two middle ones.

They tell different stories when the distribution is **skewed**. Incomes are a classic example: a few very high incomes pull the mean up, while the median stays with the typical person. Five incomes of 20, 25, 30, 35 and 390 thousand euro have a mean of 100 but a median of 30; four of the five people earn far below the "average". When mean and median differ a lot, report both, or the median.

### Weighted means

In survey data a row often stands for many people: a respondent with weight 2,500 represents 2,500 inhabitants. The weighted mean is

  mean = Σ (w · x) / Σ w

Without the weights, groups that were over-sampled count too heavily. With *weight* set, count becomes the sum of the weights (the estimated number of people), sum becomes Σ w·x and the median becomes the **weighted median**: the smallest value at which the accumulated weight reaches half of the total weight.

### Why an average of averages is wrong

Suppose region A has 100 people with a mean income of 30, and region B 900 people with a mean of 50. The mean over everyone is (100·30 + 900·50) / 1,000 = 48, not (30 + 50) / 2 = 40. Averaging averages gives each group the same say, however many people it has. Compute the overall mean from the rows (the *totals* row does this), or weight the group means by their counts.

The same trap catches shares and percentages: a mean of percentages is not the overall percentage. And it explains **Simpson's paradox**, where a difference that holds within every group reverses in the total, because the groups have different sizes.

### Missing values are counted, not guessed

Each statistic leaves missing values out: the mean of 30, 60 and an unknown value is 45, the mean of the two known values. `count` with a column counts the known values, and `missing` counts the unknown ones. Always look at both: a mean based on 2 of 3 rows is less certain than it looks, and if the missing rows differ systematically from the others (high incomes are more often unreported, for instance), the mean is biased.

### The ecological fallacy

A table of groups tells you about groups. If municipalities with more students have a higher mean income, that does not show that students have high incomes. W. S. Robinson showed in 1950 that correlations between group averages can differ greatly, even in sign, from the correlations between individuals. Draw conclusions about people only from data about people.

### Spread and share

`std` is the sample standard deviation, √(Σ (x − mean)² / (n − 1)): the typical distance of a value from the group mean. With one value there is no spread to estimate, so the result is missing. `share` is the group's part of the total: its sum of the column divided by the sum over all rows, or, without a column, its count divided by all rows. The shares of all groups add up to 1.

### Counting different values

`count_distinct` counts how many *different* values a column has in a group: the number of customers that used one card, or the number of products in an order. Missing values are not counted, and weights do not change the count, except that a row with weight 0 is left out. Without it you would need *Remove duplicates* first and then a count.

## Worked example

Six people (income in thousand euro, weight `w`):

| name | region | income | w |
|---|---|---|---|
| An | north | 30 | 1 |
| bo | south | 50 | 2 |
| Cy | north | — | 1 |
| Di | — | 20 | 1 |
| Ed | south | 10 | 3 |
| Fe | north | 60 | 1 |

Group by `region`, without weights:

| region | count | count_income | missing_income | sum_income | mean_income | median_income | share_income |
|---|---|---|---|---|---|---|---|
| north | 3 | 2 | 1 | 90 | 45 | 45 | 0.53 |
| south | 2 | 2 | 0 | 60 | 30 | 30 | 0.35 |
| — | 1 | 1 | 0 | 20 | 20 | 20 | 0.12 |

North has three people but only two known incomes; its mean (30 + 60) / 2 = 45 leaves Cy out. The total income is 170, so north's share is 90 / 170 = 0.53. A *totals* row gives the mean over all five known incomes: 170 / 5 = 34, not the average of the three group means (31.7).

With weight `w`, south becomes: count 2 + 3 = 5, sum 2·50 + 3·10 = 130, mean 130 / 5 = 26 and weighted median 10, because Ed's weight of 3 alone is more than half of 5.

## How to read the result

One row per group. Read the counts first: a mean of a group of 3 is fragile, and a large `missing` count warns that the mean may not describe the whole group. Compare mean and median to see skew. For a chart, follow this step with *Sort rows* to put the groups in a meaningful order.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps the totals per group. Medians and counts of different values are exact and need all values of a group. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- An average of group averages is not the overall average; use the *totals* row.
- Means of skewed data (income, house prices, waiting times) describe few real cases; report the median too.
- A group with a missing value in a *group by* column is a real group ("unknown region"), not an error; filter it out first if it should not be there.
- Survey data without its weight gives biased totals and means.
- Patterns between groups are not patterns between individuals (the ecological fallacy).

## References

- Wickham, H. (2011). The split-apply-combine strategy for data analysis. *Journal of Statistical Software* 40(1).
- Robinson, W. S. (1950). Ecological correlations and the behavior of individuals. *American Sociological Review* 15(3), 351–357.
- Simpson, E. H. (1951). The interpretation of interaction in contingency tables. *Journal of the Royal Statistical Society, Series B* 13(2), 238–241.
- Cochran, W. G. (1977). *Sampling Techniques* (3rd ed.). Wiley, on weighted estimates.
