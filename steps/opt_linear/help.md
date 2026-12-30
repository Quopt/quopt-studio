<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Solve planning problem

*Module `opt.linear`. The best plan under limits: linear and integer programming.*

## What this step does

It finds the best plan when costs and limits are linear: how much of each product to make with limited machines, how to ship goods from warehouses to shops at the lowest cost, which projects to fund within a budget, how many staff to roster per shift. Give the decision variables (one row each, with its objective coefficient and optional bounds and type) and the constraints (a coefficient per variable with an operator and a right-hand side, or written out as "2 x + 3 y <= 12"). The step uses the HiGHS solver.

## The theory

### Linear programming with a two-variable picture

With two variables x and y, every constraint "a x + b y ≤ c" is a half-plane, and together they cut out a polygon of feasible plans. The objective "3 x + 5 y" is a family of parallel lines; push the line as far as it goes while touching the polygon, and it stops at a corner. That is the key fact: if there is an optimum, a corner of the feasible region is one (Dantzig 1963).

### The simplex idea

The simplex method walks from corner to corner along the edges, each time to a neighbour with a better objective, and stops when no neighbour is better. In practice it needs few steps even for thousands of variables. HiGHS uses a dual simplex and interior point methods (Huangfu & Hall 2018).

### Integer variables and why they are hard

Many decisions come in whole numbers: trucks, staff, yes or no. Rounding the linear answer can be infeasible or far from the best. Branch and bound splits the problem on a fractional variable (x ≤ 2 or x ≥ 3) and solves the linear relaxation of each branch, pruning branches that cannot beat the best whole-number plan found so far. The number of branches can grow exponentially, so the step has a time limit and reports the MIP gap: how far the best plan found may still be from the optimum.

### Shadow prices

The shadow price of a constraint says how much the objective improves per unit more of its right-hand side: one more machine hour is worth 1.5 euro of profit. A constraint with slack (not fully used) has shadow price 0. Shadow prices hold while the set of binding constraints stays the same. The reduced cost of a variable that is zero says how much its objective coefficient must improve before using it pays off. For an integer problem the step gives the shadow prices of the linear problem with the integers fixed at their optimum.

### Infeasible and unbounded problems

**Infeasible**: no plan meets all constraints at once; two constraints contradict each other or a bound is too tight. **Unbounded**: the objective can improve without end; a constraint or an upper bound is missing. The step says which, with advice.

## Worked example

The Wyndor Glass problem (Hillier & Lieberman): maximise 3 x₁ + 5 x₂ (profit in thousands per batch) with plant hours x₁ ≤ 4, 2 x₂ ≤ 12 and 3 x₁ + 2 x₂ ≤ 18. The optimum is x₁ = 2, x₂ = 6, profit 36. Plant 1 has 2 hours left (shadow price 0); an extra hour in plant 2 is worth 1.5 and in plant 3 worth 1 (tested). A 0–1 knapsack with capacity 50 and items of weight 10, 20, 30 and value 60, 100, 120 picks items 2 and 3 for 220, where the greedy choice by value per kilo gives 160.

## How to read the output

- **solution**: per variable its value, coefficient, contribution to the objective and reduced cost.
- **constraints**: per constraint its activity (left-hand side), slack, shadow price and whether it binds.
- **summary**: the objective value, sizes, and the MIP gap for an integer problem.
- **status**: optimal, infeasible, unbounded or a limit, with advice.

## Pitfalls

- Everything must be linear: no products of variables, no thresholds; model a threshold with a binary variable.
- Units must match: hours with hours, euros with euros.
- Shadow prices hold only for small changes; re-solve for a large change.
- Large integer problems can hit the time limit: the plan is then good but maybe not the best (see the gap).

## References

- Dantzig, G. B. (1963). *Linear programming and extensions*. Princeton University Press.
- Hillier, F. S., & Lieberman, G. J. (2015). *Introduction to operations research* (10th ed.). McGraw-Hill.
- Huangfu, Q., & Hall, J. A. J. (2018). Parallelizing the dual revised simplex method. *Mathematical Programming Computation*, 10(1), 119–142.
- Wolsey, L. A. (2020). *Integer programming* (2nd ed.). Wiley.
