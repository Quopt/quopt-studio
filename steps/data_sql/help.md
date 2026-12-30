<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run SQL query

*Module `data.sql`. A DuckDB SQL query over up to five upstream tables.*

## What this step does

It runs a SQL *query* in DuckDB over the tables connected to it, called a, b, c, d and e (or the *aliases* you give). The result becomes the step's table. The query sees only those tables: files and the network are switched off.

## The theory

### SELECT, WHERE, GROUP BY, JOIN in ten minutes

`SELECT region, income FROM a` picks columns. `WHERE income > 1000` keeps rows. `GROUP BY region` with `avg(income)` or `count(*)` summarises per group, and `HAVING` filters groups. `JOIN b USING (region)` combines tables on a shared column; `LEFT JOIN` keeps rows without a match. `ORDER BY 2 DESC` sorts; `LIMIT 10` keeps the first ten.

### How each maps onto a step

SELECT is *Select and rename columns*, WHERE is *Filter rows*, GROUP BY is *Group and aggregate*, JOIN is *Join tables*, ORDER BY is *Sort rows*, UNION is *Stack tables*. Most questions have a step; SQL is for the rest.

### Window functions

`avg(income) OVER (PARTITION BY region ORDER BY year ROWS 2 PRECEDING)` is a moving average per region; `rank() OVER (PARTITION BY region ORDER BY income DESC)` a rank. *Calculate over time* and *Rank values* cover the common cases.

### Why a form is preferred

A form step has named parameters that the assistant can read, check and change, and that the explanation pages describe. A query is a block of text: powerful, but harder to explain, check and adapt. Use SQL where no form covers the question.

## Worked example

Table a has incomes per region (n 10, n 20, s 30), table b the region names (n North, s South). `SELECT b.name, avg(a.income) AS mean_income, count(*) AS n FROM a JOIN b USING (region) GROUP BY 1 ORDER BY 1` gives North 15 (2 rows) and South 30 (1 row).

## How to read the output

One table with the columns of the query; numbers stay numbers, everything else is text. Give computed columns a name with AS.

## Large files

The tables go to DuckDB in blocks and the result comes back in blocks. DuckDB itself works in the memory of the browser, at most 4 GB for one Python Worker, and has no temporary storage there: that is a limit of DuckDB in the browser. A query that has to sort, join or group more than that stops with a message. *Sort rows*, *Join two tables* and *Group and aggregate* do go to temporary storage and handle larger tables.

## Pitfalls

- A JOIN on a key that is not unique multiplies rows.
- DuckDB takes a minus directly before a value before the power: `-x ^ 2` and `-x ** 2` are (−x)². Write `(-x) ^ 2` or `-(x ^ 2)`; the step's panel warns about it.
- Column names with spaces need double quotes: "mean income".

## References

- DuckDB documentation, *SQL introduction* and *Window functions*. https://duckdb.org/docs/
- Beaulieu, A. (2020). *Learning SQL* (3rd ed.). O'Reilly.
