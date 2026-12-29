<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Convert units

## What this step does
Makes the units of two sources the same before you compare them: thousands to persons, percent to share, per capita, a rate from a count and its base, a currency, or any factor. It is one of the correction steps of *Compare and harmonise*: nothing is converted silently, and the log says what was done.

## The theory
Each conversion is a fixed rule:
- thousands to units × 1000, millions to units × 1 000 000, and back;
- percent to share ÷ 100, share to percent × 100;
- per capita: value ÷ population × per (per 1000, per 100 000);
- rate from counts: count ÷ base × 100 (unemployed ÷ labour force);
- base from rate: count ÷ (rate ÷ 100) (the labour force from unemployed persons and the unemployment rate);
- currency: value × exchange rate, one rate for all rows or a rate column per row (use the rate of the same period).

## Worked example
Eurostat gives the Dutch unemployed 15–74 in thousands and the unemployment rate. *Base from rate* with the rate column as `by` gives the labour force in thousands (about 9 to 10 million). *Rate from counts* on that labour force gives back exactly the published rate.

## How to read the output
- **data**: the input plus the converted columns (named with the suffix, or replacing the originals with *replace*).
- **log**: per column the conversion, the factor or column used, the new unit and how many values were lost (for example by dividing by zero).

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls
- Rounded inputs give rounded outputs: a labour force derived from a rate rounded to one decimal is only accurate to about 1 %.
- For currencies, mixing period-average and end-of-period exchange rates is a reference-period difference of its own.
- Per capita needs the population of the same area and period.

## References
- Eurostat (2023). *Statistical units and concepts*, in the Euro SDMX Metadata Structure (ESMS) guidelines.
- OECD (2008). *OECD Glossary of Statistical Terms*.
- ADR-0036, Compare and harmonise statistics (Quopt Studio).

*Module `harm.unit`.*
