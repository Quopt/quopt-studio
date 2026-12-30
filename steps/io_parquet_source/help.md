<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Read Parquet (DuckDB)

*Module `io.parquet_source`. Reads a Parquet file through the DuckDB database engine, only the columns and row blocks you need.*

## What this step does

It opens the Parquet file, reads the columns you list (all if you list none) and applies your *where* conditions while reading. Rows arrive in batches. Number columns become numbers; text and dates become text.

## The theory

### Rows or columns?

A CSV file stores a table row after row. Parquet stores it **column after column**, in blocks of rows called *row groups*. If you need 3 of 40 columns, Parquet reads only those 3; a CSV reader must read every character of every row. For statistics, which usually look at a few columns of many rows, that is often ten times faster and smaller on disk.

### Statistics at rest let the reader skip

Each row group stores, per column, its minimum and maximum. A condition such as `year >= 2020` lets DuckDB skip every row group whose maximum year is below 2020 without reading it ("predicate pushdown"). That is why conditions belong in this step and not in a filter afterwards when the data are large.

### Compression

Values in one column are alike (the same province name thousands of times), so a column compresses very well. The 3.7 million row CBS grid file is 1.7 GB as CSV and 258 MB as Parquet.

### Types are stored

Unlike CSV, Parquet records whether a column is a whole number, a decimal number, text or a date, so nothing has to be guessed and leading zeros in codes survive.

## Worked example

A Parquet file of 3.7 million grid squares with 40 columns. Asking for `inwoners` and `woz` where `jaar == 2025` reads two columns and only the row groups of 2025: a few megabytes instead of the whole file.

## Large files

The file is read one row group at a time, and only the columns that later steps use. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Conditions on a column the file is not sorted by skip little; the gain is largest on sorted columns such as year or region.
- Dates arrive as text; convert them if you need to calculate with them.

## References

- Apache Parquet format specification, parquet.apache.org.
- Raasveldt, M. and Mühleisen, H. (2019). DuckDB: an embeddable analytical database. *SIGMOD*.
