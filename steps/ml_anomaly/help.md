<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Detect anomalies

*Module `ml.anomaly`. Isolation forest and robust z-scores over several columns.*

## What this step does

It gives each row an anomaly score over several number columns together and flags the most unusual rows, so they can be checked: errors in the data, fraud signals, rare events.

## The theory

### Anomalies and outliers

An **outlier** is extreme in one column (*Find outliers* handles that). An **anomaly** can be ordinary in every column and still unusual in the combination: a tall person of 40 kg.

### Isolation forest

Build random trees that split on a random column at a random value. An unusual row is isolated after few splits, an ordinary one deep in a crowd needs many. The average path length over 200 trees becomes a score from about 0.3 (ordinary) to 1 (very unusual) (Liu, Ting & Zhou 2008).

### Robust z-score

Per column z = (x − median)/(1.4826 × MAD), with MAD the median absolute deviation; median and MAD are not pulled along by the anomalies themselves, unlike mean and sd. The row's score is its largest |z|. Iglewicz & Hoaglin suggest flagging |z| > 3.5.

### Thresholds and false alarms

Every threshold trades missed anomalies against false alarms. With the expected share, that share of rows with the highest scores is flagged: set it to what you can check by hand.

## Worked example

200 rows of three normal columns, with three planted rows (8, 0, 0), (0, −9, 0) and (0, 0, 7). With an expected share of 0.02, both methods flag those three rows (and at most a couple of others); robust z names column b as the main column of the second planted row.

## How to read the output

- *data*: `anomaly_score` (higher is more unusual) and `anomaly` (1 = flagged).
- *summary*: rows, flagged and the threshold used.
- *top*: the flagged rows with the highest scores; for robust z also the column that stands out most.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The isolation forest draws its small samples per tree, as the method prescribes, and scores all rows. Medians are exact. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Flagged does not mean wrong: check the rows.
- Robust z skips columns where more than half the values are equal (MAD 0).
- A group that is unusual but large is not an anomaly to these methods.

## References

- Liu, F. T., Ting, K. M., & Zhou, Z.-H. (2008). Isolation forest. *Proceedings of the IEEE International Conference on Data Mining*, 413–422.
- Iglewicz, B., & Hoaglin, D. C. (1993). *How to detect and handle outliers*. ASQC Quality Press.
- Chandola, V., Banerjee, A., & Kumar, V. (2009). Anomaly detection: a survey. *ACM Computing Surveys*, 41(3), 15.
