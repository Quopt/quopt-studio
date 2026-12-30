<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Tune model

*Module `ml.tune`. Grid and random search over model settings with k-fold cross-validation.*

## What this step does

It tries combinations of settings (hyperparameters) of a tree, random forest or boosting model, scores each by k-fold cross-validation on the training rows, and ranks them. The best settings go into *Train prediction model*.

## The theory

### Parameters and hyperparameters

**Parameters** are learnt from the data (the splits of a tree, the coefficients of a line). **Hyperparameters** are chosen beforehand: the depth of the trees, how many trees, the learning rate. They decide between underfitting and overfitting.

### k-fold cross-validation

The rows are divided into k folds. Each round trains on k − 1 folds and scores on the remaining one; the k scores are averaged. Every row is used for testing once, so the estimate is steadier than one hold-out split. Classification folds keep the class shares (stratified).

### Grid and random search

Grid search tries every combination; random search a random selection of a fixed budget. With several settings of which only one or two matter, random search finds good values with far fewer tries (Bergstra & Bengio 2012).

### Do not tune on the test set

Choosing settings by their test score makes the test score too optimistic: the test set has then been used for learning. Here the rows marked test by a split column are left out of the search; evaluate the final model on them once.

## Worked example

A tree regressor on y = 3·x1 − 2·x2 + noise, 200 rows, 4 folds: depth 1 scores a mean R² of about 0.4 (one split cannot follow two features), depth 4 about 0.80. Depth 4 ranks first; its standard deviation over the folds (about 0.04) shows how much of the difference is chance.

## How to read the output

- *results*: each combination with `mean_r_squared` or `mean_accuracy`, `sd` over the folds and `rank`. Differences smaller than the `sd` are not meaningful: prefer the simpler setting.
- *best*: the winning settings.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It does what *Train prediction model* does, once per combination and fold, so the time is that many times longer. There is no limit on the number of rows, and the step never takes a sample by itself. 

A **random forest is the exception**: the training rows stay in memory, as numbers of 4 bytes, because every tree draws its own rows at random and needs all of them in every split. It works up to the memory of the browser (4 GB for one Python Worker) and then stops with a message; it never trains on part of the rows.

## Pitfalls

- The mean score of the best combination is slightly optimistic: it was chosen because it did well (nested cross-validation corrects this, Varma & Simon 2006).
- Time series and grouped rows need time- or group-wise folds; random folds leak.
- Many combinations take long in the browser: use random search with a budget.

## References

- Bergstra, J., & Bengio, Y. (2012). Random search for hyper-parameter optimization. *Journal of Machine Learning Research*, 13, 281–305.
- Varma, S., & Simon, R. (2006). Bias in error estimation when using cross-validation for model selection. *BMC Bioinformatics*, 7, 91.
- Kohavi, R. (1995). A study of cross-validation and bootstrap for accuracy estimation and model selection. *Proceedings of IJCAI*, 1137–1143.
