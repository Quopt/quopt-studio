<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Project population by cohort

*Module `sim.cohort`. The cohort-component method of population projection.*

## What this step does

It projects a population year by year in single years of age and by sex: everyone gets a year older, some die, children are born and people migrate. It gives the population by year, age and sex, yearly totals (births, deaths, migration, the share of young and old, the dependency ratio and the median age) and the age pyramid at the end.

## The theory

### The demographic balance equation

Population next year = population now + births − deaths + immigration − emigration. Every projection must satisfy it; the step checks it every year.

### The cohort-component method

Statistical offices (CBS, Eurostat, the UN) project populations this way. Each year:

- **Ageing and death**: people aged a survive the year with chance 1 − q(a), from a life table, and are a + 1 at the end. The last age group (such as 100+) is open: its survivors stay.
- **Births**: births = Σ fertility rate(a) × women aged a. A share srb / (1 + srb) are boys (srb ≈ 1.05). Newborns survive to the end of the year with chance 1 − q(0)/2, as they are born on average halfway through the year.
- **Migration**: net migration by age is added at the end of the year.

### Life tables and fertility

q(a) is the chance that someone aged a dies before turning a + 1 (a life table's q column). The total fertility rate is the sum of the age-specific rates: about 2.1 keeps a population stable without migration.

### Ageing

The share of people aged 65+ and the dependency ratio ((0–19 + 65+) / 20–64) show the cost of an ageing population; the median age summarises the pyramid.

## Worked example

Three ages (0, 1, 2+), 100 women and 100 men per age, q = 0.1, 0.2, 0.5 and a fertility of 0.3 at age 1. Year 1: 30 births, of which 30 / 2.05 = 14.6 girls, of whom 95 % survive; the women aged 1 are the 90 survivors of age 0 plus 5 migrants; the women 2+ are 80 + 50 = 130.

## How to read the output

*population*: per year, age and sex the number of people. *totals*: per year population, births, deaths, net migration, % aged 0–19 and 65+, dependency ratio and median age. *pyramid*: the last year by age, one column per sex: draw it as two bar charts.

## Pitfalls

- Rates are kept constant over the whole horizon; real fertility and mortality change. Compare scenarios (high and low fertility) instead of trusting one line.
- Mortality must cover every age up to the last age group.
- Births use the women at the start of the year, a simplification of the mid-year population that offices use.

## References

- Preston, S. H., Heuveline, P., & Guillot, M. (2001). *Demography: Measuring and Modeling Population Processes*, ch. 6. Blackwell.
- CBS (2024). *Kernprognose 2024–2070: methodology*. Statistics Netherlands.
- United Nations (2022). *World Population Prospects 2022: Methodology of the United Nations population estimates and projections*.
