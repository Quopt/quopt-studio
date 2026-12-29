<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Show table

*Module `viz.table`. A formatted table for the notebook and reports.*

## What this step does

It picks and orders **columns**, and formats each number column: **decimals**, a **thousands** separator, **percent** (for shares: 0.25 is 25.0 %) and a **unit**, which goes into the header ("income (€)"). **Totals** adds a row with the sum of every number column. **Highlight** rules mark cells (income > 60,000) with a reason. The *highlights* output lists every marked cell with that reason, so a screen reader user and a report get the why, not only a colour.

## The theory

### Designing a readable table

- **Alignment**: numbers right-aligned so the digits line up; text left-aligned. The *align* output says which is which.
- **Rounding**: show as many digits as the reader can use, not as many as were computed. Two or three significant digits are usually enough to compare (Ehrenberg, 1977).
- **Units in headers**: "income (€)" once in the header, not "€ 65,123" in every cell.
- **Totals**: a total row helps a reader check the parts; a total of percentages or of averages is meaningless, so percent columns get no total here.
- **Highlights**: few, and for a reason a reader can repeat. A colour alone is lost on a printout and on a screen reader.

## Worked example

Utrecht with income 65,123.456 and share 0.25, Zeeland with 52,000 and 0.125; income with 0 decimals and unit €, share as percent with 1 decimal, totals on, income above 60,000 highlighted: headers region, income (€), share; rows Utrecht 65,123 25.0 %, Zeeland 52,000 12.5 %, Total 117,123; highlights: row 1, income (€), 65,123, above 60,000.

## How to read the output

*table*: every cell as text, ready to show and export. *highlights*: row number (1 is the first row), column, value and why. *align*: right or left per column.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- The table is text: compute before this step, not after.
- At most *max rows* rows are shown (default 200); the totals still count every row.

## References

- Ehrenberg, A. S. C. (1977). Rudiments of numeracy. *Journal of the Royal Statistical Society A*, 140(3), 277–297.
- Few, S. (2012). *Show Me the Numbers* (2nd ed.). Analytics Press. Chapters on tables.
