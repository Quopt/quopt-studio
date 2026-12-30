<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Read SPSS or Stata

*Module `io.stat_file_source`. SPSS (.sav, .zsav) and Stata (.dta) files with their labels.*

## What this step does

It reads an SPSS or Stata file into a table. Variables with value labels show the labels (1 becomes "male"), the codes, or both (the code plus a column name_label). Values the file marks as missing become empty, unless you keep them. Dates become ISO text (2024-03-15). With *read* **dictionary** you get the variable list instead: name, label, type, value labels and missing values, which is the codebook of the file.

## The theory

### What is in a statistics file

A CSV holds values only. An SPSS or Stata file also holds the **metadata**: a label per variable ("Age in years"), labels per value (1 = male, 2 = female), which codes mean missing, and display formats such as dates. Survey data are usually delivered this way, for instance by DANS, the LISS panel and the ESS.

### Value labels: codes or labels

Analyses on categories (crosstabs, frequencies) read best with labels. Models need numbers: the codes, or dummy variables made from the labels. *Both* keeps the code for calculation and the label for reading.

### User-missing and system-missing

SPSS has two kinds of missing. **System-missing** is an empty value. **User-missing** values are real codes the researcher declared as missing: 9 = no answer, 98 to 99 = refused. They must not be counted as ages of 98 or 99. Stata has .a to .z for kinds of missing. By default both become empty; keep them to count reasons for missing answers.

### Dates

SPSS stores a date as the number of seconds since 14 October 1582, the start of the Gregorian calendar; Stata as days since 1 January 1960. The display format says it is a date. This step writes them as ISO dates, which *Work with dates* reads.

### How the files are read

SPSS files are read by Quopt Studio's own reader, written from the published file layout; it handles uncompressed, compressed and .zsav files, long variable names, long strings and the file's character encoding. Stata files are read by pandas.

## Worked example

A survey with sex coded 1 = male, 2 = female and 9 = no answer (declared missing), and age with 98 thru 99 declared missing. The fourth respondent has sex 9 and age 99: with the defaults both are empty; with labels *both* and user-missing *keep*, sex is 9 with sex_label "no answer" and age is 99.

## How to read the output

*data*: one column per variable (labels as text, codes as numbers, dates as ISO text), or with *read* dictionary one row per variable.

## Large files

SPSS and Stata files are read in blocks of rows. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- A variable with labels for only some codes shows the code itself for the rest.
- Weights in the file (SPSS WEIGHT BY) are not applied: use *Weight cases* with the weight variable.

## References

- GNU PSPP developers. *PSPP: System File Format*. In the PSPP manual, appendix "System File Format".
- StataCorp. *Stata file formats .dta* (dta 117–119). Stata documentation.
- Lohr, S. L. (2022). *Sampling: Design and Analysis* (3rd ed.). CRC Press (on missing answers in surveys).
