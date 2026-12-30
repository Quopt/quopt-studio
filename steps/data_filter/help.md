<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Filter rows and columns

*Module `data.filter`. Keeps the rows that meet all your conditions and, if you want, only some columns.*

## What this step does

Each condition compares one column with a value: `==`, `!=`, `<`, `<=`, `>`, `>=`, `in` (one of a list), `not_in`, `is_missing`, `not_missing`. A row is kept when **all** conditions hold. With *columns* you keep only the columns you name.

## The theory

### Conditions are statements that are true or false

"Province is Utrecht" is true for some rows and false for others. Filtering keeps the rows for which the statement is true. When there are several conditions, this step combines them with **AND**: a row must pass every one.

| A | B | A AND B | A OR B | NOT A |
|---|---|---|---|---|
| true | true | true | true | false |
| true | false | false | true | false |
| false | true | false | true | true |
| false | false | false | false | true |

You get OR within one column with `in`: "province in [Utrecht, Groningen]" keeps rows of either province. NOT comes from the opposite operator: `!=` instead of `==`, `not_in` instead of `in`.

### Missing values: the third truth value

Is "income > 50" true for a person whose income is unknown? We cannot say. In SQL and in this step such a comparison is **unknown**, and a row is only kept when the condition is *true*, so the row is dropped. That has a surprising consequence: `income > 50` and `income <= 50` together do **not** give all rows. The rows with a missing income are in neither. Use `is_missing` or `not_missing` to choose them on purpose.

### Filtering early saves work

A filter right after a source means every later step handles fewer rows. With Parquet files, put the condition in the source step itself (*where*): DuckDB then skips whole blocks of the file whose minimum and maximum rule them out, and never reads them.

### Selection is not neutral

Every filter changes the population your result is about. "Average income of households with income above 0" is a different number from "average income of households". Write the filter in the title of the result, so a reader knows which population it describes.

## Worked example

A table of 6 people:

| name | age | city |
|---|---|---|
| Ann | 34 | Utrecht |
| Bo | 17 | Utrecht |
| Cas | — | Zwolle |
| Dee | 52 | Groningen |
| Eli | 41 | Zwolle |
| Fay | 29 | Utrecht |

Conditions `age >= 18` AND `city in [Utrecht, Zwolle]` keep Ann, Eli and Fay. Bo is too young, Dee lives in Groningen, and Cas is dropped because the age is missing, even though Cas lives in Zwolle.

## How to read the result

Look at the row count before and after the step (the step pane shows both). A filter that keeps 0 rows usually has a typo in a value ("utrecht" is not "Utrecht"); one that keeps every row did nothing.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- Text is compared exactly: case, spaces and accents matter.
- Numbers stored as text compare as text: "100" < "20" alphabetically.
- Missing values silently disappear from every comparison; count them first with *Describe*.

## References

- Codd, E. F. (1979). Extending the database relational model to capture more meaning. *ACM TODS* 4(4), on three-valued logic and nulls.
- Wickham, H. (2014). Tidy data. *Journal of Statistical Software* 59(10).
