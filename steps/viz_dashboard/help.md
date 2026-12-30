<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Make dashboard

*Module `viz.dashboard`. One page with the charts and tables that matter.*

## What this step does

It puts results of the pipeline on one page: charts from chart, map and distribution steps, and tables from any step, on a grid of one to three columns. A reader can filter the tables on columns you choose (region, year, group). The dashboard shows in the step pane after a run and can be downloaded as one HTML file that opens anywhere, without Quopt Studio.

## The theory

### Overview first

A good dashboard answers the main question at a glance and lets the reader go into detail (Shneiderman 1996: overview first, zoom and filter, then details on demand). Put the item that answers the main question first, at full width; details follow. Few (2006) adds: one screen, no decoration, every item earns its place. The step allows at most twelve items.

### Layout

The grid has 1, 2 or 3 columns. Items fill it left to right, top to bottom; an item with *width* 2 spans two columns and moves to the next row if it does not fit. On a narrow screen everything becomes one column. The *layout* output tells where each item lands.

### Filters

A filter column is a column that occurs in some of the tables shown. Choosing a value keeps only the matching rows in those tables; tables without the column say so, and charts always show all rows (they are drawn from their step's result). For a chart per value, filter in the pipeline with *Filter rows* or use a scenario.

## Worked example

Items: a key figures table (width 2), a line chart, a summary table and a map, on 2 columns, with filter *region*. The layout is: row 1 the key figures over both columns; row 2 the chart and the summary; row 3 the map. Choosing region = North keeps the North rows in the key figures and summary tables; the chart and map keep showing all regions and say so.

## How to read the output

- In the step pane: the dashboard itself, the filter lists, and a download button.
- **layout**: per item its step, output, caption, row, column and width.
- **filters**: the filter columns.
- The assistant reads the dashboard with *read_dashboard*, sets a filter with *set_dashboard_filter* and downloads it with *download_dashboard*.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- A dashboard shows the last run: run the pipeline again after changing data or parameters.
- Tables show at most 50 rows on the page; the download keeps 50 as well. Use the Excel export for whole tables.
- More items is not more insight: if the page needs scrolling, make a second dashboard or a report.
- Colour alone must not carry meaning; the charts come with a text line for screen readers.

## References

- Shneiderman, B. (1996). The eyes have it: A task by data type taxonomy for information visualizations. *Proceedings of the IEEE Symposium on Visual Languages*, 336–343.
- Few, S. (2006). *Information dashboard design: The effective visual communication of data*. O'Reilly.
- Tufte, E. R. (2001). *The visual display of quantitative information* (2nd ed.). Graphics Press.
