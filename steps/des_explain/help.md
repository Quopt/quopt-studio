<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Explain an outcome of a discrete event model

*Module `sim.des_explain`. Finds why the waiting time, a queue, the throughput or the utilisation of a Discrete event model is what it is: the bottleneck, and the effect of every capacity and rate on the outcome. The why-analysis of the Discrete event step, as `sim.sd_explain` is for system dynamics.*

## What this step does

It runs the model a few times (*replications*, with seeds *seed*, *seed* + 1, …) and measures the outcome you name (*target*; the mean wait by default). Then it runs it again for every change, one at a time:

- one more unit of each resource (a third doctor instead of two);
- arrivals of each stream 10% more often and 10% less often;
- every service time (each `hold` step) 10% longer and 10% shorter.

The 10% is the parameter *step_pct* (1 to 50). Set it on the Discrete event step: the why-analysis takes it from there.

Each change gets its effect on the outcome, in the outcome's unit and in %, and its share of all effects. With the utilisation, queue and wait of every resource this names the bottleneck. The assistant uses it to answer "why" questions about a queueing model with numbers from the model instead of guesses; from size M the language model also asks its tools itself: `causes` and `compare` (the outcome and the resources in one period against the time before it).

## The theory

A queueing model has no equations to walk back, so the causes are found by experiment, the way a sensitivity analysis does it. A difference between two random runs is partly chance, so every arrival stream and every service step draws from its own random stream, reset for each replication: a change meets the same patients with the same service times (*common random numbers*), and the difference is the change, not the luck of the draw.

A queue grows fast when a resource is nearly always busy: at 65% busy a patient seldom waits, at 95% the queue is long and the wait jumps with every extra arrival. That is why the busiest resource, the bottleneck, usually has the strongest lever, and why a 10% change in the arrivals can raise the wait far more than 10%.

**Why 10%?** It is a convention, not a property of the model. The change must be large enough to stand out from what is left of chance and small enough to stay near the model as it is, and one size for every rate makes the effects comparable. Because a queue does not respond in proportion, 20% is not simply twice the effect of 10%, and the order of the causes can change with it. Choose the size that is realistic for your question, for example 5% for a small rise in demand or 25% for a busy season. A capacity is a whole number of units, so it changes by one unit and not by a percentage; compare it with the rates with that in mind.

## Worked example

The walk-in clinic (models/clinic_des.qs), asked why patients wait for a doctor. In 5 runs of 8 hours the doctors are 65% busy, the desk 48% and the nurse 47%: the doctors are the bottleneck. The mean queue for a doctor is 0.32 patients. One more doctor (4 instead of 3) lowers it by 83%, 10% longer consultations raise it by 65% and 10% more patients by 61%; the nurse's capacity has no effect on it. So patients wait for a doctor mainly because the doctors are busy, and a fourth doctor is the strongest lever.

## How to read the result

- `text`: the explanation as short lines, for the assistant and the notebook.
- `effects`: one row per change, largest effect first: what changed, the input, the outcome before (`base`) and after (`value`), the `effect`, `effect_pct` and `share_pct` (its share of the sum of all effects, in absolute value).
- `resources`: per resource, busiest first: capacity, utilisation (0–1), mean queue, mean wait and the number served (means of the replications).

Outcomes (*target*): `wait` (mean wait of an entity), `time_in_system`, `throughput` (departures per time unit), `in_system` (entities in the system, time average), and per resource `<resource>_queue`, `<resource>_busy` and `<resource>_utilisation`.

## Pitfalls

- A mean wait or time in the system is known when an entity leaves. In a closed model (machines that break down and are repaired for ever) nobody leaves; the step says so and explains the queue of the busiest resource instead.
- Effects are those of a small change around this model: two changes together can do more (or less) than the sum.
- A few replications leave some chance in the numbers; raise *replications* when two effects are close.
- A discrete event model has no feedback loops computed: questions about loops get that answer.

## References

- Law, A. M. (2015). *Simulation Modeling and Analysis*, 5th ed., chapter 11 (common random numbers).
- Hopp, W. J. and Spearman, M. L. (2008). *Factory Physics*, chapter 8 (variability and utilisation).
