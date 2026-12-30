<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Find what is bought together

*Module `stats.basket`. Counts which items occur together in a basket, with support, confidence and lift.*

## What this step does

Every row is one item in a basket: a line of an order, a course of a student, a symptom of a patient. The step counts for every pair of items in how many baskets both occur and compares that with what you would expect if the two had nothing to do with each other. The result is a list of rules: *if* a basket holds A, *then* it holds B too, this often.

## The theory

### Baskets, not rows

An item counts **once per basket**, however many pieces were bought. The question is whether A and B go together, not how much is sold.

### Support, confidence and lift

With N baskets, of which a hold A, b hold B and k hold both:

| Measure | Formula | Answers |
|---|---|---|
| **Support** | k / N | How common is the combination? |
| **Confidence** | k / a | Of the baskets with A, which share holds B? |
| **Lift** | (k / a) / (b / N) | How many times as common is B with A as in general? |

Lift 1 means no relation; above 1 they attract each other; below 1 they avoid each other, as two brands of the same thing do.

### Why confidence alone misleads

If 90% of all baskets hold a carrier bag, then "if bread, then bag" has a confidence of about 90%, yet bread says nothing about bags. Lift corrects for how common B is: here it is 1.

### Direction

Confidence depends on the direction: of the baskets with a printer many hold a cartridge too, but of those with a cartridge few hold a printer. Lift is the same in both directions.

### Chance in small numbers

With hundreds of items there are tens of thousands of pairs, and some of them occur together once or twice by chance, with an enormous lift. The **smallest number of baskets** leaves those out. Raise it when the list is full of rare items.

## Worked example

Five baskets: {bread, butter}, {bread, butter, milk}, {bread, milk}, {butter}, {milk}. Bread is in 3, butter in 3, milk in 3; bread and butter are together in 2. Support = 2/5 = 0.4; confidence of bread → butter = 2/3 = 0.67; lift = 0.67 / (3/5) = 1.11: slightly more often together than by chance.

## How to read the output

- **rules**: one row per direction, highest lift first. Look for a lift clearly above 1 *and* a number of baskets that matters.
- **pairs**: every pair once, with the number of baskets you would expect by chance next to the number found.
- **items**: every item with the baskets that hold it; the starting point for what is common at all.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It counts every pair of items; the number of pairs, not the number of baskets, sets the time. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Together is not because of: items may be bought together because both are on offer or in season.
- Returned or cancelled order lines count as bought; filter them out first.
- Lift says nothing about money: a strong pair of cheap items may matter less than a weak pair of dear ones.

## References

- Agrawal, R., Imieliński, T., & Swami, A. (1993). Mining association rules between sets of items in large databases. *Proceedings of ACM SIGMOD*, 207–216.
- Brin, S., Motwani, R., Ullman, J. D., & Tsur, S. (1997). Dynamic itemset counting and implication rules for market basket data. *Proceedings of ACM SIGMOD*, 255–264.
