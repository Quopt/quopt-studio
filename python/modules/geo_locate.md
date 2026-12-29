<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Find region for location

*Module `geo.locate`. From coordinates or postcodes to municipality, province or COROP region.*

## What this step does

It adds the region to every row: the municipality, province or COROP region in which a point lies. Points can be in WGS84 (latitude and longitude, as from a phone or a web map) or in RD New (x and y in metres, as in Dutch registers). Instead of coordinates you can give a postcode column and a postcode table (postcode, region code), such as CBS's table of postcodes per municipality. The region codes then link to CBS figures and to the map step.

## The theory

### Coordinates and projections

WGS84 gives a position on the earth as latitude and longitude in degrees. RD New (Rijksdriehoeksstelsel, EPSG:28992) is the Dutch national grid: x and y in metres from a point south-west of the country, with Amersfoort at (155,000, 463,000). The step converts RD to WGS84 with the polynomial approximation of Schreutelkamp & Strang van Hees (2001), accurate to about a metre within the Netherlands.

### Point in polygon (ray casting)

To test whether a point lies inside a region, draw a ray from the point in one direction and count how often it crosses the region's border. An odd number means inside, an even number outside. Holes (a municipality inside another) are handled by counting all rings together. The step first checks the region's bounding box, so most regions are skipped at once.

### The boundaries

The step uses the CBS boundaries of the map step (CBS Gebiedsindelingen via PDOK, CC BY 4.0), generalised so the browser can draw them quickly. Points within about 300 metres of a border can therefore land in the neighbouring region; along the coast a point just outside the generalised line gets no region. Municipalities merge every year: choose the year that matches your other data.

### Postcode tables

A postcode is not a region: a four-digit postcode area can straddle a municipal border. Postcode tables assign each postcode to the region where most of its addresses lie. The step looks up the full postcode first and then its four digits.

## Worked example

The Dom tower in Utrecht (52.0907 N, 5.1214 E) lies in Utrecht, GM0344; the Dam in Amsterdam in GM0363; the Martinitoren in Groningen; a point in the North Sea (53.0 N, 3.5 E) gets no region. With RD coordinates (121687, 487484) and level province the step finds Noord-Holland. With a postcode table, "3511 AB" finds GM0344 through its four digits.

## How to read the output

- **data**: the rows with two new columns, the region code (GM…, PV…, CR…) and name. Rows without a region have both empty.
- **summary**: rows, located, not located, and the boundaries used (with their licence: name CBS when you publish).

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. Every row needs only itself, so the time grows in step with the number of rows.

## Pitfalls

- Latitude and longitude are easily swapped: x is longitude, y is latitude.
- RD coordinates in kilometres instead of metres are refused; multiply by 1,000.
- Points near borders may be off because of the generalised boundaries; for exact work use the full boundaries in a GIS.
- Region codes change when municipalities merge: use the same year everywhere.

## References

- CBS (2025). *Wijk- en buurtkaart / Gebiedsindelingen*. Via PDOK, CC BY 4.0.
- Schreutelkamp, F. H., & Strang van Hees, G. L. (2001). Benaderingsformules voor de transformatie tussen RD- en WGS84-kaartcoördinaten. *Geodesia*, 43(2), 64–69.
- Haines, E. (1994). Point in polygon strategies. In P. Heckbert (Ed.), *Graphics Gems IV* (pp. 24–46). Academic Press.
