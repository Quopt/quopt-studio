<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Draw charts

*Module `viz.chart`. Draws one small line chart per column against an x column (time by default). The columns you mark as primary are shown at once; every other numeric column can be shown on demand.*

## What this step does

It takes a table, thins it to at most *max points* rows (evenly, keeping the first and last), and draws a line per numeric column. With a *labels* input, charts get readable titles and units.

## The theory

### Why a chart

A table of 400 years of population tells you nothing at a glance; a line does. Charts show **shape**: growth, a peak, a turn, a cycle, a jump. The human eye is very good at seeing shape and bad at reading many numbers. Always look at the chart before you read the numbers, and read the numbers before you believe the chart.

### One chart per variable (small multiples)

Putting variables with different units on one chart (people and tons of pollution) forces either two y axes, which invites false conclusions about when lines cross, or a scale on which one line is flat. Small separate charts on the same x axis (Tufte's *small multiples*) avoid both: compare the timing of peaks by looking down the column of charts.

### Reading a line over time

- **Level**: how high is it?
- **Direction and speed**: rising or falling, and is the slope getting steeper (acceleration) or flatter?
- **Turning points**: a peak or a trough. The step *Explain why a variable turns* asks *why* the line turns there.
- **Oscillation**: a regular up and down, as in rabbits and foxes, is the signature of a feedback loop with a delay.

### Line, bar or dots

Pick the chart by the question, not by taste.

- A **line** shows change over an ordered x, usually time: the eye follows the slope from point to point. Use it only when the points in between make sense (the years between 2010 and 2020 exist).
- A **bar** compares separate things: cities, countries, groups. Their order means nothing, so a line between them would suggest a trend that is not there. Bars start at zero, because the eye reads the length of a bar. Here the bars lie horizontally, so long names stay readable; sort the table first (step *Sort rows*) to put the largest on top.
- **Dots** (a scatter chart) show how two numbers go together: every row is one dot, x is one variable and y the other. A cloud that rises to the right means the two move together (positive correlation), a round cloud means no relation. A relation in the dots is not a cause: both may follow a third variable.

### Thinning

A screen is about a thousand pixels wide, so a line with a million points draws mostly on top of itself. Thinning evenly to 500 points keeps the shape and makes the chart fast. Sharp spikes narrower than the spacing can disappear; the full data are still in the table.

### Size on the page

*chart size* sets how large the charts are drawn: **small** (side by side), **medium** (two on a row) or **full** (one per row, over the full width). Left on *automatic*, the chart type decides: types with one chart per column (line, step, area, bar, scatter) are small, types with all columns in one chart use the full width. The size changes only how the page draws the charts, not the figures, so no new run is needed. In the command bar, "make it bigger" and "make the charts full width" set it too; ⤢ on a chart shows it large once.

### Dates along the bottom

A column with dates (2025-01-31, or 20250131) can go straight on the x axis: the rows are put in time order and the axis shows months or years. *One point per* gives one point per day, week, month, quarter or year, and *calculate* says how the values in it become one: the mean, the sum, the lowest, the highest, the middle one or how many there are. The mean suits a temperature, the sum suits rain or sales.

A table of a statistics office often has the year and the quarters as rows beside the months. A chart shows one kind of period, because the longer ones are totals of the same figures: the kind you choose at *One point per*, else the shortest.

### Your own names, colours and axis

*Own names* gives a column a readable title. *Own colours* gives a series or a category a colour from a fixed set that is readable in light and dark. The *legend* can be hidden, and the y axis can start at zero or at the data. All of these change only how the chart looks, so no new run is needed.

### Honest charts

Start the y axis at zero when the size of a value matters (bars, totals); a line chart may zoom in when the change matters, but say so. Label axes with units. Do not smooth away what does not fit.

## Worked example

The epidemic run gives a table with time and susceptible, infected and recovered. Three small charts show: susceptible falling in an S-shape, infected rising to a peak and falling again, recovered rising to a plateau. Looking down the charts you see that infected peaks exactly when susceptible has fallen to the point where each ill person infects fewer than one other.

## Large files

The step reads its table whole and draws at most *max points* of it, because a screen cannot show more; the numbers in the table do not change. With *moment* every row counts and is kept. For millions of rows, first use *Group and aggregate* or *Show distribution*, which read in blocks.

## Pitfalls

- Two different y scales side by side look alike; read the axis labels.
- A thinned chart can miss a one-step spike.

## References

- Tufte, E. R. (2001). *The Visual Display of Quantitative Information*, 2nd ed. Graphics Press.
- Cleveland, W. S. (1994). *The Elements of Graphing Data*. Hobart Press.
