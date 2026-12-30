<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Summarise replications

*Module `sim.replications`. Many runs of a random model, with confidence intervals.*

## What this step does

It runs a random model (a queue, a clinic, an agent model) with many seeds and gives for every output the mean over the runs, a confidence interval, the spread (percentiles) and every replication's value. If you give a wanted precision, it tells you how many replications you need. Connect its input *model* to an output of a Discrete events step; the step runs that model again itself.

## The theory

### Why one run of a random model proves nothing

In a random model the arrivals and service times are drawn by chance. One run is one possible day: the next day with the same staff may be quiet or busy. A result from one run mixes the effect of your choices with luck.

### Replications and the confidence interval

Each replication is the same model with another seed: an independent day. Over *n* replications the mean of an output is an estimate, and its 95 % confidence interval is

mean ± t(0.975; n − 1) × sd / √n

with *t* the Student t quantile. The interval says how precisely the replications pin down the model's long-run mean; it narrows with √n.

### How many replications

With a half-width *h* after *n* runs, the number needed for a wanted half-width *h\** is about n × (h / h\*)² (Law 2015, §9.4.1). The step reports this when you set *precision*, as a share of the mean (0.05 = ±5 %).

### Common random numbers

To compare two designs (3 or 4 doctors), run both with the same seeds: both see the same patients at the same moments, so the difference is due to the design and not to luck. Compare scenarios does this.

### Warm-up

A model that starts empty is not typical at first. Leave the start out with the model's own *warmup* setting; Welch's method (plot the moving average of many replications and see where it levels off) helps choose it.

## Worked example

The walk-in clinic of the GP practice model runs 20 days (seeds 1 to 20). The mean wait of patients per day varies; the step gives its mean over the 20 days with a 95 % interval. The test checks this against the clinic run by hand with each seed and SciPy's t interval.

## How to read the output

*summary*: per row of the model's result (a resource, the patients) and output: replications, mean, sd, interval (ci_low, ci_high) and five percentiles. *bands*: the same, wide, for a chart over time. *runs*: every replication's value. *precision*: replications needed for the wanted precision.

## Pitfalls

- The interval is about the model's mean, not about one day: a single day can lie far outside it (see the 5th and 95th percentile).
- Twenty replications is a start; for small differences between designs use more, and common random numbers.
- A deterministic model (no seed) gives the same run every time; the step refuses it.

## References

- Law, A. M. (2015). *Simulation Modeling and Analysis* (5th ed.), ch. 9 and 10. McGraw-Hill.
- Robinson, S. (2014). *Simulation: The Practice of Model Development and Use* (2nd ed.), ch. 9. Palgrave.
- Welch, P. D. (1983). The statistical analysis of simulation results. In S. Lavenberg (Ed.), *Computer Performance Modeling Handbook*. Academic Press.
