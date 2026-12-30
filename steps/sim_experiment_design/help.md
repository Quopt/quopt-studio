<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Design simulation experiment

*Module `sim.experiment_design`. A planned set of model runs, and what each constant does.*

## What this step does

It plans a set of runs over constants you choose (the factors), runs the model at every point, and estimates the effect of each factor and of each pair of factors on the responses you measure. Connect its input to an output of a simulation step. Use it to answer "what happens if we change these three things, alone and together?", with as few runs as possible.

## The theory

### Factors, levels and responses

A factor is a constant you vary; its levels are the values you try (low and high, or more). A response is an outcome of the model. A design is the list of points (combinations of levels) that are run. Factors are coded from −1 (low) to +1 (high), so effects can be compared.

### Full factorial designs

A full factorial design runs every combination: 2^k points for k factors at two levels. It estimates every main effect and every interaction. The **main effect** of a factor is the average change in the response from its low to its high level; an **interaction** means the effect of one factor depends on the level of another.

A 2×2 example: waiting time with one or two desks (A) and slow or fast service (B): 20, 8 (two desks), 10 (fast), 6 (both). The effect of A is ((8 − 20) + (6 − 10)) / 2 = −8 minutes, of B ((10 − 20) + (6 − 8)) / 2 = −6; the interaction is ((6 − 10) − (8 − 20)) / 2 = +4: a second desk helps less when service is fast.

### Why one at a time misses interactions

Changing one factor at a time from a centre point gives each factor's effect at the centre, but never tries two changes together. In the example it cannot see that the gains do not add up. One at a time is cheap (2k + 1 runs) and useful for a first look, but not for decisions about combinations.

### Fractional factorial designs

With many factors 2^k grows fast (7 factors: 128 points). A fractional design runs a well-chosen part, such as 2^(7−3) = 16 points, by setting extra factors equal to products of others (generators, Box, Hunter & Hunter 2005). The price is aliasing: some effects cannot be told apart. The step reports the generators and the aliases. In a resolution IV design (such as four factors in eight runs, D = ABC) main effects are clear of two-way interactions, but pairs of interactions are mixed up (AB = CD).

### Space-filling designs

For a model with curved responses, Latin hypercube and Sobol designs spread points evenly over the whole space: a Latin hypercube has exactly one point in each of n equal slices of every factor's range; a Sobol sequence fills the space evenly in all dimensions together. The step still fits main effects and interactions on them, but their main use is a metamodel or a sensitivity analysis.

### Replications

A random model gives a different answer with every seed. With replications the step runs every point several times, with the same seeds at every point (common random numbers, so differences between points are not noise), and gives standard errors and p-values for the effects.

## Worked example

y = 10 + 2a − b + 1.5ab with a from 0 to 2 and b from 10 to 20. Coded, y = 19.5 + 24.5A + 2.5B + 7.5AB. A full factorial (four runs) gives the effects a: 49, b: 5 and a × b: 15, exactly twice the coded coefficients. With three levels per factor (nine runs) the interaction is still 15.

## How to read the output

- **effects**: per response the overall mean, then per term the effect from low to high (twice the coefficient), and with replications its standard error and p. Large effects first matter most.
- **design**: every point with the real and coded values. **results**: every run.
- **info**: for a fractional design the generators and aliases; read an aliased effect as the sum of the effects it is mixed with.

## Pitfalls

- Effects are averages over the design's range: outside it they say nothing.
- With two levels a curved response looks straight; add a third level or a centre point (one at a time) to check.
- Aliased effects are not separate effects: if AB = CD is large, you do not know which pair caused it.
- Without replications a random model's effects include noise with no standard error.

## References

- Kleijnen, J. P. C. (2015). *Design and analysis of simulation experiments* (2nd ed.). Springer.
- Box, G. E. P., Hunter, J. S., & Hunter, W. G. (2005). *Statistics for experimenters* (2nd ed.). Wiley.
- Montgomery, D. C. (2017). *Design and analysis of experiments* (9th ed.). Wiley.
- McKay, M. D., Beckman, R. J., & Conover, W. J. (1979). A comparison of three methods for selecting values of input variables in the analysis of output from a computer code. *Technometrics*, 21(2), 239–245.
