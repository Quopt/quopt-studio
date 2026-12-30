<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Explain a total or a change by its parts

*Module `stats.explain_contribution`. Splits a total, or a change between two rows or periods, into the parts that make it: per group, per rate and mix, or per input of a computed column. The why-analysis of a data result.*

## What this step does

It answers "where does this number come from?" and "why did it change?" for a table, usually the result of another step:

- **A total split into parts.** With *value* and *parts*: the share of every group in the total. Add *by*, *from* and *to* and it splits the change of the total between two rows or periods into the change of every group; the parts add up to the change.
- **A mean or a rate.** With *weight* (the population behind a death rate, the number of customers behind an average spend) the change of the overall rate is split per group into a *rate effect* (the group's own rate changed) and a *mix effect* (the group's weight in the whole changed).
- **A computed column.** With *expr* (the expression of a `data.compute` step) and two rows (*by*, *from*, *to*): every input of the expression is set back to its earlier value, one at a time, and the expression is computed again. The difference is that input's part of the change.

The assistant's tool `explain_contribution` runs this step on a step result and turns the lines into words; every number in the answer comes from here.

## The theory

A total is a sum, so its change is exactly the sum of the changes of its parts. A weighted mean *R = Σ sᵢ rᵢ* (with *sᵢ* the share of group *i* in the weight) changes because the rates change and because the shares change. With the averages of the two periods, *Δ(sᵢ rᵢ) = s̄ᵢ Δrᵢ + r̄ᵢ Δsᵢ* holds exactly: the first term is the rate effect, the second the mix effect (shift-share analysis, as in demography's standardisation). A death rate can rise while every age group's rate falls, when the population ages: the mix effect then outweighs the rate effect.

For a computed column the parts follow the link score of Loops That Matter (Schoenberg et al., 2020) for one equation: the part of input *x* is *f(new) − f(new with x set back)*. For a sum the parts add up to the change; for a product or a ratio a rest remains, what the inputs do together, and the step shows it as its own line.

## Worked example

Deaths per region in two years: 30 in 2020 (North 10, South 20) and 37 in 2021 (North 15, South 22). The change of 7 is 5 from the North (71%) and 2 from the South (29%). The death rate per person, weighted by the population, rises from 0.060 to 0.074: 0.0117 of that is the rate effect (the regions' own rates rose) and 0.0023 the mix effect (more people live in the North, where the rate is higher). The computed column `deaths / pop * 1000` for the North rises from 100 to 125: the deaths add 41.7, the larger population takes 25.0 off, and 8.3 is what they do together.

## How to read the result

- `text`: the explanation as short lines, for the assistant and the notebook.
- `contributions`: one row per part, largest change first: `from_value`, `to_value`, `change` and `share_pct` (its share of the whole change, which can be above 100% or negative when other parts move the other way). For a rate: `from_rate`, `to_rate`, the weights in % (`from_weight_pct`, `to_weight_pct`), `rate_effect` and `mix_effect`. For an expression: one row per input with its `contribution`, and the row `(together)` for the rest.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps sums, squares and products, which are enough for the exact answer. There is no limit on the number of rows, and the step never takes a sample by itself. The memory grows with the number of columns, categories and groups, not with the number of rows.

## Pitfalls

- A contribution is arithmetic, not a cause in the world: it says which numbers moved, not why they moved.
- Shares of a change that is close to 0 are large and unstable; read the changes themselves then.
- For an expression the order of the inputs does not matter, but a large `(together)` part means the inputs strengthen or weaken each other.

## References

- Kitagawa, E. M. (1955). Components of a difference between two rates. *Journal of the American Statistical Association* 50(272).
- Schoenberg, W., Davidsen, P. and Eberlein, R. (2020). Understanding model behavior using the Loops that Matter method. *System Dynamics Review* 36(2).
