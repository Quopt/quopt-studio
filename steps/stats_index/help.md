<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Index and growth

*Module `stats.index`. Index numbers, growth rates, chain indices and CAGR.*

## What this step does

Per group and in time order: **index** (the base period = 100), **growth_pct** (the change against the previous period), **chain_index** (period-to-period ratios multiplied from 100) and, in *summary*, the total growth and the compound annual growth rate (CAGR) between the first and last period. With a *deflator* (a price index, base 100) the values are divided by it first, so the results are in real terms.

## The theory

### Index numbers

An index puts a series on a common scale: 100 × value / value in the base period. Series in different units (euros, tonnes, people) become comparable: which grew fastest since 2015?

### Base effects

A growth rate depends on where you start. After a bad year, a normal year shows strong growth (a base effect). Choose the base period with care and say which it is.

### Compound annual growth

From 200 to 266.2 in three years is +33.1 % in total, but not 11 % a year: growth compounds. CAGR = (last / first)^(1 / years) − 1 = 10 % a year here.

### Laspeyres and Paasche in plain words

A price index follows a basket of goods. Laspeyres keeps the basket of the base period (what people bought then); Paasche uses the current basket. Laspeyres tends to overstate inflation (people switch to what got cheaper), Paasche to understate it. A chain index updates the basket every period and links the ratios; most statistics offices publish chain indices.

### Nominal versus real

Nominal values are in euros of their own year; real values in euros of one year. Dividing by a price index (CPI, base 100) removes inflation: a wage up 21 % while prices rose 21 % has not grown in real terms.

## Worked example

Turnover 200, 220, 242 and 266.2 in 2020–2023: index 100, 110, 121, 133.1; growth 10 % each year; CAGR 10 %. With a CPI of 100, 110, 121 and 133.1, the real turnover is 200 every year: real index 100 throughout.

## How to read the output

*data*: index, growth_pct and chain_index (and value_real with a deflator). *summary*: per group the first and last period and value, total growth and CAGR in %.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- A base period with a value of 0 or a missing value gives no index; choose another base.
- CAGR over periods that are not years: the time column must count in years for a yearly rate.

## References

- ILO, IMF, OECD, Eurostat, UN and World Bank (2020). *Consumer Price Index Manual: Concepts and Methods*. IMF.
- Balk, B. M. (2008). *Price and Quantity Index Numbers*. Cambridge University Press.
