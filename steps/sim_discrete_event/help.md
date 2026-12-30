<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Simulate discrete events

*Module `sim.discrete_event`. Simulates entities (patients, customers, parts) that arrive, wait for resources, are served and leave, on a simulated clock.*

## What this step does

Three tables describe the model:
- **sources**: which process new entities follow and the time between arrivals (for example `exp(4)`: on average one every 4 minutes);
- **resources**: what entities wait for and how many there are (3 doctors, 1 desk);
- **processes**: the script per entity: `seize` a resource, `hold` for a duration, `release` it, `branch` with a probability, `goto`, `leave`.

The step returns a **timeline** (queues and busy resources over time), one row per **entity** (arrival, departure, waiting time) and a **summary** per resource and process. The same *seed* gives the same run.

## The theory

### Events, not time steps

Nothing changes between two events: a patient arrives, a consultation ends. So the clock jumps from event to event instead of ticking in small steps. The simulator keeps a list of future events sorted by time, takes the first, carries it out (which may schedule new events) and repeats. This is the *process interaction* view introduced by Simula (Dahl and Nygaard, 1966), where each entity is a little program that waits and acts.

### Randomness and why waits happen

If every patient arrived exactly every 4 minutes and took exactly 2 minutes, nobody would ever wait. Queues come from **variability**: arrivals bunch up by chance and some services take long. Common distributions:

| Written | Meaning | Typical use |
|---|---|---|
| `exp(m)` | exponential, mean m | time between independent arrivals |
| `uniform(a, b)` | anything between a and b equally likely | a task known to take between a and b |
| `tri(a, m, b)` | triangular: minimum, most likely, maximum | expert estimates |
| a number | fixed | machines |

### Utilisation and the steep curve

The **utilisation** ρ of a resource is the share of time it is busy: arrival rate × mean service time ÷ capacity. If ρ ≥ 1 the queue grows without end. Below 1, the wait does not grow evenly: for a single server with random arrivals and service (the M/M/1 queue) the mean wait is

  Wq = ρ / (μ − λ)

With service rate μ = 1 per minute: at ρ = 0.5 the wait is 1 minute, at 0.8 it is 4, at 0.9 it is 9, at 0.95 it is 19. Running a resource "almost full" makes waits explode. This is the most important lesson of queueing theory.

### Exact formulas for checking

- **M/M/c** (c servers): the chance that an arrival must wait is the Erlang C formula, and Wq = C / (cμ − λ).
- **M/G/1** (any service time distribution): Pollaczek–Khinchine, Wq = λ E[S²] / (2(1 − ρ)). Variable service times cost waiting time even at the same mean.
- **Little's law**: the average number in a system = arrival rate × average time in it. It holds for any queue.

The regression tests check this step against these formulas (Erlang C for the supermarket, Pollaczek–Khinchine for the GP desk).

### Warm-up, run length and replications

A simulation starts empty, which is not typical, so statistics start after a **warm-up**. One run is one possible day; another seed gives another day. To say something about the average, run long or run many **replications** and look at the spread. A 95 % interval over replications is mean ± about 2 × standard deviation ÷ √(number of runs).

## Worked example: the supermarket

One customer a minute on average, paying takes 2.5 minutes on average, 3 tills. Utilisation = 1 × 2.5 / 3 = 0.83. Erlang C gives a mean wait of 3.5 minutes. With 4 tills utilisation falls to 0.63 and the wait to 0.53 minutes: one extra till cuts the wait to less than a sixth. A long simulation run gives 3.7 and 0.55 minutes, within the random error.

## How to read the result

- `summary`: utilisation, mean and largest queue, mean and 90th percentile wait per resource. The 90th percentile is what the unlucky one in ten experiences.
- `timeline`: when queues build up.
- Compare scenarios with the same seed, so differences come from the change and not from chance.

## Pitfalls

- One short run is an anecdote. Use a warm-up and long runs or replications.
- A utilisation close to 1 needs very long runs to settle.
- Averages hide the long waits; look at percentiles.

## References

- Dahl, O.-J. and Nygaard, K. (1966). SIMULA: an ALGOL-based simulation language. *Communications of the ACM* 9(9).
- Law, A. M. (2015). *Simulation Modeling and Analysis*, 5th ed. McGraw-Hill.
- Kleinrock, L. (1975). *Queueing Systems, Volume 1: Theory*. Wiley.
- Little, J. D. C. (1961). A proof for the queuing formula L = λW. *Operations Research* 9(3).
