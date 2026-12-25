<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Import SD model

*Module `io.xmile_source`. Bring a Stella or Vensim model into Quopt Studio.*

## What this step does

It reads a system dynamics model saved in XMILE (Stella and iThink .stmx and .itmx files, Vensim's XMILE export, and others) and turns it into the three tables the System dynamics step runs: equations, constants and graphical functions. It also gives the simulation settings and a report of what was renamed, approximated or not translated. The assistant's tool import_xmile_model adds this step together with a System dynamics step that runs the model, with start, stop and dt from the file.

## The theory

### The XMILE standard

XMILE (OASIS 2015) is an open XML format for system dynamics models. A model is a list of variables: stocks with their initial value, inflows and outflows; flows and auxiliaries with an equation; graphical functions as lists of points. The simulation settings (start, stop, dt, integration method, time unit) are in sim_specs. The standard was written so that models move between programs.

### What translates

- Stocks, flows and auxiliaries, with their units and documentation.
- An auxiliary whose equation is a plain number becomes a constant, so it can be varied in scenarios, sensitivity and calibration.
- Graphical functions: an auxiliary with a gf becomes a lookup variable, and its points a table; points without x values are spread evenly over the x scale.
- Names with spaces or other characters become names with underscores ("tap flow" becomes tap_flow); names are matched without case, as XMILE does.
- The built-ins IF THEN ELSE, MIN, MAX, ABS, EXP, LN, SQRT, TIME, DT, SMTH1, SMTH3, DELAY1, DELAY3, STEP and RAMP, and PULSE for a single pulse. A non-negative flow becomes MAX(0, …).
- A minus before a power gets brackets: XMILE reads -z^2 as -(z^2) and the System dynamics step as (-z)^2, so the step writes -(z^2) and the report says so.

### What does not

- Arrays (dimensions), modules (sub-models), conveyors and queues.
- Other built-ins, such as DELAYN, the MOD operator, or random functions.
- Integration methods other than Euler: the step runs Euler, so an RK4 model gives slightly different numbers; a smaller dt brings them closer.
- A non-negative stock may go below zero.

Everything that does not translate is listed in the report, so you can fix those variables by hand in the equations table.

## Worked example

A bathtub model saved as .stmx, with a stock Water, flows Tap and Drain, and auxiliaries "tap flow" = 12, "drain rate" = 0.05, capacity and "room left", and dt given as 16 steps per minute. The step reads dt = 0.0625, makes tap_flow, drain_rate and capacity constants and writes Drain as MAX(0, drain_rate * Water). Run with the System dynamics step, the water equals the hand-built bathtub model at every minute (tested). A diffusion model with a graphical function, STEP, SMTH1, RK4 integration and a DELAYN variable translates with the last two in the report.

## How to read the output

- **equations**, **constants**, **tables**: connect them to the System dynamics step's inputs of the same names.
- **settings**: start, stop and dt (set them on the System dynamics step; the import tool does this), the time unit, the title and the program that made the file.
- **report**: one row per renamed, approximated or untranslated item.

## Pitfalls

- Read the report before you trust the results: one untranslated built-in changes the model.
- Compare a few key series with the original program's run.
- Vensim's own .mdl format is not XMILE: export to XMILE from Vensim first.
- Keep the original file: the tables are a translation, not the source.

## References

- OASIS (2015). *XML Interchange Language for System Dynamics (XMILE) Version 1.0*. OASIS Standard.
- Eberlein, R. L., & Chichakly, K. J. (2013). XMILE: A new standard for system dynamics. *System Dynamics Review*, 29(3), 188–195.
- Sterman, J. D. (2000). *Business dynamics*. McGraw-Hill.
