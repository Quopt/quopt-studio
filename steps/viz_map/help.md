<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Map by region

*Module `viz.map`. A map by country, by state or province of any country, or by municipality, province or COROP area of the Netherlands: in colours or with circles, or with circles at a latitude and longitude.*

## What this step does

It colours every region by the class its value falls in, or draws a circle in it. *level* chooses the kind of region: countries (Europe or the world), the states or provinces of one *country*, or areas of the Netherlands on the CBS boundaries of the chosen *year*. Regions are found by code (NL, US-TX, TX, GM0363, PV27, CR17), by number (363, 27) or by name (Texas, Utrecht). The classes are **quantiles**, **equal** intervals or **natural breaks**. Under the map: a legend with the number of regions per class, the regions of your data that are not on the map, and the credit for the boundaries. A text line describes the map for screen readers and for the assistant: the classes, the highest and lowest regions and what is missing.

## The theory

### Choropleth maps

A choropleth fills each area with a shade for its value. It shows regional patterns at a glance: a north–south gradient, a cluster around the cities. The eye reads area, so large thinly populated municipalities weigh heavily, even if few people live there.

### Map rates, not counts

Large municipalities have more of everything: inhabitants, crimes, cars. A map of counts mostly shows where many people live. Divide by the population (per 1,000 inhabitants) or show a share (%) to compare regions fairly.

### Circles for counts

With *show* = circles every region gets a circle whose area follows its value, so a value four times as large has a circle twice as wide. A circle does not depend on the size of the region, so counts and amounts are fine here. A *group* column puts circles of several kinds side by side in a region, each in its own colour; *group order* sets which kind gets which colour.

### Circles at their own place

With a *latitude* and a *longitude* column every row is a place of its own: an earthquake, a measuring station, a shop. It becomes a circle there, and the *region* column is only its name, shown in the hint. Choose *level* = country with *area* = world or europe, or an area of the Netherlands. The world map grows when a place lies further south or north than the land it draws. On the other maps the text under the map says how many places lie outside it.

*Size of the circles* says how the size follows the value:

- **area**: the area of the circle follows the value. Use it for counts and amounts.
- **even**: from the lowest to the highest value every step makes the circle the same amount wider. Use it for a scale on which a step has a meaning of its own, such as the magnitude of earthquakes (the scale of Richter and the scales that came after it). One step higher there means ten times as much movement of the ground. The circles do not show that factor of ten; they show the number on the scale.

Places that fall on the same spot of the drawing share one circle. It has the highest value, and the hint says how many more there are. A spot is 0.36 degrees on the world map, which is less than two pixels.

### Text on the map

A *label* column writes a short text at each circle, or in each region of a map in colours, such as the number and kind of a case. A new line in the text starts a new line on the map. The page looks for a place beside, above or below the circle where the text covers no other circle or text. Without room only the first word of each line is left, so put the most useful word first. When that does not fit either, the map leaves the text out. The whole text is always in the hint: hold the pointer on a circle or tap it. On a narrow screen the map shows no texts, only hints.

### More in the hint

Point at a circle or a region, or tap it, and a hint shows its name and value. A *hint* column adds a text of your own to it, such as the date, the source or the coordinates. A new line in the text starts a new line in the hint. Make the text with a step before the map, such as *SQL query*. Where several places share a circle, the hint is about the one with the highest value.

### Zoom in

Press **+** on the map to zoom in, **−** to zoom out and **⟲** to see the whole map again. You can also:

- click the map and turn the mouse wheel, or hold Ctrl and turn it;
- drag a map that is zoomed in to move it;
- use two fingers on a phone or tablet;
- use the keys +, −, 0 and the arrows, when a button of the map has the focus.

Circles, lines and texts keep their size on the screen. Circles that lie over each other come apart, and more texts fit. The map goes up to 64 times larger, but its boundaries do not get more detail: they are drawn for the whole map. Zooming changes only the picture, not the figures or the model. A refresh or a new run keeps the part you are looking at. A downloaded notebook or dashboard always has the whole map. You can also ask the assistant to zoom to a country, a region or a word in the hint.

### A map over time

With a *moment* column the data has a row per region and moment, and the map follows the time bar of the story. The classes, or the size of the circles, are computed over all moments together, so a colour or size means the same on every day. With *hold* a region keeps its value until its next row: the data then only needs the changes, and an empty value clears the region. Without a time bar the map shows the last moment.

### Classing methods

**Quantiles** put about the same number of regions in each class: every shade is used, but very different values can share a class. **Equal intervals** have classes of the same width: easy to read, but with skewed data most regions end up in one class. **Natural breaks** (Jenks) choose the bounds that make the classes as homogeneous as possible: the sum of squared deviations within the classes is smallest. The same data can look calm or alarming depending on the method; say which you used. Five classes is usual; the eye does not tell more than about seven shades apart.

### Changing municipal boundaries

Almost every year municipalities merge (herindeling). Data of 2023 does not fit the boundaries of 2025: merged municipalities are missing and their new code is unknown in the old data. Choose the boundary year of your data. The regions that do not match are listed under the map.

### The boundaries

The boundaries are the generalised CBS gebiedsindelingen, via PDOK, under CC BY 4.0, for 2024–2026. The boundaries of countries, states and provinces are those of Natural Earth (public domain). All are simplified for a small screen map, not for measuring areas. A map of states has an equal-area projection of its own. Parts that lie far away, such as Alaska and Hawaii, stand in a frame at their own scale. What Natural Earth takes as states or provinces differs per country: departments in France, counties and districts in the United Kingdom.

### Size on the page

*chart size* sets how large the map is drawn in the notebook: **small** (side by side), **medium** (two on a row) or **full** (over the full width). The size changes only how the page draws the map, not the figures, so no new run is needed.

## Worked example

Twelve provinces with values from 49 to 72, plus one code that does not exist (PV99, value 1). With four natural-break classes the outlier 1 forms its own class, and the provinces split in 49–52, 56–63 and 65–72: Noord-Holland (72), Utrecht (70.4) and Zuid-Holland (66.3) are the highest. PV99 is named under the map as not on the 2025 map.

## How to read the output

The map with its legend. *map*: per region the code, value, class number and class label, with the moment, the group, the label and the hint when you use them, and for places also the latitude, the longitude and the number of places on that spot. *classes*: per class the lowest and highest value and the number of regions.

## Large files

With a latitude and a longitude the rows are read in blocks. The step keeps one place per spot of the map, so the memory depends on the size of the map and not on the number of rows. Nothing is left out without saying so: the count of places stays in the table and in the text. With a *moment* or *group* column it keeps one per spot, moment and group.

Without them the step expects a summary table and reads it whole. There is no fixed limit on the number of rows. The table is the picture itself: a row per region, times the kinds and the moments, and all of it goes to the page. Natural breaks take long with many moments; quantiles do not. When a table comes from a large file, use *Group and aggregate* first: that step reads in blocks.

## Pitfalls

- An outlier or an unknown region with an extreme value takes a class of its own; remove it first or use quantiles.
- Colours suit rates and shares, circles suit counts and amounts.
- A municipality with no value is grey, not "low".

## References

- Slocum, T. A., McMaster, R. B., Kessler, F. C., & Howard, H. H. (2022). *Thematic Cartography and Geovisualization* (4th ed.). CRC Press.
- Jenks, G. F. (1967). The data model concept in statistical mapping. *International Yearbook of Cartography*, 7, 186–190.
- Natural Earth. *Admin 1 – States, Provinces*. https://www.naturalearthdata.com
- CBS. *CBS gebiedsindelingen*. https://www.cbs.nl/nl-nl/dossier/nederland-regionaal/geografische-data/cbs-gebiedsindelingen
