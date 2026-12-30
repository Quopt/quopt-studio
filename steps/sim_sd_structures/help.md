<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Add delay or standard structure

*Module `sim.sd_structures`. Tested building blocks for stock-and-flow models.*

## What this step does

It adds a standard structure to the equations table of a System dynamics model, written out as plain stocks and flows you can read and change: a material delay or an information delay of any order, a trend, an aging chain, goal seeking, or S-shaped growth. Put it between the equations table and the System dynamics step; chain several to add several.

## The theory

### Material and information delays

A **material delay** holds things in transit: orders being shipped, people in training. What goes in comes out later, and nothing is lost: it is a chain of stocks. An **information delay** is a perception that lags: what managers believe sales are, adjusting gradually towards the true value. Nothing is conserved; the perceived value moves towards the input (exponential smoothing).

### The order of a delay

A first-order delay reacts at once to a step in its input and then slowly fades in. A third-order delay waits, then reacts with an S-shaped curve; the higher the order, the closer to a fixed pipeline delay. Order 3 fits most real delays. Every structure here equals the built-in DELAY3, SMOOTH and SMOOTH3 functions when the order matches, which the tests check.

### Trend

TREND(x) = (x − average of x) / (average × T) is the growth rate people perceive from the recent past. For steady exponential growth it settles at the true growth rate.

### Aging chain, goal seeking, S-shaped growth

An **aging chain** is a series of cohorts (children, adults, elderly; new and experienced staff) that move on after their residence time. **Goal seeking** closes a gap between a state and its goal over an adjustment time: one balancing loop. **S-shaped growth** grows exponentially at first and levels off at a capacity (the logistic curve): a reinforcing loop that hands over to a balancing loop.

### Molecules

Reusing tested structures (*molecules*, Hines) prevents errors and makes models easier to read: everyone recognises a third-order delay.

## Worked example

Input *x* rises from 0 to 10 over the first 10 time units. A material delay of order 3 with delay time 6 passes it on later and smoother; its output equals DELAY3(x, 6) at every time step. An aging chain with entry 6 per year and 12 years in 4 cohorts holds 72 people in balance, 18 per cohort.

## How to read the output

*equations*: the full equations table with the new rows; connect it to System dynamics. *added*: only the new rows: their names, kinds and equations. The structure's output has the name you gave (or *input_delayed*, *input_perceived* and so on).

## Pitfalls

- The input must exist in the model; a delay time can be a number or the name of a constant.
- Names must be new: if the model already has the name, give the structure another one.
- A material delay starts in balance with its input; give *initial* to start it empty (0).

## References

- Sterman, J. D. (2000). *Business Dynamics*, ch. 11 Delays and ch. 16 Forecasts and fudge factors (TREND). McGraw-Hill.
- Hines, J. (1996). *Molecules of Structure: Building Blocks for System Dynamics Models*. LeapTec and Ventana Systems.
- Forrester, J. W. (1961). *Industrial Dynamics*. MIT Press.
