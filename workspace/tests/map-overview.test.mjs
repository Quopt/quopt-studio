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
// Run with: node app/workspace/tests/map-overview.test.mjs
import assert from "node:assert/strict";
import * as M from "../map-service.js";
import * as O from "../map-overview.js";
import { checkModel } from "../model-file.js";
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

// ---- tiles of about 1 km that fit in a block
for (const [cell, d] of [[10, 0.01], [25, 0.01], [100, 0.05], [1000, 0.5]]) assert.equal(O.tileDeg(cell), d, `${cell} m`);
assert.deepEqual([10, 25, 100, 250, 1000].map(O.tileKm), [1, 1, 6, 11, 56]);
for (const cell of [1, 5, 10, 25, 30, 50, 100, 250, 500, 1000, 5000, 25000]) { const n = M.blockDeg(cell) / O.tileDeg(cell); near(n, Math.round(n), 1e-9); }

// ---- a layer: 40 dB in the west, 60 in the east, nothing south of 52.0
const ref = { kind: "wcs", address: "https://maps.example.org/wcs", layer: "ws__noise", cell_m: 10, classes: [{ to: 50, label: "low" }, { to: 70, label: "middle" }, { label: "high" }] };
const D = 0.001, val = (lon, lat) => (lat < 52 ? -999 : lon < 4.5 ? 40 : 60);
function tiff(w, s, e, n) { // float64 squares of 0.001 degree in one strip
  const W = Math.round((e - w) / D), H = Math.round((n - s) / D), tags = [[256, 4, [W]], [257, 4, [H]], [258, 4, [64]], [259, 4, [1]], [273, 4, [0]], [277, 4, [1]], [278, 4, [H]], [339, 4, [3]], [33550, 12, [D, D, 0]], [33922, 12, [0, 0, 0, w, n, 0]], [42113, 2, [..."-999\0"].map((c) => c.charCodeAt(0))]];
  const head = 10 + tags.length * 12 + 4, v = new DataView(new ArrayBuffer(head + 100 + W * H * 8));
  v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, 8, true); v.setUint16(8, tags.length, true);
  let at = head;
  tags[4][2] = [head + 100];
  tags.forEach(([t, type, x], i) => { const p = 10 + i * 12; v.setUint16(p, t, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, x.length, true); if (type === 4) v.setUint32(p + 8, x[0], true); else { v.setUint32(p + 8, at, true); for (const y of x) { if (type === 12) { v.setFloat64(at, y, true); at += 8; } else v.setUint8(at++, y); } } });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) v.setFloat64(head + 100 + (y * W + x) * 8, val(w + (x + 0.5) * D, n - (y + 0.5) * D), true);
  return v.buffer;
}
let asked = 0;
const io = { bytes: async (u) => { asked++; const [, w, e, s, n] = /Long\(([\d.]+),([\d.]+)\)&subset=Lat\(([\d.]+),([\d.]+)\)/.exec(u).map(Number); return tiff(w, s, e, n); } };
const rowsOf = async (x) => (typeof x.csv === "string" ? x.csv : await x.csv.text()).trim().split("\n").slice(1).map((l) => l.split(","));
const land = { west: 4.2, south: 51.9, east: 4.8, north: 52.2 };
const o = await M.makeOverview(ref, land, io, { extent: land, today: "2026-12-29" });
assert.deepEqual([o.made, o.whole, asked], ["2026-12-29", true, 72]);
assert.equal(M.overviewProblem(o), "");

// ---- a large view: from the counts, without a question, and the same as counting every square
asked = 0;
const view = { west: 4.3, south: 51.95, east: 4.7, north: 52.15 }, url = M.sourceFor(ref, view), ready = await M.openOverview(ref, o);
const quick = await M.fetchCsv(url, io, { ready });
assert.equal(asked, 0); assert.equal(quick.counted, true);
const sum = M.newSum(ref);
for (const b of M.blocksOf(ref, view)) M.addBlock(sum, ref, M.readTiff(tiff(b.west, b.south, b.east, b.north)), view);
const all = M.sumRows(ref, sum), got = await rowsOf(quick);
for (const i of [0, 1]) { assert.equal(Number(got[i][4]), all[i][4], "squares"); near(Number(got[i][6]), all[i][6], 1e-4); near(Number(got[i][7]), all[i][7], 0.05); }
assert.deepEqual([got[2][4], got[0][8]], ["0", ""], "the lowest value is not known from counts");
// A view that ends between tiles counts whole tiles: a tile when its middle is in view.
const odd = await rowsOf(await M.fetchCsv(M.sourceFor(ref, { west: 4.303, south: 52.001, east: 4.697, north: 52.198 }), io, { ready }));
assert.equal(Number(odd[0][4]) + Number(odd[1][4]), 40 * 20 * 100);
// Values below missing_below are left out of the counts too.
{
  const loud = { ...ref, missing_below: 45 }, x = await M.makeOverview(loud, land, io, { extent: land }), r = await rowsOf(await M.fetchCsv(M.sourceFor(loud, view), io, { ready: await M.openOverview(loud, x) }));
  assert.deepEqual([r[0][4], r[1][6]], ["0", "1"]); assert.equal(Number(r[1][4]), all[1][4]); assert.equal(M.fits(loud, o), false, "counts made without it are not used");
  asked = 0;
}
// Beyond what the layer covers nothing is asked either; without `whole` the blocks outside are.
await M.fetchCsv(M.sourceFor(ref, { west: 3, south: 51.9, east: 5, north: 52.2 }), io, { ready }); assert.equal(asked, 0);
await M.fetchCsv(M.sourceFor(ref, { west: 4.1, south: 51.9, east: 4.8, north: 52.2 }), io, { ready: await M.openOverview(ref, { ...o, whole: undefined }) }); assert.equal(asked, 12);
assert.equal(M.blocksToRead(ref, view, M.coverOf(o)), 0);
// A small view reads the service itself.
asked = 0; await M.fetchCsv(M.sourceFor(ref, { west: 4.3, south: 52.05, east: 4.4, north: 52.1 }), io, { ready }); assert.equal(asked, 2);
// Counts of other classes are not used.
assert.equal(await M.openOverview({ ...ref, classes: [{ to: 55, label: "low" }, { label: "high" }] }, o), null);

// ---- what the browser remembers: the second time nothing is asked, also after a new start; after 30 days again
const files = new Map(), store = { get: async (k) => files.get(k) ?? null, set: async (k, v) => { files.set(k, v); }, del: async (k) => { files.delete(k); }, keys: async () => [...files.keys()] };
let clock = 1e12;
const start = () => O.createCounts(() => store, { now: () => clock }), key = M.overviewKey(ref);
let kept = start().of(key);
asked = 0; const first = await M.fetchCsv(url, io, { kept }); assert.equal(asked, 32);
const again = await M.fetchCsv(url, io, { kept }); assert.equal(asked, 32); assert.equal(again.csv, first.csv);
await kept.save();
kept = start().of(key); const later = await M.fetchCsv(url, io, { kept }); assert.equal(asked, 32); assert.equal(later.csv, first.csv);
assert.equal(M.blocksToRead(ref, view, null, kept.has), 0);
clock += 31 * 86400000; kept = start().of(key); await kept.ready; assert.equal(M.blocksToRead(ref, view, null, kept.has), 32); assert.equal(files.size, 0);

// ---- areas: 600 squares with figures, some empty, a hole and names with commas
const areas = { kind: "features", address: "https://maps.example.org/ogc", layer: "zones", columns: ["code", "name", "people"], missing_below: -90000 };
const box = (w, s, d) => [[w, s], [w + d / 2, s + 0.00001], [w + d, s], [w + d, s + d], [w, s + d], [w, s]];
const list = Array.from({ length: 600 }, (_, i) => ({ id: i, properties: { code: `Z${i}`, name: i === 7 ? 'a "b", c\nd' : `n${i}`, people: i === 3 ? -99997 : i }, geometry: { type: "Polygon", coordinates: [box(4 + (i % 30) * 0.02, 52 + Math.floor(i / 30) * 0.02, 0.02), ...(i === 5 ? [box(4.105, 52.005, 0.01)] : [])] } }));
const jio = { json: async (u) => { asked++; const n = Number(new URL(u).searchParams.get("at") ?? 0); return { features: list.slice(n, n + 200), links: n + 200 < 600 ? [{ rel: "next", href: `${areas.address}/collections/zones/items?at=${n + 200}` }] : [] }; } };
const oa = await M.makeOverview(areas, { west: 4, south: 52, east: 4.6, north: 52.4 }, jio, { extent: { west: 4, south: 52, east: 4.6, north: 52.4 } });
const ra = await M.openOverview(areas, oa), va = M.sourceFor(areas, { west: 4.05, south: 52, east: 4.61, north: 52.4 });
asked = 0; const fast = await M.fetchCsv(va, jio, { ready: ra }); assert.equal(asked, 0);
const slow = await M.fetchCsv(va, jio), fa = (await fast.csv.text()).split("\n"), sa = (await slow.csv.text()).split("\n");
assert.equal(fast.rows, slow.rows); assert.equal(fa[0], sa[0]); assert.equal(fast.rows, 560);
const figures = (l) => l.filter((x) => /^Z/.test(x)).map((x) => x.split(",").slice(0, 3).join());
assert.deepEqual(figures(fa).sort(), figures(sa).sort());
near(Number(fa.find((l) => l.startsWith("Z2,")).split(",").at(-1)), 0.5, 0.01);
assert.ok(oa.gz.length < 20000);
assert.equal(ra.areas[5].rings.length, 2, "a hole stays");
near(O.shareOf(ra.areas[5], { west: 4.105, south: 52.005, east: 4.115, north: 52.015 }), 0, 1e-6);
await assert.rejects(() => M.makeOverview(areas, land, { json: async () => ({ features: [{ properties: {}, geometry: { type: "LineString", coordinates: [[4, 52], [5, 52]] } }] }) }), /polygons and points/);

// ---- in the model
const model = (overview) => ({ qs_model: "1.0", id: "m", title: "m", version: 1, data: { noise: { source: M.sourceFor(ref, land), map_service: ref, overview } }, pipeline: { id: "p", title: "p", schema_version: "1.0", steps: [] }, analyses: [], notebook: { area: land } });
assert.equal(checkModel(model(o)).filter((e) => /overview/.test(e)).length, 0);
assert.equal(checkModel(model({ made: "x" })).filter((e) => /overview/.test(e)).length, 1);
console.log("map counts made beforehand: tiles, areas, remembering and the model ok");
