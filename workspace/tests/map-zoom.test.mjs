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
// Zooming in on the picture of a map (map-zoom.js; owner, 2027-01-01): the arithmetic and the places.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { within, zoomAt, boxOf, viewOf, regionBox, findPlace, labelsHTML, MOST } from "../map-zoom.js";
import { pointOf, degreesOf } from "../moving.js";

const near = (a, b, m) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${m}: ${a} and ${b}`));
const base = [0, -20, 1000, 420], whole = within({ k: 1 }, base);
near(boxOf(whole, base), base, "whole");
// the point under the pointer keeps its place on the screen
const share = (v, px, py) => { const [l, t, w, h] = boxOf(v, base); return [(px - l) / w, (py - t) / h]; };
const a = zoomAt(whole, base, 2, 300, 100), b = zoomAt(a, base, 3, 320, 90);
near(share(a, 300, 100), share(whole, 300, 100), "pointer"); near(share(b, 320, 90), share(a, 320, 90), "pointer twice");
// out again ends at the whole map; never beyond the edges or the most
assert.deepEqual(zoomAt(b, base, 0.01), whole);
const corner = within({ k: 4, x: -500, y: 9999 }, base); near(boxOf(corner, base), [0, 295, 250, 105], "corner");
assert.equal(zoomAt(whole, base, 1e9).k, MOST);
// a map that became lower after a refresh: the view stays inside it
near(boxOf(within(corner, [0, 0, 1000, 300]), [0, 0, 1000, 300]), [0, 225, 250, 75], "lower");
// degrees there and back
const geo = (f) => JSON.parse(readFileSync(new URL(`../../geo/${f}.json`, import.meta.url), "utf8")), world = geo("country_world");
near(degreesOf(world, ...pointOf(world, 52.1, 5.1)), [5.1, 52.1], "degrees");
// places: France is its mainland; a code; the words in a hint; part of a name; nothing
const fra = degreesOf(world, ...regionBox(world.regions.find((r) => r.code === "FRA")).slice(0, 2)), dots = [{ x: 10, y: 20, value: 1, region: { name: "5 km S of Sand Point, Alaska" } }, { x: 30, y: 60, value: 2, region: { name: "x" }, hint: "Alaska" }];
assert.ok(fra[0] > -6 && fra[0] < -3 && fra[1] > 50 && fra[1] < 52, `France starts at ${fra}`);
const nz = regionBox(world.regions.find((r) => r.code === "NZL")), north = degreesOf(world, nz[0], nz[1])[1]; assert.ok(north > -36 && north < -33, `New Zealand starts at ${north}`);
assert.equal(findPlace("nl", { geo: world, dots }).name, "Netherlands");
assert.deepEqual(findPlace("alaska", { geo: world, dots }), { name: "alaska", circles: 2, box: [10, 20, 30, 60] });
assert.equal(findPlace("zeala", { geo: world, dots }).name, "New Zealand");
assert.equal(findPlace("Atlantis", { geo: world, dots }), null); assert.equal(findPlace(" ", { geo: world, dots }), null);
const nl = viewOf(findPlace("NL", { geo: world, dots }).box, [0, 0, world.width, world.height]); assert.ok(nl.k > 20 && nl.k <= MOST, `${nl.k}`);
// more texts fit when there is more room
const texts = Array.from({ length: 12 }, (_, i) => ({ x: 500 + i * 6, y: 200, r: 4, label: `case number ${i}` })), count = (k) => labelsHTML(texts, { width: 1000, height: 400, size: 15.5 }, k, String).split("<text").length - 1;
assert.ok(count(16) === 12 && count(1) < 12, `${count(1)} and ${count(16)}`);
console.log("map-zoom: arithmetic, places and texts ok");
