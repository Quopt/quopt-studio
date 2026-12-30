<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Measure distance

*Module `geo.distance`. How far, which is nearest, and how many within reach.*

## What this step does

It measures distances between places. Three modes: **pairs** gives the distance between two points in the same row (home and work); **nearest** gives each point its nearest facility (school, station, GP, supermarket), with the facility's name and the distance; **within** counts the facilities within a radius. Points and facilities can be in WGS84 degrees or RD New metres.

## The theory

### Great-circle distance

The shortest way between two points on a sphere follows a great circle. The haversine formula computes it: a = sin²(Δφ/2) + cos φ₁ cos φ₂ sin²(Δλ/2), d = 2R·asin(√a), with R = 6,371.0088 km, the mean earth radius. The earth is slightly flattened, so the result differs from the exact ellipsoid distance by at most about 0.5 %.

### Projected versus geographic distance

On a map in RD New metres the straight-line distance is Pythagoras: √(Δx² + Δy²). RD New is made for the Netherlands, and its distances are within a fraction of a percent of the true ones there. For WGS84 points the step's straight method uses an equirectangular projection at the points' mean latitude, which is close over tens of kilometres but not across continents.

### Accessibility indicators

The distance to the nearest facility and the number of facilities within a radius are the usual accessibility indicators (CBS publishes them per neighbourhood as "nabijheid voorzieningen"). Straight-line distance underestimates travel distance: by road the factor is typically 1.2 to 1.4, more where rivers or railways must be crossed.

## Worked example

From the Dam in Amsterdam (52.3731 N, 4.8932 E) to the Dom in Utrecht (52.0907 N, 5.1214 E) the haversine distance is about 34.9 km, the same as the formula written out by hand; the straight method is within 0.2 % of it. Two homes and three shops in RD metres: the first home's nearest shop is 500 m away, the second home's 1 km; within 1.2 km the first home has one shop and the second two.

## How to read the output

- **data**: the rows with the new columns: distance_km (pairs), nearest and nearest_km (nearest), or within_R_km (within).
- **summary**: the mean and largest distance and the share of points with a facility within the radius.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. There is no limit on the number of rows, and the step never takes a sample by itself. The distances are written block by block, so every pair of two large tables is possible; the number of rows of the result is then the product of the two.

## Pitfalls

- Straight-line distance is not travel time; for decisions about access, check routes as well.
- Facilities just across the border are missing if your facility list stops at it: points near the edge look worse off than they are.
- Latitude and longitude are easily swapped: x is longitude, y is latitude.
- Many points times many facilities is slow: filter to a region first.

## References

- Sinnott, R. W. (1984). Virtues of the haversine. *Sky and Telescope*, 68(2), 159.
- CBS (2024). *Nabijheid voorzieningen; afstand locatie, wijk- en buurtcijfers*. StatLine.
- Moritz, H. (2000). Geodetic reference system 1980. *Journal of Geodesy*, 74(1), 128–133.
