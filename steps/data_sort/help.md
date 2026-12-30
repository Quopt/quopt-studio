<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Sort rows

*Module `data.sort`. Puts the rows in order by one or more columns, each ascending or descending.*

## What this step does

You list the sort columns, the most important first, and tick *descending* for a column that should go from large to small (or Z to A). A later column only decides between rows that tie on all earlier ones. Rows with a missing value go last, or first when you choose so, whatever the direction. The values do not change, only the order of the rows.

## The theory

### Sorting by several keys

Sorting by "province, then income descending" means: first group the rows by province in alphabetical order, then within each province put the highest income first. This is called a **lexicographic** order, the same rule a dictionary uses: compare the first letter, and only look at the second letter when the first ones are equal.

### Stable sorting

When two rows are equal on every sort column, which comes first? A **stable** sort keeps them in the order they had before. This step is stable. That matters more than it seems: it means sorting by B and then by A in a later step gives the same result as sorting by A, then B in one step, and a table that was already in a meaningful order (for example by date) keeps that order within each tie.

### The order of text: collation

Computers compare text by the numbers of the characters (Unicode code points). That gives a strict and reproducible order, but not always the one a person expects:

- upper case comes before lower case: `Zwolle` before `amsterdam`;
- accented letters come after `z`: `Émile` after `Zoë`;
- digits in text compare one by one: `"10"` before `"9"`.

Tick *ignore case* to treat `A` and `a` as the same letter. Language-aware ordering (the **Unicode Collation Algorithm**, where `é` sorts next to `e`) differs per language and is not used here, so the result is the same on every computer. Store numbers as numbers, not text, so they sort by value.

### When you need sorting, and when not

Sorting costs time (about n·log n comparisons). You need it for **presentation** (a top 10, a readable table) and for calculations that depend on order: ranks, running totals, the previous year's value. You do **not** need it before *Group and aggregate*: a mean or a total does not depend on the order of the rows.

## Worked example

Six people with `name`, `region` and `income` (Cy's income is missing, Di's region is missing):

| name | region | income |
|---|---|---|
| An | north | 30 |
| bo | south | 50 |
| Cy | north | — |
| Di | — | 20 |
| Ed | south | 10 |
| Fe | north | 60 |

Sort by `region`, then `income` descending: Fe (north, 60), An (north, 30), Cy (north, missing last), bo (south, 50), Ed (south, 10), Di (missing region last). Sorting by `name` alone gives An, Cy, Di, Ed, Fe, bo, because the lower-case `b` comes after all capitals; with *ignore case*, bo moves to second place.

## How to read the result

Look at the first and last rows in the step pane. Missing values gather at one end, which is a quick way to see how many there are.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It sorts pieces that fit in memory, writes each sorted piece to temporary storage in the browser and then merges them, so the order is exactly that of sorting everything at once. There is no limit on the number of rows, and the step never takes a sample by itself. The temporary storage needs about as much space as the table itself.

## Pitfalls

- Text that holds numbers sorts as text. Convert it with *Compute column*: `number(code)`.
- A sort at the start of a pipeline is lost after a step that changes the order (a join or a group). Sort at the end, just before the table or chart that needs it.
- Equal values keep their old order; if you want a fixed tie-break, add a second sort column.

## References

- Knuth, D. E. (1998). *The Art of Computer Programming, Volume 3: Sorting and Searching* (2nd ed.). Addison-Wesley.
- Unicode Consortium. *Unicode Technical Standard #10: Unicode Collation Algorithm*.
