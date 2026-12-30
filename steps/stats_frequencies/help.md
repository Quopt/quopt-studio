<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Count frequencies

*Module `stats.frequencies`. A frequency table of one column, as SPSS shows it.*

## What this step does

For every value of the column it gives the **count**, the **percent** of all rows, the **valid percent** (of the rows that have a value) and the **cumulative percent**. Missing values come last as "(missing)", and a Total row closes the table. With a **weight** column each row counts its weight instead of 1. Sort by value (default) or by count.

## The theory

### Frequency distributions

A frequency table is the first look at a categorical variable: which answers occur and how often. For a number column with many values, group them first (*Recode values* with ranges), or use *Describe columns*.

### Percent versus valid percent

**Percent** divides by all rows, missing included; **valid percent** divides by the rows with an answer. When 1 of 6 people did not answer and 3 said yes, yes is 50 % of all and 60 % of those who answered. Report the valid percent with the number of missing, so a reader knows the base (this is how SPSS prints it).

### Cumulative percent

The running total of the valid percent, in table order. It answers "how many at most …" for an ordinal variable (education levels, a 1–5 scale); for names in alphabetical order it means nothing.

### Weights

In a survey, a weight says how many people in the population a respondent stands for. A weighted count is the sum of the weights. Rows with a missing or negative weight are left out.

### Bar chart or histogram

Draw the frequencies of categories as a **bar chart** with gaps between the bars; a **histogram** (touching bars) is for a number grouped into ranges.

## Worked example

Answers yes, no, yes, (missing), yes, no: 6 rows, 1 missing, 5 valid. no: 2, 33.3 %, valid 40 %, cumulative 40 %; yes: 3, 50 %, valid 60 %, cumulative 100 %; (missing): 1, 16.7 %; Total: 6, 100 %.

## How to read the output

The column's values as text, then count, percent, valid percent and cumulative percent. Percentages are numbers from 0 to 100.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps one count per item, so the memory grows with the number of different values, not with the number of rows. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- A percentage without its base hides how many answered.
- Sorting by count makes the cumulative percent a "top n" share, not an ordinal one.

## References

- IBM (2023). *IBM SPSS Statistics Base 29: Frequencies*. On percent and valid percent.
- Agresti, A. (2018). *Statistical Methods for the Social Sciences* (5th ed.). Pearson. Chapter 3.
