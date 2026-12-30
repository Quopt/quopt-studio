<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Split data

*Module `data.split`. Train and test sets, or folds: random, stratified, by time or by group.*

## What this step does

It adds a column that says per row whether it belongs to the **train** or the **test** set, or a fold number from 1 to k. *Train prediction model*, *Tune model* and *Prepare features* use that column.

## The theory

### Hold-out

Keep part of the rows apart (often 20–30 %), learn on the rest, measure on the held-out rows. The test score is honest only if nothing about the test rows was used in learning.

### Stratified

With a rare class (5 % positive) a random split can leave the test set with too few positives. Stratifying keeps each value's share the same on both sides.

### By time

For anything that predicts the future, the test set must lie **after** the training set: the last periods. A random split lets the model peek at the future (a neighbouring month is in training) and overstates its accuracy.

### By group

Rows of the same person, school or region resemble each other. If some are in train and some in test, the model recognises them instead of generalising. Splitting by group sends all rows of a group to one side.

### k folds

For cross-validation: each row gets a fold number; each fold is test once.

### Leakage

Any information from the test rows that reaches training: scaling with the mean of all rows, choosing features on all rows, duplicates on both sides, rows from the same person on both sides.

## Worked example

Ten years 2000–2009 with test share 0.2, method time: 2000–2007 are train, 2008–2009 test. 200 rows with 60 % "no" and 40 % "yes", stratified with share 0.25: 30 of the 120 "no" and 20 of the 80 "yes" go to test.

## How to read the output

- `split` (train or test) or `fold` (1 to k) is added to every row.
- The step notes how many rows went to each side.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Stratified and group splits first count the groups in one extra read.

## Pitfalls

- A fixed seed makes the split repeatable; change it to see how much results depend on chance.
- With a group split, the test share applies to groups, not rows: a few large groups give an uneven split.
- Split before preparing features and before tuning.

## References

- Kohavi, R. (1995). A study of cross-validation and bootstrap for accuracy estimation and model selection. *Proceedings of IJCAI*, 1137–1143.
- Kaufman, S., Rosset, S., Perlich, C., & Stitelman, O. (2012). Leakage in data mining: formulation, detection, and avoidance. *ACM TKDD*, 6(4), 15.
- Bergmeir, C., & Benítez, J. M. (2012). On the use of cross-validation for time series predictor evaluation. *Information Sciences*, 191, 192–213.
