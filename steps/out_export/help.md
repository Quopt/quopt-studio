<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Export file

*Module `out.export`. Writes a table as an Excel workbook (.xlsx) or a CSV file that you can download.*

## What this step does

It takes the table of the step before it and writes it as a file: an Excel workbook with one sheet, or a CSV file. When the data comes from a source with a licence (CBS, Eurostat and most statistical offices use CC BY 4.0, which asks for attribution), the workbook gets a second sheet *Sources* with each data set, its licence and its attribution; the app fills this in from the model's data. A CSV file has no room for it: name the source yourself when you share one. Run the pipeline, open this step and click the download button. The file is made in your browser; it is not sent anywhere.

In the Excel file the header row is bold and stays in view when you scroll, numbers are real numbers (so Excel can sum them), text stays text and missing values are empty cells.

## The theory

### Excel or CSV

An **Excel workbook** keeps types: a number is a number, a code with a leading zero stays text. It is the easiest file to hand to someone who works in Excel. A **CSV file** is plain text that every program reads, which makes it the better choice for another analysis tool or for archiving. CSV has no types, so a code like 0344 may lose its zero when Excel opens it. In the Netherlands Excel expects a semicolon in CSV files because the comma is the decimal mark: choose delimiter `;` for a Dutch Excel.

### A result should travel with its explanation

A number without its source is easy to misuse. Name the file after what it holds (*income per city 2023*), and keep the model file with it: that file says where every number came from (the data, the steps, the settings). Data from an official source keeps its licence; CBS asks to name CBS as the source.

### Missing is not zero

A missing value is written as an empty cell, not as 0. In Excel an empty cell is left out of AVERAGE, while a 0 would pull the mean down. Do not fill empty cells with 0 afterwards unless the value really is zero.

## Worked example

The table *mean income per city* (city, households, mean income) with format xlsx and file name *income per city* gives `income per city.xlsx`: one sheet *Data*, a bold header, and rows Utrecht 65.1, Amsterdam 64.0, and so on.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The file is made in pieces. An Excel sheet holds at most 1,048,575 rows below the header; that is a limit of Excel. The page receives the file as one message from the Python Worker, so a file of more than about 380 MB does not get through: export fewer columns or write several files.

## Pitfalls

- An Excel sheet holds at most 1,048,575 rows below the header; export a summary, not raw data of millions of rows.
- The download is the result of the last run: run the pipeline again after a change.
- Very wide numbers (more than 15 digits, such as long identifiers) lose precision in Excel; keep them as text.

## References

- ECMA-376 / ISO/IEC 29500: Office Open XML file formats.
- Shafranovich, Y. (2005). RFC 4180: Common format and MIME type for CSV files.
