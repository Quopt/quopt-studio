<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Score new data

*Module `ml.score`. Applies a trained model to new rows.*

## What this step does

It takes the model from *Train prediction model* and a table with the same feature columns, and adds the prediction to every row: a number for regression, a class and the probability of each class for classification.

## The theory

### Training and inference

Training learns the model from rows with a known answer; **inference** (scoring) uses it on rows where the answer is not known yet. The model table holds everything needed: the encoding of the features (which text values became which 0/1 columns, which mean replaces a missing number) and the coefficients or trees. Scoring walks the same trees with the same comparisons, so it gives exactly the predictions the trained model would.

### What a probability means

A predicted probability of 0.8 means: of many rows that get 0.8, about 80 % should turn out to be of that class, if the model is well calibrated (*Evaluate model* shows it). It does not mean this row is 80 % that class in any deeper sense.

### Data drift

A model learnt on last year's data assumes the new rows come from the same world. When the population, a definition or a form changes, the predictions drift away from reality without any warning sign in the output.

## Worked example

A logistic model trained on x1 and x2 has constant −0.1 and coefficients 2.0 and −1.2. A new row with x1 = 0.5 and x2 = 1 gets the linear score −0.1 + 2.0·0.5 − 1.2·1 = −0.3 and probability 1/(1 + e^0.3) = 0.43 for the second class; below 0.5, so the first class is predicted.

## How to read the output

- `prediction` (or the name you gave): the predicted value or class.
- `probability_<class>`: for two classes the probability of the second class; for more, one column per class.
- The step notes how many text values were not seen in training.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. The model table is small and stays in memory.

## Pitfalls

- The new rows must have the feature columns with the same names and types.
- A class predicted at a probability of 0.51 is barely more likely than the other: use the probabilities, not only the class.
- Score data from the same population and period as the training data, or check drift first.

## References

- Hastie, T., Tibshirani, R., & Friedman, J. (2009). *The elements of statistical learning* (2nd ed.). Springer.
- Niculescu-Mizil, A., & Caruana, R. (2005). Predicting good probabilities with supervised learning. *Proceedings of ICML 2005*, 625–632.
- Gama, J., Žliobaitė, I., Bifet, A., Pechenizkiy, M., & Bouchachia, A. (2014). A survey on concept drift adaptation. *ACM Computing Surveys*, 46(4), 44.
