<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Map by region

*Module `viz.map`. A choropleth map of the Netherlands by municipality, province or COROP area.*

## What this step does

It colours every region by the class its value falls in, on the CBS boundaries of the chosen *year*. Regions are found by code (GM0363, PV27, CR17), by number (363, 27) or by name (Utrecht). The classes are **quantiles**, **equal** intervals or **natural breaks**. Under the map: a legend with the number of regions per class, the regions of your data that are not on the map, and the credit for the boundaries. A text line describes the map for screen readers and for the assistant: the classes, the highest and lowest regions and what is missing.

## The theory

### Choropleth maps

A choropleth fills each area with a shade for its value. It shows regional patterns at a glance: a north–south gradient, a cluster around the cities. The eye reads area, so large thinly populated municipalities weigh heavily, even if few people live there.

### Map rates, not counts

Large municipalities have more of everything: inhabitants, crimes, cars. A map of counts mostly shows where many people live. Divide by the population (per 1,000 inhabitants) or show a share (%) to compare regions fairly.

### Classing methods

**Quantiles** put about the same number of regions in each class: every shade is used, but very different values can share a class. **Equal intervals** have classes of the same width: easy to read, but with skewed data most regions end up in one class. **Natural breaks** (Jenks) choose the bounds that make the classes as homogeneous as possible: the sum of squared deviations within the classes is smallest. The same data can look calm or alarming depending on the method; say which you used. Five classes is usual; the eye does not tell more than about seven shades apart.

### Changing municipal boundaries

Almost every year municipalities merge (herindeling). Data of 2023 does not fit the boundaries of 2025: merged municipalities are missing and their new code is unknown in the old data. Choose the boundary year of your data. The regions that do not match are listed under the map.

### The boundaries

The boundaries are the generalised CBS gebiedsindelingen, via PDOK, under CC BY 4.0, for 2024–2026. They are simplified for a small screen map, not for measuring areas.

### Size on the page

*chart size* sets how large the map is drawn in the notebook: **small** (side by side), **medium** (two on a row) or **full** (over the full width). The size changes only how the page draws the map, not the figures, so no new run is needed.

## Worked example

Twelve provinces with values from 49 to 72, plus one code that does not exist (PV99, value 1). With four natural-break classes the outlier 1 forms its own class, and the provinces split in 49–52, 56–63 and 65–72: Noord-Holland (72), Utrecht (70.4) and Zuid-Holland (66.3) are the highest. PV99 is named under the map as not on the 2025 map.

## How to read the output

The map with its legend. *map*: per region the code, value, class number and class label. *classes*: per class the lowest and highest value and the number of regions.

## Large files

This step expects a summary table and reads it whole. There is no fixed limit on the number of rows. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- An outlier or an unknown region with an extreme value takes a class of its own; remove it first or use quantiles.
- A municipality with no value is grey, not "low".

## References

- Slocum, T. A., McMaster, R. B., Kessler, F. C., & Howard, H. H. (2022). *Thematic Cartography and Geovisualization* (4th ed.). CRC Press.
- Jenks, G. F. (1967). The data model concept in statistical mapping. *International Yearbook of Cartography*, 7, 186–190.
- CBS. *CBS gebiedsindelingen*. https://www.cbs.nl/nl-nl/dossier/nederland-regionaal/geografische-data/cbs-gebiedsindelingen
