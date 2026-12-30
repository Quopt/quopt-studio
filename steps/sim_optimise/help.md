<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Optimise policy

*Module `sim.optimise`. Which policy gives the best outcome, and does it hold up in other futures?*

## What this step does

It searches the values of the constants a decision maker controls (a tax rate, a capacity, an order quantity) that give the best outcome of a model, while keeping limits (the budget, a waiting time, a stock that must not run out). It runs the model for each candidate policy. With scenarios it finds the best policy for each possible future, then runs every policy in every future and points out the robust one.

## The theory

### Optimisation over a simulation

The model is a black box f(x) that turns a policy x into outcomes. The step reads one number from each run: the objective at the last time, at a given time, or its mean, sum, maximum or minimum. There is no formula to differentiate, so the search methods only use runs: each candidate costs one model run (or *replications* runs for a random model).

### Local versus global search

**Nelder–Mead** moves a simplex of k + 1 policies downhill (Nelder & Mead 1965): fast for a few smooth decisions, but it finds the nearest valley, not necessarily the deepest. **Differential evolution** keeps a population of policies spread over the whole range and breeds better ones (Storn & Price 1997): slower, but global, and it handles whole-number decisions. **Grid** tries every combination of a number of values per decision: transparent, and useful to draw the outcome surface for one or two decisions.

### Constraints and penalties

A constraint such as "the water never above 140 litres" reads an output (by default its maximum for ≤ and its minimum for ≥) and compares it with the limit. A violation adds a penalty to the objective, proportional to how far over the limit the run went, so the search turns back. The result says whether the best policy is feasible; if not, the constraints may contradict each other or the ranges are too narrow.

### Robust decisions under uncertainty

The best policy for one future can be bad in another. With scenarios, the step computes each policy's **regret** in each scenario: how much worse it does than that scenario's best policy. A policy that breaks a constraint in a scenario has infinite regret there. The robust choice has the smallest largest regret (minimax regret; Savage 1951). This is the core of robust decision making (Lempert, Popper & Bankes 2003): look for policies that are good enough everywhere rather than best in one guess.

## Worked example

In the bathtub model, maximise the water after 60 minutes while the water never exceeds 140 litres. The water keeps rising, so the best tap fills the bath to exactly 140 litres at the end; Nelder–Mead finds the tap within 0.2 % of the root that brentq finds on the same model (tested). With whole-number taps from 1 to 20, a limit of 100 litres and a scenario with a faster drain, the grid and differential evolution both find the largest feasible tap in each scenario. The fast-drain policy overfills the bath when the drain is slow, so the cautious base policy is the robust one.

## How to read the output

- **best**: per scenario the best policy, its outcome, whether it keeps all constraints, and the constrained outputs.
- **runs**: every candidate with its outcome and violation; chart the outcome against a decision.
- **robustness**: every policy in every scenario, with its regret.
- **robust**: each policy's largest regret; the robust one is marked.

## Pitfalls

- The optimum is only as good as the model: check it against common sense and against sensitivity of the key constants.
- A tight budget stops the search early: look at the runs to see whether the outcome was still improving.
- For a random model use replications, or the search chases noise; common random numbers make the comparison fair.
- A penalty that is too small lets the search trade a small violation for a better objective: check *feasible*.

## References

- Nelder, J. A., & Mead, R. (1965). A simplex method for function minimization. *The Computer Journal*, 7(4), 308–313.
- Storn, R., & Price, K. (1997). Differential evolution. *Journal of Global Optimization*, 11, 341–359.
- Savage, L. J. (1951). The theory of statistical decision. *Journal of the American Statistical Association*, 46(253), 55–67.
- Lempert, R. J., Popper, S. W., & Bankes, S. C. (2003). *Shaping the next one hundred years: New methods for quantitative, long-term policy analysis*. RAND.
- Fu, M. C. (Ed.) (2015). *Handbook of simulation optimization*. Springer.
