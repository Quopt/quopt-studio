<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Join two tables

*Module `data.join`. Puts the rows of two tables side by side where their key columns match.*

## What this step does

You give two inputs, *left* and *right*, and the key columns that link them (*on* when the names are the same, *left_on* and *right_on* when they differ). The kind of join (*how*) decides what happens to rows without a partner: `inner`, `left`, `right`, `full`, `semi`, `anti` or `cross`. A right column whose name already exists on the left gets the *suffix* (`_right`).

## The theory

### Why data come in several tables

Data are usually stored so that each fact is written once: people in one table, cities in another, with only the city's code in the people table. That avoids contradictions (one city, one population figure) but means that to answer "how many people live in a city of more than 100 000 inhabitants?" you must bring the tables together. That is a join.

### The key

The key is the column (or columns) that identifies the partner: city code, municipality code, country code plus year. A good key is **unique** on at least one side. If it is not, rows multiply: every left row is paired with every matching right row. Two rows for "Utrecht" on the left and three on the right give six rows. That is correct mathematically but rarely what you meant, and it is the most common join mistake.

### The kinds of join

Think of two overlapping circles: the left keys and the right keys.

| how | Keeps | Use it when |
|---|---|---|
| `inner` | only rows with a partner on both sides | you only want complete pairs |
| `left` | every left row; right columns empty where there is no partner | the left table is your population and the right adds information |
| `right` | every right row | the same, the other way round |
| `full` | every row of both sides | you want to see what does not match |
| `semi` | left rows that have a partner (left columns only) | "people who live in a city that is in the list" |
| `anti` | left rows without a partner | finding what is missing: "people whose city code is unknown" |
| `cross` | every pair of left and right rows | building all combinations, such as every region with every year |

### Missing keys never match

A missing key value means "we do not know", so it cannot be equal to anything, not even another missing value. Rows with a missing key end up without a partner.

### Check the count

After a join, compare the row count with what you expect. `left` should give at least as many rows as the left table; more means duplicate keys on the right. `inner` giving far fewer means keys that are written differently ("GM0344" against "344").

## Worked example

People: (Ann, UT), (Bo, ZW), (Cas, GR), (Dee, —). Cities: (UT, Utrecht, 361 000), (ZW, Zwolle, 130 000), (AM, Amsterdam, 931 000).

- `inner` on city code: Ann–Utrecht, Bo–Zwolle (2 rows).
- `left`: those two, plus Cas with empty city columns and Dee with empty city columns (4 rows).
- `full`: the 4 of `left` plus Amsterdam with empty person columns (5 rows).
- `anti`: Cas and Dee, the people whose city is not in the city table.

## How to read the result

The step pane shows the rows in and out. Look at the empty right-hand columns after a `left` or `full` join: they are the rows that did not match, and they tell you whether the keys are clean.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The left table passes in blocks; the right table is taken in portions that fit in memory, and the left table is read once for each portion. There is no limit on the number of rows, and the step never takes a sample by itself. Put the smaller table on the right: that is faster. With a cross join the result has left × right rows, which can take long.

## Pitfalls

- Keys stored with different types or formats ("0344" against 344) do not match.
- Duplicate keys multiply rows; check uniqueness first.

## References

- Codd, E. F. (1970). A relational model of data for large shared data banks. *Communications of the ACM* 13(6).
- Wickham, H. and Grolemund, G., *R for Data Science*, chapter "Relational data" (mutating and filtering joins).
