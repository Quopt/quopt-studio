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
// Run with: node app/workspace/tests/map-service.test.mjs
import assert from "node:assert/strict";
import * as M from "../map-service.js";
import * as B from "../map-block.js";
import { addStoryBlock, editStoryBlock, checkStory, storyBlocks } from "../story.js";
import { checkModel, refPath, runnable } from "../model-file.js";

// A GeoTIFF of one band, as a coverage service gives it: float32, north up, one strip.
function tiff(width, height, west, north, d, value, nodata = -999) {
  const nod = `${nodata}\0`, tags = [[256, 3, [width]], [257, 3, [height]], [258, 3, [32]], [259, 3, [1]], [273, 4, [0]], [277, 3, [1]], [278, 3, [height]], [339, 3, [3]], [33550, 12, [d, d, 0]], [33922, 12, [0, 0, 0, west, north, 0]], [42113, 2, [...nod].map((c) => c.charCodeAt(0))]];
  const size = { 2: 1, 3: 2, 4: 4, 12: 8 }, long = tags.filter(([, t, v]) => size[t] * v.length > 4), head = 8 + 2 + tags.length * 12 + 4;
  const extra = long.reduce((s, [, t, v]) => s + size[t] * v.length, 0), data = head + extra + ((head + extra) % 4 ? 4 - ((head + extra) % 4) : 0), v = new DataView(new ArrayBuffer(data + width * height * 4));
  tags[4][2] = [data];
  const put = (t, p, x) => (t === 2 ? v.setUint8(p, x) : t === 3 ? v.setUint16(p, x, true) : t === 4 ? v.setUint32(p, x, true) : v.setFloat64(p, x, true));
  v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, 8, true); v.setUint16(8, tags.length, true);
  let at = head;
  tags.forEach(([tag, t, list], i) => { const p = 10 + i * 12; v.setUint16(p, tag, true); v.setUint16(p + 2, t, true); v.setUint32(p + 4, list.length, true); let q = p + 8; if (size[t] * list.length > 4) { v.setUint32(q, at, true); q = at; at += size[t] * list.length; } list.forEach((x, k) => put(t, q + k * size[t], x)); });
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) v.setFloat32(data + (y * width + x) * 4, value(x, y), true);
  return v.buffer;
}
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const grid = { kind: "wcs", address: "https://maps.example.org/geo/wcs", layer: "ws__noise", cell_m: 10, classes: [{ to: 50, label: "up to 50", color: "#ffffff" }, { to: 60, label: "50 to 60", color: "#ff0000" }, { label: "more than 60", color: "#800000" }], picture: { address: "https://maps.example.org/geo/wms", layer: "ws:noise" }, unit: "dB" };
const area = { west: 4.31, south: 52.06, east: 4.33, north: 52.08 };

// ---- the reference, its address and back
const url = M.sourceFor(grid, area), back = M.refOf(url);
assert.ok(M.isMap(url) && url.startsWith("https://maps.example.org/geo/wcs#map="));
assert.deepEqual([back.layer, back.cell_m, back.area], ["ws__noise", 10, area]);
assert.equal(M.sourceFor({ ...grid, unit: "x", classes: grid.classes.map((c) => ({ ...c, color: "#000000" })) }, area), url, "a colour or a unit changes no figures");
assert.notEqual(M.sourceFor(grid, { ...area, east: 4.34 }), url);
assert.equal(refPath("noise", url), "remote/noise.csv");
assert.equal(M.refOf("https://maps.example.org/#map=%7Bbad"), null);
assert.throws(() => M.sourceFor({ ...grid, address: "http://x.org" }, area), /https/);
assert.throws(() => M.sourceFor({ ...grid, classes: [{ to: 5, label: "a" }, { to: 4, label: "b" }, { label: "c" }] }, area), /go up/);
assert.throws(() => M.sourceFor(grid, { west: 5, east: 4, south: 1, north: 2 }), /west below east/);
assert.throws(() => M.sourceFor(grid, undefined), /west, south/);

// ---- blocks on fixed lines
const blocks = [...M.blocksOf(grid, area)];
assert.equal(blocks.length, M.blockCount(grid, area));
assert.ok(blocks.every((b) => Math.abs(b.west / 0.05 - Math.round(b.west / 0.05)) < 1e-6), "a next view uses the same blocks");
assert.equal(M.blockCount(grid, { west: 4.3, south: 52.05, east: 4.35, north: 52.1 }), 1, "an area on the lines takes one block");
assert.match(M.blockUrl(grid, blocks[0]), /coverageId=ws__noise&.*&subset=Long\(4.3,4.35\)&subset=Lat\(52.05,52.1\)$/);

// ---- reading squares: every square whose middle is in the area counts once, over block edges too
const asked = [], cell = 0.005, val = (lon) => (lon < 4.32 ? 45 : 65), io = { bytes: async (u) => { asked.push(u); const [, w, e, s, n] = /Long\(([\d.]+),([\d.]+)\)&subset=Lat\(([\d.]+),([\d.]+)\)/.exec(u).map(Number); return tiff(Math.round((e - w) / cell), Math.round((n - s) / cell), w, n, cell, (x, y) => (x === 0 && y === 0 ? -999 : val(w + (x + 0.5) * cell))); } };
const wide = { west: 4.31, south: 52.06, east: 4.37, north: 52.08 }, read = await M.fetchCsv(M.sourceFor(grid, wide), io), rows = read.csv.trim().split("\n").map((l) => l.split(","));
assert.deepEqual(rows[0], M.GRID_COLUMNS);
assert.equal(asked.length, 2);
assert.equal(rows.slice(1).reduce((s, r) => s + Number(r[4]), 0), 12 * 4);
assert.deepEqual(rows.slice(1).map((r) => Number(r[4])), [8, 0, 40]);
near(rows.slice(1).reduce((s, r) => s + Number(r[6]), 0), 1, 1e-5);
near(rows.slice(1).reduce((s, r) => s + Number(r[5]), 0), 0.06 * 0.02 * 111.195 ** 2 * Math.cos((52.07 * Math.PI) / 180), 1e-3);
assert.equal(rows[2][7], "", "a class without squares has no mean");
// The answer does not depend on how the area is cut into blocks.
const oneSum = M.addBlock(M.newSum(grid), grid, M.readTiff(tiff(20, 10, 4.3, 52.1, cell, (x) => val(4.3 + (x + 0.5) * cell))), wide);
assert.deepEqual(M.sumRows(grid, oneSum).map((r) => r[4]), [8, 0, 40]);
// A service gives a strip more than was asked for (RIVM: some 100 metres on every side): those squares do not count twice.
{
  const more = await M.fetchCsv(M.sourceFor(grid, wide), { bytes: async (u) => { const [, w, e, s, n] = /Long\(([\d.]+),([\d.]+)\)&subset=Lat\(([\d.]+),([\d.]+)\)/.exec(u).map(Number); return tiff(Math.round((e - w) / cell) + 4, Math.round((n - s) / cell) + 4, w - 2 * cell, n + 2 * cell, cell, (x) => val(w + (x - 1.5) * cell)); } });
  assert.equal(more.csv, read.csv);
}
// A value that stands for no figure does not count: not in the shares, the area or the mean.
{
  const from = { ...grid, missing_below: 46 }, some = M.sumRows(from, M.addBlock(M.newSum(from), from, M.readTiff(tiff(20, 10, 4.3, 52.1, cell, (x) => val(4.3 + (x + 0.5) * cell))), wide));
  assert.deepEqual(some.map((r) => r[4]), [0, 0, 40]); assert.equal(some[2][6], 1); assert.equal(some[0][7], null);
  assert.equal(M.refOf(M.sourceFor(from, wide)).missing_below, 46); assert.notEqual(M.overviewKey(from), M.overviewKey(grid));
}
// Nothing there (404): no squares, no share, no error.
const none = await M.fetchCsv(M.sourceFor(grid, wide), { bytes: async () => null });
assert.match(none.csv.split("\n")[1], /^1,up to 50,,50,0,0,,,,$/);
await assert.rejects(M.fetchCsv(M.sourceFor(grid, wide), { bytes: async () => new TextEncoder().encode("<?xml version='1.0'?>").buffer }), /GeoTIFF/);
// A service that refuses a block over the edge of its layer (here 4.323): smaller parts are asked, no square counts twice.
let calls = 0;
const edge = await M.fetchCsv(M.sourceFor(grid, wide), { bytes: async (u) => { calls++; const w = Number(/Long\(([\d.]+),/.exec(u)[1]), e = Number(/,([\d.]+)\)&subset=Lat/.exec(u)[1]); return e <= 4.323 ? null : w < 4.323 ? undefined : io.bytes(u); } });
const seenSquares = edge.csv.trim().split("\n").slice(1).reduce((s, l) => s + Number(l.split(",")[4]), 0);
assert.ok(seenSquares >= 9 * 4 && seenSquares <= 10 * 4 && calls < 40, `${seenSquares} squares in ${calls} questions`);
const ac = new AbortController(); ac.abort();
await assert.rejects(M.fetchCsv(M.sourceFor(grid, wide), io, { signal: ac.signal }), (e) => e.name === "AbortError");

// ---- areas: pages, the part in view, figures that stand for nothing
const sq = (w, s, d) => ({ type: "Polygon", coordinates: [[[w, s], [w + d, s], [w + d, s + d], [w, s + d], [w, s]]] });
near(M.shareInside(sq(0, 0, 2), { west: 1, south: 0, east: 5, north: 5 }), 0.5);
near(M.shareInside({ type: "Polygon", coordinates: [...sq(0, 0, 4).coordinates, ...sq(0, 0, 2).coordinates] }, { west: 0, south: 0, east: 2, north: 2 }), 0);
assert.equal(M.shareInside({ type: "Point", coordinates: [1, 1] }, { west: 0, south: 0, east: 2, north: 2 }), 1);
const areas = { kind: "features", address: "https://maps.example.org/ogc/v1", layer: "pc4", columns: ["code", "people", "name"], datetime: "2024-06-01T00:00:00Z", missing_below: -90000 };
const f = (id, w, p, name) => ({ id, geometry: sq(w, 52.06, 0.01), properties: { code: id, people: p, name, extra: 1 } });
const pages = { 1: { features: [f(1, 4.31, 100, 'a, "b"'), f(2, 4.325, -99997, "c")], links: [{ rel: "next", href: "https://maps.example.org/ogc/v1/p2" }] }, 2: { features: [f(2, 4.325, -99997, "c"), f(3, 4.5, 5, "out")], links: [] } };
let first = "";
const got = await M.fetchCsv(M.sourceFor(areas, area), { json: async (u) => { if (!u.endsWith("p2")) first = u; return pages[u.endsWith("p2") ? 2 : 1]; } });
assert.match(first, /\/collections\/pc4\/items\?f=json&limit=200&bbox=4.31%2C52.06%2C4.33%2C52.08&datetime=2024-06-01T00%3A00%3A00Z$/);
assert.equal(await got.csv.text(), 'code,people,name,share_in_view\n1,100,"a, ""b""",1\n2,,c,0.5\n', "an area in two pages counts once; one outside does not count; -99997 is no figure");
await assert.rejects(M.fetchCsv(M.sourceFor(areas, area), { json: async () => ({ features: [f(1, 4.31, 1, "")], links: [{ rel: "next", href: "https://elsewhere.example.com/x" }] }) }), /another address/);

// ---- what a service has
assert.deepEqual(M.cleanAddress("https://maps.example.org/geo/wms?service=WMS&request=GetCapabilities"), { address: "https://maps.example.org/geo/wms", kind: "wms" });
assert.deepEqual(M.cleanAddress("https://maps.example.org/ogc/v1/collections/pc4/items?f=json"), { address: "https://maps.example.org/ogc/v1", kind: "features", layer: "pc4" });
assert.throws(() => M.cleanAddress("http://x.org/wms"), /https/);
const caps = `<wcs:Capabilities><ows:AccessConstraints>CC BY 4.0</ows:AccessConstraints><wcs:Contents><wcs:CoverageSummary><ows:Title>Noise &amp; more</ows:Title><wcs:CoverageId>ws__noise</wcs:CoverageId><ows:WGS84BoundingBox><ows:LowerCorner>3 50</ows:LowerCorner><ows:UpperCorner>7 54</ows:UpperCorner></ows:WGS84BoundingBox></wcs:CoverageSummary></wcs:Contents></wcs:Capabilities>`;
const legend = { Legend: [{ rules: [{ symbolizers: [{ Raster: { colormap: { type: "intervals", entries: [{ quantity: "50", color: "#FFFFFF", label: "tot 50" }, { quantity: "99", color: "#FF0000", label: "meer dan 50" }] } } }] }] }] };
const svc = { text: async (u) => (/DescribeCoverage/.test(u) ? "<gml:offsetVector>10 0</gml:offsetVector><gml:offsetVector>0 -10</gml:offsetVector>" : caps), json: async (u) => { if (/GetLegendGraphic/.test(u)) return legend; throw new Error("no"); } };
const service = await M.askService("https://maps.example.org/geo/wcs", svc);
assert.deepEqual([service.kind, service.licence, service.layers[0].title, service.layers[0].area], ["wcs", "CC BY 4.0", "Noise & more", { west: 3, south: 50, east: 7, north: 54 }]);
const start = M.firstArea(service.layers[0].area), entry = await M.entryOf(service, "ws__noise", { unit: "dB" }, start, svc);
near(M.sizeOf(start).width_km, 8, 0.01);
assert.deepEqual(entry.map_service, { kind: "wcs", address: "https://maps.example.org/geo/wcs", layer: "ws__noise", cell_m: 10, picture: { address: "https://maps.example.org/geo/wms", layer: "ws:noise" }, classes: [{ to: 50, label: "tot 50", color: "#ffffff" }, { label: "meer dan 50", color: "#ff0000" }], unit: "dB" });
await assert.rejects(M.entryOf(service, "ws__noise", {}, start, { ...svc, json: async () => { throw new Error("no"); } }), /lowest and the highest/);
assert.equal((await M.entryOf(service, "ws__noise", { min: 0, max: 10 }, start, { ...svc, json: async () => { throw new Error("no"); } })).map_service.classes.length, 5);

// ---- in a model: the source follows from the area; a map block and what it shows
const model = { qs_model: "1.0", id: "m", title: "M", version: 1, data: { noise: entry, pic: { map_service: { kind: "wms", address: "https://maps.example.org/geo/wms", layer: "ws:x" }, title: "P" }, zones: { map_service: areas, source: M.sourceFor(areas, start) } }, notebook: { area: start },
  pipeline: { id: "p", title: "p", schema_version: "1.0", steps: [{ id: "noise_src", module: "io.csv_source", version: "1.0.0", params: { data: "noise" } }, { id: "c", module: "viz.chart", version: "1.0.0", inputs: { data: "noise_src.data" }, params: {} }] }, analyses: [] };
model.data.pic.source = M.sourceFor(model.data.pic.map_service);
assert.deepEqual(checkModel(model), []);
const moved = M.withArea(model, area);
assert.notEqual(moved.data.noise.source, model.data.noise.source);
assert.equal(moved.data.pic, model.data.pic);
assert.equal(runnable(moved.pipeline, moved).refs["remote/noise.csv"].url, moved.data.noise.source);
assert.ok(checkModel({ ...model, notebook: { area } }).some((e) => /does not match its map_service and notebook.area/.test(e)));
const made = addStoryBlock(model, { type: "map", markers: "school, hospital", outline: "zones" });
assert.deepEqual([made.layers, made.markers], [[{ data: "noise", step: "noise_src" }, { data: "pic" }], [{ kind: "school" }, { kind: "hospital" }]]);
assert.throws(() => addStoryBlock(model, { type: "map" }), /has a map already/);
assert.throws(() => editStoryBlock(model, 1, { markers: "prison" }), /known are/);
assert.throws(() => editStoryBlock(model, 1, { outline: "noise" }), /with areas/);
editStoryBlock(model, 1, { markers: "", layers: "noise" });
assert.deepEqual(storyBlocks(model)[0].markers, undefined);
addStoryBlock(model, { step: "c", hide_when_empty: true });
assert.deepEqual(checkStory(model), []);
assert.match(checkStory({ ...model, notebook: { story: model.notebook.story } })[0], /area is missing/);
const layer = B.layersOfBlock(storyBlocks(model)[0], model)[0];
assert.deepEqual(B.legendOf(layer, { schema: M.GRID_COLUMNS.map((name) => ({ name })), rows: [[2, "", null, null, 3, 1, 0.75, 1, 1, 1]] }), [{ label: "tot 50", color: "#ffffff", share: null }, { label: "meer dan 50", color: "#ff0000", share: 0.75 }]);
assert.ok(B.emptyChart({ rows: [] }) && B.emptyChart({ rows: [["a", null]] }) && !B.emptyChart({ rows: [["a", 0]] }));
const run = { res: { tables: { a: 1 } }, cell: { charts: [{ step: "c", rows: [["a", 1]] }], scenarios: [1] } }, out = { tables: { b: 1 }, charts: [] };
assert.deepEqual([B.overRun(run, out).cell, B.overRun(run, out).res === B.overRun(run, out).res], [{ charts: [{ step: "c", rows: [] }] }, true]);
console.log("map services: references, blocks, GeoTIFF, areas, adding a layer and the map block ok");
