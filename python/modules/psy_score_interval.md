<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Add measurement error to scores

*Module `psy.score_interval`. Standard error of measurement, intervals and reliable change.*

## What this step does

It adds to every person's score the **standard error of measurement** (SEM) and a confidence interval, around the observed score or around the estimated true score. With a second score of the same person (a retest), it adds the change, the **reliable change index** (RCI) and whether the change is reliable.

## The theory

### The standard error of measurement

No test is perfectly reliable. The SEM is the spread of a person's scores over many imagined repetitions: SEM = SD × √(1 − r), with r the reliability. With SD = 15 and r = 0.90, SEM = 15 × √0.10 = 4.7.

### Intervals around the observed score

score ± z × SEM: with 95 % confidence (z = 1.96) an IQ of 130 lies between 120.7 and 139.3. A percentile without such an interval suggests a precision that is not there.

### Intervals around the estimated true score

Extreme scores are partly luck: a retest tends to come out closer to the mean (regression to the mean). Kelley's estimate of the true score is mean + r × (score − mean): 100 + 0.9 × 30 = 127 for an IQ of 130. Its interval uses the standard error of estimation, SD × √(r(1 − r)) = 4.5, so 127 ± 8.8. Test manuals often use this interval.

### Reliable change

Did a client really improve between two measurements, or is the difference measurement error? Jacobson and Truax divide the change by the standard error of the difference, √2 × SEM: RCI = (second − first) / (√2 × SEM). Beyond ±1.96 the change is reliable at 95 %.

## Worked example

SD 15, r 0.90: SEM = 4.74, standard error of the difference 6.71. A change from 100 to 112 gives RCI = 12 / 6.71 = 1.79: not reliable. From 70 to 90: RCI = 2.98, a reliable improvement.

## How to read the output

*data*: sem, lower and upper (and estimated_true_score), and with a retest change, rci and reliable_change (up, down or no). *summary*: reliability, sd, mean, SEM, standard error of the difference, z and the width of the interval.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- Use the SD and reliability of the norm group from the test manual, not of a small sample.
- Test-retest reliability is the right one for change; alpha says nothing about stability over time.

## References

- Jacobson, N. S., & Truax, P. (1991). Clinical significance: a statistical approach to defining meaningful change in psychotherapy research. *Journal of Consulting and Clinical Psychology*, 59(1), 12–19.
- Kelley, T. L. (1927). *Interpretation of Educational Measurements*. World Book.
- Harvill, L. M. (1991). Standard error of measurement. *Educational Measurement: Issues and Practice*, 10(2), 33–41.
