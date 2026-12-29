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
// Run with: node app/workspace/tests/map-places.test.mjs
import assert from "node:assert/strict";
import * as P from "../map-places.js";

// A vector tile with one layer of points: a small writer of protocol buffers.
const varint = (n) => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b += 128; o.push(b); } while (n); return o; };
const bytes = (f, b) => [...varint(f * 8 + 2), ...varint(b.length), ...b], text = (f, s) => bytes(f, [...new TextEncoder().encode(s)]), whole = (f, n) => [...varint(f * 8), ...varint(n)], zig = (n) => (n < 0 ? -n * 2 - 1 : n * 2);
function tile(name, points) {
  const keys = ["class", "subclass", "name", "rank"], values = [], feats = points.map(([x, y, props]) => {
    const tags = Object.entries(props).flatMap(([k, v]) => { values.push(v); return [keys.indexOf(k), values.length - 1]; });
    return bytes(2, [...bytes(2, tags.flatMap(varint)), ...whole(3, 1), ...bytes(4, [9, zig(x), zig(y)].flatMap(varint))]);
  });
  return new Uint8Array(bytes(3, [...whole(15, 2), ...text(1, name), ...feats.flat(), ...keys.flatMap((k) => text(3, k)), ...values.flatMap((v) => bytes(4, typeof v === "number" ? whole(5, v) : text(1, v))), ...whole(5, 4096)]));
}
const at = { x: 8388, y: 5406, z: 14 }, raw = tile("poi", [[2048, 2048, { class: "school", subclass: "school", name: "De Vlinder", rank: 300 }], [2050, 2049, { class: "school", subclass: "school", name: "De Vlinder" }], [100, 100, { class: "hospital", subclass: "hospital", name: "Zorg é" }], [5, 5, { class: "hospital", subclass: "nursing_home", name: "Huize" }], [900, 900, { class: "bar", subclass: "pub", name: "X" }], [-3, 9, { class: "school", subclass: "school", name: "next tile" }]]);
assert.deepEqual(P.pointsOf(raw)[0].props, { class: "school", subclass: "school", name: "De Vlinder", rank: 300 });
assert.deepEqual(P.pointsOf(raw, "water"), []);
const found = P.placesIn(raw, at, ["school", "hospital", "nursing_home"]);
assert.deepEqual(found.map((p) => [p.kind, p.name]), [["school", "De Vlinder"], ["school", "De Vlinder"], ["hospital", "Zorg é"], ["nursing_home", "Huize"]], "the subclass decides; a point of the next tile belongs there");
assert.equal(P.onlyOnce(found).length, 3);
assert.deepEqual(P.placesIn(raw, at, ["school"]).length, 2);
const p = found[0], back = P.tilesOf({ west: p.lon - 1e-4, east: p.lon + 1e-4, south: p.lat - 1e-4, north: p.lat + 1e-4 });
assert.deepEqual(back, [at], "a place lies in its own tile");
assert.ok(P.inArea(p, { west: p.lon - 1, east: p.lon + 1, south: p.lat - 1, north: p.lat + 1 }));
assert.equal(P.tileUrl("https://t.example.org/{z}/{x}/{y}.pbf", at), "https://t.example.org/14/8388/5406.pbf");
assert.throws(() => P.pointsOf(raw.slice(0, 50)));
assert.equal(new Set(Object.values(P.PLACE_KINDS).map((k) => k[1])).size, Object.keys(P.PLACE_KINDS).length, "every kind has its own letter");
console.log("places on the map: tiles, kinds and names ok");
