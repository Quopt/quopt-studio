<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Read data from the model file

*Module `io.embedded_source`. Reads a small table that is stored inside the model file itself, such as constants, lookup tables or a table you typed.*

## What this step does

The model file (`.qs`) can hold small tables next to the pipeline. This step reads one of them, chosen by its name in the model, and passes it on like any other table.

## The theory

### Data inside or outside the model

Large data stay outside the model file: a reference to a file or web address, read when needed. Small data that *belong to the model* are better inside it: the 30 constants of a simulation, the points of a lookup table, a survey of one class. Then the model file is complete on its own: send it to someone and it runs, with exactly the same numbers.

### The model is data

In Quopt Studio a simulation model is not code but tables: equations, constants, lookup tables. That makes every assumption visible and editable on the Data page, and a scenario is nothing more than a changed copy of a table (a *variant*). This step is how those tables enter the pipeline.

### When not to embed

Embed only what is small (up to a few thousand rows) and what you are allowed to share: everything in the model file travels with it. Data with restrictions stay outside.

## Worked example

The epidemic model stores its constants as a table: contacts per day 6, infectivity 0.05, illness duration 7 days. The scenario *no behaviour change* changes four points of the lookup table. This step reads the table as the scenario sees it, so the simulation runs with the changed values.

## Pitfalls

- A table that grows large makes the model file slow to open; move it to a file and refer to it.

## References

- Quopt Studio SPEC-004 (model file) and ADR-0023 (scenarios as data variants).
