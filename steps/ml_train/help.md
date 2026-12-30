<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Train prediction model

*Module `ml.train`. Supervised learning: linear and logistic regression, decision trees, random forests and gradient boosting.*

## What this step does

It learns how a **target** column (what you want to predict) depends on **feature** columns (what you know beforehand), on part of the rows, and tests the result on the rest. A number target gives a regression model; a text target, or one with two values, a classification model. The trained model comes out as a table that the steps *Score new data*, *Evaluate model* and *Explain model* use.

## The theory

### Supervised learning and the test set

A model learns from examples with a known answer. Measured on those same examples it always looks good: it may have learnt the noise by heart (**overfitting**). The honest measure is a **test set** of rows it never saw. Here 25 % of the rows are kept apart at random (per class for classification, so each class keeps its share), or the rows a *Split data* column marks as test.

### Bias and variance

A simple model (a straight line) misses real patterns: **bias**. A very flexible model (a deep tree) follows every accident of the training rows: **variance**. The best test score lies in between. Compare the train and test metrics: a train R² of 0.98 with a test R² of 0.60 is overfitting.

### The algorithms

- **linear**: linear regression (least squares) or logistic regression (maximum likelihood, no penalty), as in *Linear regression* and *Logistic regression* but without p-values; good with few rows and roughly straight relations.
- **tree**: a decision tree splits the rows again and again on the feature and threshold that separate the target best (CART, Breiman et al. 1984); easy to read, unstable.
- **forest**: a random forest averages many trees, each grown on a bootstrap sample with a random subset of features per split (Breiman 2001): robust and a strong default.
- **boosting**: gradient boosting adds small trees one by one, each correcting the errors of the sum so far, scaled by the learning rate (Friedman 2001): often the most accurate on tables, and the easiest to overfit.

### Cross-validation

One test set gives one number with chance in it. *Tune model* uses k-fold cross-validation: every row is test once, in k rounds.

## Worked example

300 rows with y = 3·x1 − 2·x2 + 1.5 (if region is South) + noise, and a noise column. A linear model on x1, x2, noise and region finds coefficients close to 3, −2 and 1.5 (region=South against the first region, North), a test R² of about 0.98, and ranks the importance x1, x2, region, noise. A random forest on the same data has a train R² of 0.99 and a test R² of 0.93: it overfits a little, and cannot draw a straight line as well as the linear model.

## How to read the output

- *metrics*: per set (train, test) R², MAE, RMSE and MAPE, or accuracy, balanced accuracy, precision, recall, F1, AUC and log loss. Judge the model on **test**.
- *predictions*: each row with `split` and `prediction` (and `probability_<class>`).
- *importance*: shares that add up to 1. For trees it is impurity importance, which favours features with many values; *Explain model* gives permutation importance, which is more reliable.
- *model*: the model itself as rows: meta rows (task, classes, the feature encoding), coefficients or tree nodes. It can be read, exported and used to score new rows without training again.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Linear and logistic models need sums, in rounds. Trees and boosting put every value in the order of its column once and then count per possible split, in rounds that read the rows again; they find the same splits as with everything in memory. There is no limit on the number of rows, and the step never takes a sample by itself. 

A **random forest is the exception**: the training rows stay in memory, as numbers of 4 bytes, because every tree draws its own rows at random and needs all of them in every split. It works up to the memory of the browser (4 GB for one Python Worker) and then stops with a message; it never trains on part of the rows.

## Pitfalls

- **Leakage**: a feature that is only known after the fact (the outcome's date, a later status) makes the model look brilliant and useless.
- Accuracy on imbalanced classes misleads: with 95 % "no", always saying "no" is 95 % accurate. Look at recall, balanced accuracy and AUC.
- A model is not an explanation of cause.
- Missing numbers are filled with the training mean; text values not seen in training count as none of the known values.
- Rows of the same person or school in both train and test inflate the test score: split by group.

## References

- Hastie, T., Tibshirani, R., & Friedman, J. (2009). *The elements of statistical learning* (2nd ed.). Springer.
- James, G., Witten, D., Hastie, T., & Tibshirani, R. (2021). *An introduction to statistical learning* (2nd ed.). Springer.
- Breiman, L. (2001). Random forests. *Machine Learning*, 45(1), 5–32.
- Friedman, J. H. (2001). Greedy function approximation: a gradient boosting machine. *Annals of Statistics*, 29(5), 1189–1232.
- Pedregosa, F., et al. (2011). Scikit-learn: machine learning in Python. *Journal of Machine Learning Research*, 12, 2825–2830.
