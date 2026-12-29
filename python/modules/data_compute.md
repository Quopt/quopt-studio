<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Compute column

*Module `data.compute`. Adds a column, or replaces one, with a value calculated from the other columns of the same row.*

## What this step does

You give a **name** and an **expression**. For every row the expression is worked out with that row's values, and the result becomes the new column. If a column with that name exists it is replaced. *type* checks that the result is what you expect: a number or text; *auto* accepts either.

Examples:

- `income / 1000`: income in thousands
- `round(income / persons, 1)`: income per person, one decimal
- `"high" if income >= 50000 else "low"`: a label from a threshold
- `concat(municipality, " (", province, ")")`: text joined together
- `` `Mean income` * 1.1 ``: a column whose name has spaces, in backticks

## The theory

### Vectorised calculation

You write the formula once, as if for one row, and the step applies it to all rows at once. That is called **vectorised** calculation: the computer works on whole columns (arrays) instead of one row at a time, which is many times faster. It also means a formula can only see the values in its own row. For "the previous year" or "the total of all rows" you need other steps (*Group and aggregate*, and later *Calculate over time*).

### Operator precedence

`2 + 3 * 4` is 14, not 20: multiplication comes before addition. The order, from first to last:

| Order | Operators | Meaning |
|---|---|---|
| 1 | `( )` | brackets: always first |
| 2 | `**` | power |
| 3 | `-x` | minus sign |
| 4 | `* / // %` | multiply, divide, divide and round down, remainder |
| 5 | `+ -` | add, subtract |
| 6 | `== != < <= > >= in` | compare |
| 7 | `not`, then `and`, then `or` | combine conditions |

When in doubt, add brackets: `(price - cost) * amount`. A power comes before a minus sign, so `-x ** 2` is −(x²). SQL and the System dynamics step read it the other way round; the step's panel therefore warns and shows both spellings, `(-x) ** 2` and `-(x ** 2)`.

### Decimal division and whole-number division

In some languages `7 / 2` gives 3, because both numbers are whole. Here every number is a decimal number, so `7 / 2` is 3.5. If you want whole-number division, write `7 // 2` (3, rounded down); `7 % 2` gives the remainder, 1. Division by zero gives a **missing** value instead of an error or "infinity", so one bad row does not stop the whole calculation.

### Rounding: half to even

What is `round(2.5)`? School teaches 3, but this step gives 2, and `round(3.5)` gives 4. This is **round half to even** (banker's rounding): a value exactly halfway goes to the even neighbour. Rounding always up would make a sum of many rounded values drift upwards; rounding to even goes up and down equally often, so totals stay honest. It is the default of the IEEE 754 standard for computer arithmetic.

A second surprise: `round(2.675, 2)` gives 2.67, not 2.68. The decimal number 2.675 cannot be stored exactly in binary; the computer holds 2.67499999…, which correctly rounds down. Round only at the end, for presentation, never in the middle of a calculation.

### Conditions: CASE WHEN

`a if condition else b` picks a value per row, like `CASE WHEN … THEN … ELSE … END` in SQL or `IF()` in a spreadsheet. Several categories are nested:

`"low" if income < 30 else ("middle" if income < 60 else "high")`

A condition on its own (`income > 50`) is stored as 1 (true) or 0 (false). That is handy: the *mean* of such a column in *Group and aggregate* is the share of rows for which it is true.

### Missing values spread

`income / persons` is missing when either is missing: an unknown value in, an unknown value out, as in SQL. Use `coalesce(income, 0)` only when a missing value really means zero, and `is_missing(income)` to mark the rows. For `and` and `or` the step uses three-valued logic: `false and unknown` is false, `true or unknown` is true, because the answer no longer depends on the unknown part.

### Functions

| Kind | Functions |
|---|---|
| Numbers | `abs`, `sqrt`, `log` (natural), `log10`, `exp`, `floor`, `ceil`, `round(x, digits)`, `min(a, b, …)`, `max(a, b, …)` |
| Conditions | `a if c else b`, `if_else(c, a, b)`, `is_missing(x)`, `coalesce(a, b, …)`, `x in ("a", "b")` |
| Text | `upper`, `lower`, `trim`, `len`, `concat(a, b, …)`, `substr(text, start, length)` (start at 1), `contains(text, part)` |
| Conversion | `text(x)`, `number(text)` (accepts a decimal comma) |

The expression is read by the step itself, not run as a program: it can use columns, numbers, text and these functions, and nothing else.

## Worked example

Six people with an `income` (thousand euro), one of them unknown: 30, 50, —, 20, 10, 60.

- `income / 10 + 1` gives 4, 6, —, 3, 2, 7: the division first, then the addition, and the missing value stays missing.
- `"high" if income >= 30 else "low"` gives high, high, —, low, low, high.
- `coalesce(income, 0)` gives 30, 50, 0, 20, 10, 60.
- `round(2.5)` gives 2 and `round(3.5)` gives 4.

## How to read the result

The new column appears at the right end of the table (or in place of the column it replaces). Check a few rows by hand in the sample of the step pane, and look at the missing count in *Describe*: a sudden rise in missing values usually means a column that is text where you expected numbers, or a division by zero.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- Text and numbers do not mix: `"Total: " + amount` is refused; write `concat("Total: ", text(amount))`.
- Text compares exactly: `region == "North"` does not match `north`. Use `lower(region) == "north"`.
- Replacing a column under its own name (`income = income * 1000`) cannot be undone later in the pipeline; give a new name when you might need the original.
- Rounding in the middle of a calculation loses precision; round only in the last step.

## References

- IEEE (2019). *IEEE Standard for Floating-Point Arithmetic* (IEEE 754-2019), on rounding to nearest, ties to even.
- Goldberg, D. (1991). What every computer scientist should know about floating-point arithmetic. *ACM Computing Surveys* 23(1).
- ISO/IEC 9075 (SQL), on the CASE expression and the treatment of NULL.
