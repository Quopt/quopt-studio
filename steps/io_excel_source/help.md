<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Read Excel

*Module `io.excel_source`. Reads one sheet of an Excel workbook (.xlsx) into a table.*

## What this step does

It opens the workbook named by the dataset, takes one sheet (the first, or the one you name under *sheet*) and reads the row *header row* as the column names. Every row below it becomes a row of the table; empty rows are skipped. A column with only numbers becomes a number column, every other column a text column. Dates become text such as 2024-03-31. Empty cells and the values you list as *missing values* become missing.

## The theory

### What an .xlsx file is

Since 2007 an Excel workbook is a zip archive of XML files (the Office Open XML standard, ISO/IEC 29500): one file per sheet, one with all repeated texts, one with the cell formats. This step reads those parts itself, in the browser, without Excel. It reads the *values* in the cells. For a formula it reads the last result Excel saved with it, so a workbook saved by Excel gives the numbers you saw there.

### Cells are not a table

A spreadsheet is a grid where anything can go anywhere: a title in A1, a note under the table, two tables next to each other, merged cells, totals in between. A statistical table needs one header row and below it one row per observation. Many files of statistical offices start with a few lines of title and explanation: set *header row* to the row with the column names, so the lines above it are skipped. Totals and notes below the table end up as rows; filter them out (step *Filter rows*) or delete them in Excel.

### Dates are numbers in disguise

Excel stores a date as the number of days since 30 December 1899; only the cell format says that 45382 means 31 March 2024. This step looks at the format: a cell with a date format becomes text 2024-03-31, a cell with a plain number format stays a number. A date typed as text ("31-3-2024") stays that text.

### Types are decided by the whole column

Unlike a CSV file, an Excel cell knows whether it holds a number or text. A column becomes numeric only when every filled cell holds a number. One cell with text, such as "n.a." or "-", makes the whole column text; list that code nowhere, but clean it in Excel or read it as text and convert later. Codes with leading zeros ("0344") stay intact when they are stored as text in Excel.

## Worked example

A sheet with three title lines and the header in row 4:

```
Income per municipality, 2023
Source: CBS
(x 1 000 euro)
municipality | households | mean income
Utrecht      | 160.1      | 65.1
Groningen    | 130.4      | 48.4
```

With *header row* 4 the table has three columns and two rows; *households* and *mean income* are numeric.

## Large files

The sheet is read row by row, so only the texts that cells share stay in memory. An Excel sheet holds at most 1,048,576 rows. Reading Excel is about ten times slower than CSV or Parquet: use those for large data.

## Pitfalls

- Old .xls files (Excel 97-2003) are a different format: open them in Excel and save as .xlsx.
- A number stored as text in Excel (the green triangle) makes its column text.
- Only the first sheet is read unless you name another one.
- A sheet holds at most about a million rows, and reading it is slow. Use CSV or Parquet for really large data.

## References

- ECMA-376 / ISO/IEC 29500: Office Open XML file formats.
- Broman, K. W. and Woo, K. H. (2018). Data organization in spreadsheets. *The American Statistician* 72(1), 2-10.
