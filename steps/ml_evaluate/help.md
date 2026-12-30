<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Evaluate model

*Module `ml.evaluate`. Metrics, confusion matrix, ROC curve and calibration.*

## What this step does

It applies a trained model to rows that hold the true answer and measures how good the predictions are. Use rows the model did not train on: the test rows, or new data.

## The theory

### Regression

With error e = prediction − actual: **MAE** is the mean |e| (in the unit of the target), **RMSE** the root of the mean e² (punishes large errors), **MAPE** the mean |e/actual| in % (undefined at zero), and **R²** = 1 − Σe²/Σ(actual − mean)², the share of the variation explained; on new rows R² can be negative (worse than predicting the mean).

### Classification

The **confusion matrix** counts rows per actual and predicted class. For two classes with the second as "positive":

- accuracy = share right; misleading when one class is rare;
- **precision** = right among those predicted positive; **recall** = found among the actual positives; **F1** their harmonic mean;
- balanced accuracy = the mean recall over the classes;
- **AUC**: the chance that a random positive gets a higher probability than a random negative (0.5 is guessing, 1 perfect); it does not depend on a threshold;
- **log loss**: the mean −log of the probability given to the true class; it punishes confident mistakes.

### ROC curve and calibration

The ROC curve shows, for every threshold, the share of positives found (true positive rate) against the share of negatives wrongly flagged (false positive rate). Calibration compares predicted probabilities with what happened: in the rows with a predicted 0.7–0.8, about 75 % should be positive.

## Worked example

Of 100 test rows, 20 are positive. The model flags 25 rows, 15 of them right. Precision = 15/25 = 0.60, recall = 15/20 = 0.75, F1 = 2·0.60·0.75/(0.60 + 0.75) = 0.67. Accuracy = (15 + 70)/100 = 0.85, but always predicting negative already scores 0.80.

## How to read the output

- *metrics*: one row per metric.
- *confusion*: actual × predicted counts; the diagonal is right.
- *curve*: plot `false_positive_rate` against `true_positive_rate`; for regression, plot `predicted` against `residual` to see patterns the model missed.
- *calibration*: `mean_predicted` against `observed` should lie near the diagonal.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The ROC curve and the area under it are exact; for these it sorts the predictions. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Evaluating on the training rows overstates every metric.
- Choose the metric for the cost of the mistakes: missing a fraud case and flagging an honest client do not cost the same.
- Small test sets give uncertain metrics: 50 rows give an accuracy with a margin of about ±0.13.

## References

- Fawcett, T. (2006). An introduction to ROC analysis. *Pattern Recognition Letters*, 27(8), 861–874.
- Hand, D. J., & Till, R. J. (2001). A simple generalisation of the area under the ROC curve for multiple class classification problems. *Machine Learning*, 45, 171–186.
- Hyndman, R. J., & Koehler, A. B. (2006). Another look at measures of forecast accuracy. *International Journal of Forecasting*, 22(4), 679–688.
- Saito, T., & Rehmsmeier, M. (2015). The precision-recall plot is more informative than the ROC plot when evaluating binary classifiers on imbalanced datasets. *PLOS ONE*, 10(3), e0118432.
