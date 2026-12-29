<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Prepare features

*Module `ml.features`. Encoding, scaling, transforming and interactions.*

## What this step does

It turns chosen columns into forms a model handles well: categories into 0/1 columns, numbers onto a common scale, skewed numbers through a log or square root, values into ranks, and pairs of numbers into their product.

## The theory

### Encoding categories

A model computes with numbers. **One-hot** encoding makes a 0/1 column per value: region = North, South, West becomes three columns. A linear model with a constant needs one value left out (**drop first**), or the columns add up to the constant and the model cannot be solved; trees do not need that.

### Scaling

**Standardising** gives every column mean 0 and standard deviation 1: z = (x − mean)/sd. **Min–max** scales to 0–1. Distance-based methods (clustering, nearest neighbours) and penalised models need it; trees do not care.

### Transforming skewed data

Incomes, sizes and counts are often right-skewed: a few huge values. **log** compresses them and turns multiplicative effects into additive ones; **log1p** = log(1 + x) also works at zero; **square root** is milder. **rank** replaces values by their rank share (0–1), which ignores outliers completely.

### Interactions

The product x1·x2 lets a linear model express that the effect of one depends on the other (a discount works more for loyal customers).

### Leakage in preparation

Scaling with the mean of all rows uses the test rows. With a split column, the mean, sd, min and max are learnt from the train rows only and applied to all.

## Worked example

x = 1, 2, 3, 4 (train) and 100 (test). Standardised with the train rows: mean 2.5, sd 1.29, so 1 → −1.16 and 100 → 75.5. With all rows the mean would be 22, and every train value would look small: the test row leaks into the training data.

## How to read the output

- New columns are named `<column>_<transform>`, `<column>=<value>` for one-hot, and `<a>*<b>` for interactions; with replace on, the originals are replaced.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Means, spreads and categories take one read first. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- log of zero or a negative number does not exist: use log1p or shift the column.
- One-hot on a column with hundreds of values gives hundreds of columns: group rare values first.
- Interactions grow fast: 10 columns give 45 products.

## References

- Kuhn, M., & Johnson, K. (2019). *Feature engineering and selection: a practical approach for predictive models*. CRC Press. https://www.feat.engineering/
- Zheng, A., & Casari, A. (2018). *Feature engineering for machine learning*. O'Reilly.
- Box, G. E. P., & Cox, D. R. (1964). An analysis of transformations. *Journal of the Royal Statistical Society B*, 26(2), 211–252.
