<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Export SD model

*Module `out.xmile`. Take a model from Quopt Studio to Stella or Vensim.*

## What this step does

It writes the three tables the System dynamics step runs (equations, constants and graphical functions) as one XMILE file, with start, stop and dt, which Stella, iThink, Vensim and other programs open. It is the reverse of Import SD model, and the page shows the file as a download button: it is made in your browser and sent nowhere. The assistant's tool export_xmile_model adds this step next to a System dynamics step, with its inputs and settings.

## The theory

### The XMILE standard

XMILE (OASIS 2015) is an open XML format for system dynamics models: stocks with their initial value, inflows and outflows; flows and auxiliaries with an equation; graphical functions as lists of points; and the simulation settings in sim_specs. Writing a model in the standard lets others check it, run it in their own program and build on it.

### How the tables become XMILE

- A stock becomes a stock element with its initial value, inflows and outflows; a flow a flow element; auxiliaries, delays and smooths an auxiliary.
- Constants become auxiliaries with a number, which Import SD model reads back as constants. The constants table wins over constant rows in the equations, so exporting a variant's constants writes that variant.
- A lookup variable becomes an auxiliary with its input as equation and its graphical function inside. An auxiliary LOOKUP(own name, x), as World3 writes them, is written the same way. A graphical function no variable holds becomes a graphical function of its own.
- Built-ins: SMOOTH is written as SMTH1, SMOOTH3 and DLINF3 (both third-order information delays) as SMTH3; DELAY1, DELAY3, LOOKUP, IF THEN ELSE, MIN, MAX, ABS, EXP, LN, SQRT, TIME and DT as they are.
- A minus before a power gets brackets: the step reads -z^2 as (-z)^2 and XMILE as -(z^2), so the file says (-z)^2 and gives the same outcomes elsewhere.
- The integration method is Euler, as the step runs it.

### What XMILE does not hold

- Groups (sectors) of variables, checkpoints and variants: export a variant by connecting its constants.
- The diagram: the file has no views, so Stella or Vensim places the variables itself.

The report lists what was renamed or left out.

## Worked example

World3 on the generic step (models/world3_sd.qs: 12 stocks, 20 flows, 121 auxiliaries, 130 constants and the graphical functions) is written as one file; Import SD model reads it back with nothing untranslated, and the System dynamics step then gives the same population, resources, industrial output, pollution and food to nine digits at every half year from 1900 to 2100 (tested). The bathtub and diffusion fixtures go round from XMILE to tables to XMILE and back with the same numbers.

## How to read the output

- **file**: the XMILE file, as a download button on the step and in the notebook: name, size and the number of variables.
- **report**: one row per renamed item or thing left out.

## Pitfalls

- Open the file in the other program and compare a few key series: programs differ in details, such as how they start a delay.
- A model with an algebraic loop does not run here, and will not run there either.
- Names are written as they are; programs show an underscore as a space.

## References

- OASIS (2015). *XML Interchange Language for System Dynamics (XMILE) Version 1.0*. OASIS Standard.
- Eberlein, R. L., & Chichakly, K. J. (2013). XMILE: A new standard for system dynamics. *System Dynamics Review*, 29(3), 188–195.
- Meadows, D. L., et al. (1974). *Dynamics of growth in a finite world*. Wright-Allen Press.
