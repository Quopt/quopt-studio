<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Read SDMX source

*Module `io.sdmx_source`. Reads statistics from Eurostat, the OECD and other offices that publish in SDMX, and gives all of them the same shape so you can compare them.*

## What this step does

It reads an SDMX-CSV answer and returns: `ref_area` (the country as a three-letter ISO code), `period`, `year`, the value (named as you choose, for example `unemployment_oecd`), its flag, and the dimensions you list under *keep*. Different institutes then line up on country and year.

## The theory

### What SDMX is

SDMX (Statistical Data and Metadata eXchange) is the standard that statistical offices use to exchange tables. It is an ISO standard (ISO 17369) backed by the BIS, ECB, Eurostat, IMF, OECD, UN and World Bank. Its key idea: every number is an **observation** in a cube, identified by a value on each **dimension**.

### Dataflows, dimensions and codes

- A **dataflow** is one published table, for example Eurostat's monthly unemployment.
- Its **dimensions** are the axes of the cube: geography, time, sex, age, unit, seasonal adjustment.
- Each dimension takes values from a **code list**: `NL` for the Netherlands, `T` for total, `Y15-74` for age 15 to 74.
- A **key** picks a slice: `M.SA.T.Y15-74.NL` might mean monthly, seasonally adjusted, both sexes, age 15–74, the Netherlands.

### Flags

Each value can carry a flag: `p` provisional, `e` estimated, `b` break in series, `c` confidential. A break means the method changed: values before and after are not fully comparable. Look at the flags before you draw a line through a series.

### Same word, different number: definitions

"Unemployment rate" from Eurostat, the OECD and the ILO for the same country and year can differ. They may use different age bands (15–74 or 15+), different adjustments, or different sources (a labour force survey against registered unemployment). That is not an error; it is a different **definition**. Quopt Studio keeps the definition with every source, and the assistant reports differences when you compare. Before comparing two series, compare what they measure.

### Why one shape helps

Every institute names its columns differently (`geo`, `REF_AREA`, `LOCATION`) and uses different country codes (two or three letters). This step translates them to one shape, so a join on `ref_area` and `year` works across institutes.

### Licences

Eurostat and the OECD publish under CC BY 4.0: free to use, also commercially, if you name the source. The source and licence are stored with the data in the model file.

## Worked example

Unemployment in the Netherlands in 2023 from three sources: the step reads each with its own *value* name (`u_eurostat`, `u_oecd`, `u_ilo`). A join on `ref_area` and `year` puts the three side by side; small differences come from the definitions (age band, seasonal adjustment), which the model lists.

## Large files

SDMX-CSV is a kind of CSV and is read in blocks, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Mixing monthly and yearly series: check `period`.
- Ignoring flags, especially breaks in series.
- Comparing series with different units (percent of labour force against thousands of persons).

## References

- SDMX 2.1 Technical Standards, sdmx.org; ISO 17369:2013.
- Eurostat, *SDMX REST API* documentation.
- ILO, *Unemployment rate*, ILOSTAT indicator description (definitions and age bands).
