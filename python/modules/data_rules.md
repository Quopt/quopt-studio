<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Flag rows by rules

*Module `data.rules`. Flags rows by named rules, scores them and says why.*

## What this step does

You write a few **rules**. Each rule has a short **name**, a **condition** (*when*), a **weight** and a **reason**. The step checks every row against every rule. A row gets a 1 in the column `rule_<name>` of each rule it meets, a **score** (the sum of the weights of those rules) and the **reasons** in words. A row whose score reaches the **minimum score** is **flagged**. A second table holds only the flagged rows, highest score first, and a third counts per rule how many rows meet it.

## The theory

### Rules first, then models

Screening payments, claims or records usually starts with rules that a person can explain: a payment above its order, a payment without an order, one card used by many customers. Auditors call these *red flags* or *exception tests*; the ACFE reports that proactive data monitoring halves the median loss from fraud (ACFE, 2024). A rule is transparent: everyone can see why a row was flagged. Statistical methods, such as *Detect anomalies*, find what nobody thought of; combine them by making "anomaly == 1" one of the rules.

### Weights and the score

Not every rule is equally strong. A weight says how much a rule counts: a payment without any order might weigh 2, a foreign card 1. The score is the sum of the weights of the rules a row meets. The minimum score sets how strict the screening is: at 1 every rule of weight 1 flags a row on its own; at 2 a row needs two such rules, or one strong one.

### Conditions and missing values

A condition is written as in *Compute column*: comparisons (`amount > 1000`), `and`, `or`, `not`, `is_missing(x)`, `x in ("a", "b")` and the same functions. A comparison with a missing value is missing, and a missing condition is **not met**. To flag missing values, say so: `is_missing(order_amount)`.

### Reasons a reader understands

The reason is the text a reviewer reads next to the row. Name columns in braces to put the row's values in it: `amount {amount} is above the order {order_amount}`. Several reasons are joined by "; ".

### False alarms and misses

Every rule trades false alarms against misses. Look at the summary: a rule that flags a third of all rows is too wide; one that never fires may be too narrow, or there is simply nothing to find. With known cases, *Evaluate a model* shows how many a set of rules finds.

## Worked example

Rows with amount and order amount: (100, 100), (250, 100), (80, missing). Rules: *above_order* when `amount > order_amount * 1.1` (weight 1, reason "amount {amount} above the order {order_amount}") and *no_order* when `is_missing(order_amount)` (weight 2, reason "no order"). Row 1 meets neither: score 0. Row 2 meets above_order: score 1, reason "amount 250 above the order 100". Row 3: the comparison is missing, so above_order is not met, but no_order is: score 2, reason "no order". With minimum score 1, rows 3 and 2 are flagged, in that order.

## How to read the output

- **data**: every row with `rule_<name>` (1 or 0), `rule_score`, `rule_reasons` and `flagged`.
- **flagged**: the flagged rows only, highest score first; the list to review.
- **summary**: per rule the condition, weight, number of rows that meet it and the share of all rows; the last row counts the flagged rows.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. The list of flagged rows is sorted on the score; when it is long, it is sorted in temporary storage.

## Pitfalls

- A rule on a column that is text where you expect numbers compares text; cast it first.
- After a join, a payment can appear twice; check the row counts before you count flags.
- A score is a ranking for review, not proof of fraud.

## References

- Association of Certified Fraud Examiners (2024). *Occupational Fraud 2024: A Report to the Nations*.
- Nigrini, M. J. (2020). *Forensic Analytics: Methods and Techniques for Forensic Accounting Investigations* (2nd ed.). Wiley.
