// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// This file is part of Quopt Studio. It is dual licensed. You may use it
// under the terms of:
//   - the GNU Affero General Public License, version 3, as published by the
//     Free Software Foundation (see the LICENSE file), or
//   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
//
// This program is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
// FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
//
// Circles at their latitude and longitude on a map by region (viz.map; owner, 2027-01-01).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { centreOf, mapAt, mapPlaces, placed, radiusOf } from "../moving.js";

const geo = (f) => JSON.parse(readFileSync(new URL(`../../geo/${f}.json`, import.meta.url), "utf8"));
const P = { latitude: "lat", longitude: "lon", sizes: "even" }, one = () => 5;
const at = (g, latitude, longitude) => placed([{ region: "x", value: 1, places: 1, latitude, longitude }], g, one);
// a place lies where its country is drawn
for (const [file, code, lat, lon, off] of [["country_world", "ISL", 64.9, -18.6, 8], ["country_world", "NZL", -43.5, 171, 14], ["country_europe", "CZE", 49.8, 15.3, 12], ["province_2025", "PV26", 52.1, 5.2, 40]]) {
  const g = geo(file), [x, y] = centreOf(g.regions.find((r) => r.code === code)), d = at(g, lat, lon).dots[0];
  assert.ok(Math.hypot(d.x - x, d.y - y) < off, `${file} ${code}: ${d.x},${d.y} and ${x},${y}`);
}
// the world map grows for a place near Antarctica, another map counts it as outside
const world = geo("country_world"), south = at(world, -75, 0);
assert.ok(south.dots.length === 1 && south.height > world.height && south.outside === 0 && at(world, 10, 10).height === world.height);
assert.deepEqual([at(geo("country_europe"), -75, 0).dots.length, at(geo("country_europe"), -75, 0).outside], [0, 1]);
// sizes: even steps give even widths; area makes four times the value twice as wide
const even = radiusOf(P, 2, 6, 1000).radius, area = radiusOf({ ...P, sizes: "area" }, 2, 100, 1000).radius;
assert.ok(Math.abs(even(4) - (even(2) + even(6)) / 2) < 1e-9 && even(2) > 0 && Math.abs(area(100) / area(25) - 2) < 1e-9 && area(0) === 0 && radiusOf(P, 3, 3, 1000).radius(3) > 0);
// the columns, and two places with the same name stay two
assert.equal(mapPlaces({ ...P, moment: "d", label: "t" }).place, 6);
assert.equal(mapAt([["x", 1, 1, "", 1, 10, 20, 1], ["x", 2, 1, "", 1, 11, 21, 1], ["x", 3, 1, "", 2, 12, 22, 1]], { ...P, moment: "d" }, 1).length, 2);
console.log("moving-places: circles at their latitude and longitude ok");
// The text of the hint: after the label, before the place.
assert.deepEqual([mapPlaces({ ...P, hint: "h" }).hint, mapPlaces({ ...P, hint: "h" }).place, mapPlaces({ ...P, label: "t", hint: "h" }).place, mapPlaces({ hint: "h" }).place], [4, 5, 6, -1]);
console.log("moving-places: the hint has its own column ok");
