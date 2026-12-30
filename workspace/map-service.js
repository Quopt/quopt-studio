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
// Map services as a data source (owner, 2026-12-29): a person adds the address of a service
// and picks a layer; nothing of any country is built in. Four open standards are read:
//   wcs       a map of squares with a value each (OGC WCS 2.0.1, answers in GeoTIFF)
//   features  areas or places with their figures (OGC API Features, GeoJSON)
//   wfs       the same from an older service (OGC WFS 2.0, GeoJSON)
//   wms       only a picture of a map, to look at
// In the model:  data.<name> = {map_service: {kind, address, layer, ...}, source, title, licence, …}
//   wcs: cell_m (size of a square in m), classes [{to, label, color}], picture {address, layer}, unit
//   features, wfs: columns [names], datetime
//   all but wms: missing_below (a lower number stands for no figure, such as 8 dB where no noise was calculated)
// The source is asked for one area only: notebook.area {west, south, east, north}, or what is in view.
//
// Large areas (COBOL principle): a map of squares is read in blocks and areas in pages. A block is
// added up and forgotten, so memory does not grow with the area. No sample is taken and no size is refused.
//   wcs gives one row per class: n, class, from, to, squares, area_km2, share, mean, min, max
//   features and wfs give one row per area, with share_in_view: the part of it inside the area asked for.
// The service puts its squares on a grid of degrees (nearest square), so a count can differ a
// fraction of a percent from one on its own grid. Tests: tests/map-service.test.mjs.

import { FAR, FAR_AREAS, addTiles, areasCsv, packAreas, packTiles, smallArea, sumTiles, tileDeg, touching, unpackAreas, unpackTiles } from "./map-overview.js";

export const MAP_HINT = "#map=";
export const KINDS = ["wcs", "features", "wfs", "wms"];
export const isMap = (url) => /^https:\/\//.test(String(url)) && String(url).includes(MAP_HINT);
const EPSG4326 = "http://www.opengis.net/def/crs/EPSG/0/4326";
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v) => typeof v === "number" && Number.isFinite(v);
const round = (v, n = 5) => Number(v.toFixed(n));

// ------------------------------------------------------------ the area
export function areaProblem(a) {
  if (!isObj(a) || ![a.west, a.south, a.east, a.north].every(num)) return "needs west, south, east and north as numbers (degrees)";
  if (a.west < -180 || a.east > 180 || a.south < -85 || a.north > 85) return "lies outside the map (longitude -180 to 180, latitude -85 to 85)";
  return a.west < a.east && a.south < a.north ? "" : "needs west below east and south below north";
}
export const cleanArea = (a) => ({ west: round(a.west), south: round(a.south), east: round(a.east), north: round(a.north) });
export const sameArea = (a, b) => !!a && !!b && ["west", "south", "east", "north"].every((k) => Math.abs(a[k] - b[k]) < 1e-5);
export const KM = 111.195; // km per degree of latitude, on a sphere of 6371 km
export const sizeOf = (a) => ({ width_km: (a.east - a.west) * KM * Math.cos(((a.south + a.north) / 2) * Math.PI / 180), height_km: (a.north - a.south) * KM });

// ------------------------------------------------------------ the reference and its address
const HOST = /^https:\/\/[^\s"'<>\\#]+$/;
export function refProblem(r) {
  if (!isObj(r)) return "is no map_service";
  if (!KINDS.includes(r.kind)) return `has kind '${r.kind ?? ""}'; known are ${KINDS.join(", ")}`;
  if (typeof r.address !== "string" || !HOST.test(r.address)) return "needs an https address";
  if (typeof r.layer !== "string" || !r.layer.trim()) return "needs a layer";
  if (r.kind === "wcs") {
    if (!num(r.cell_m) || r.cell_m <= 0) return "needs cell_m, the size of a square in metres";
    if (!Array.isArray(r.classes) || !r.classes.length) return "needs classes [{to, label, color}]";
    if (r.classes.some((c, i) => !isObj(c) || typeof c.label !== "string" || (i < r.classes.length - 1 ? !num(c.to) : c.to != null && !num(c.to)))) return "needs a label for every class, and a number `to` for every class but the last";
    if (r.classes.some((c, i) => i && num(c.to) && num(r.classes[i - 1].to) && c.to <= r.classes[i - 1].to)) return "needs classes that go up";
  }
  if (r.classes?.some((c) => c.color !== undefined && !/^#[0-9a-f]{6}$/i.test(c.color))) return "needs colours such as #ff0000";
  if (r.picture !== undefined && (!isObj(r.picture) || !HOST.test(r.picture.address ?? "") || !r.picture.layer)) return "has a picture without an address or a layer";
  return "";
}
// What decides the figures; a colour or a unit does not.
const essence = (r) => ({ kind: r.kind, layer: r.layer, ...(r.kind === "wcs" ? { cell_m: r.cell_m, classes: r.classes.map((c) => [c.to ?? null, c.label]) } : { ...(r.columns?.length ? { columns: r.columns } : {}), ...(r.datetime ? { datetime: r.datetime } : {}) }), ...(num(r.missing_below) ? { missing_below: r.missing_below } : {}) });
export function sourceFor(ref, area) {
  const bad = refProblem(ref);
  if (bad) throw new Error(`this map service ${bad}`);
  if (ref.kind === "wms") return `${ref.address}${MAP_HINT}${encodeURIComponent(JSON.stringify({ kind: "wms", layer: ref.layer }))}`; // a picture: the same for every area
  const no = areaProblem(area);
  if (no) throw new Error(`the area ${no}`);
  const a = cleanArea(area);
  return `${ref.address}${MAP_HINT}${encodeURIComponent(JSON.stringify({ ...essence(ref), area: [a.west, a.south, a.east, a.north] }))}`;
}
export function refOf(url) {
  if (!isMap(url)) return null;
  try {
    const [address, code] = String(url).split(MAP_HINT), { area, classes, ...r } = JSON.parse(decodeURIComponent(code));
    if (r.kind === "wms") return refProblem({ ...r, address }) ? null : { ...r, address };
    const ref = { ...r, address, ...(classes ? { classes: classes.map(([to, label]) => ({ to, label })) } : {}) }, at = { west: area[0], south: area[1], east: area[2], north: area[3] };
    return refProblem(ref) || areaProblem(at) ? null : { ...ref, area: at };
  } catch { return null; }
}
// The model asked for another area; the model itself does not change.
export function withArea(model, area) {
  const data = { ...model.data };
  for (const [name, d] of Object.entries(data)) if (isObj(d?.map_service) && d.map_service.kind !== "wms" && !refProblem(d.map_service)) { const { fingerprint, bytes, rows, ...rest } = d; data[name] = { ...rest, source: sourceFor(d.map_service, area) }; }
  return { ...model, data };
}
export const mapData = (model) => Object.entries(model?.data ?? {}).filter(([, d]) => isObj(d?.map_service) && !refProblem(d.map_service)).map(([name, d]) => ({ name, ...d }));

const query = (address, p) => `${address}${address.includes("?") ? (/[?&]$/.test(address) ? "" : "&") : "?"}${Object.entries(p).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;

// ------------------------------------------------------------ squares: blocks
// Blocks lie on fixed lines, so the next view asks only for the blocks it does not have yet.
export const STEPS = [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30];
export const blockDeg = (cell_m) => STEPS.filter((d) => (d * KM * 1000) / cell_m <= 700).at(-1) ?? STEPS[0];
export function* blocksOf(ref, area) {
  const d = blockDeg(ref.cell_m);
  for (let j = Math.floor(area.south / d + 1e-9); j * d < area.north - 1e-9; j++) for (let i = Math.floor(area.west / d + 1e-9); i * d < area.east - 1e-9; i++) yield { west: round(i * d, 6), south: round(j * d, 6), east: round((i + 1) * d, 6), north: round((j + 1) * d, 6) };
}
export function blockCount(ref, area) {
  const d = blockDeg(ref.cell_m), n = (a, b) => Math.ceil(b / d - 1e-9) - Math.floor(a / d + 1e-9);
  return n(area.west, area.east) * n(area.south, area.north);
}
export function blockUrl(ref, b) {
  const base = query(ref.address, { service: "WCS", version: "2.0.1", request: "GetCoverage", coverageId: ref.layer, format: "image/tiff", subsettingCrs: EPSG4326, outputCrs: EPSG4326 });
  return `${base}&subset=Long(${b.west},${b.east})&subset=Lat(${b.south},${b.north})`;
}

// ------------------------------------------------------------ GeoTIFF
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 8: 2, 9: 4, 11: 4, 12: 8 };
// One band without compression, as a coverage service gives it: {width, height, value(i), nodata, west, north, dx, dy}.
export function readTiff(buffer) {
  const v = new DataView(buffer), mark = v.getUint16(0);
  if (mark !== 0x4949 && mark !== 0x4d4d) throw new Error("the service did not answer with a GeoTIFF");
  const le = mark === 0x4949;
  if (v.getUint16(2, le) !== 42) throw new Error("the service answered with a kind of TIFF that cannot be read here");
  const at = v.getUint32(4, le), tags = {};
  const get = (type, p) => (type === 3 ? v.getUint16(p, le) : type === 4 ? v.getUint32(p, le) : type === 12 ? v.getFloat64(p, le) : type === 11 ? v.getFloat32(p, le) : type === 8 ? v.getInt16(p, le) : type === 9 ? v.getInt32(p, le) : v.getUint8(p));
  for (let k = 0, n = v.getUint16(at, le); k < n; k++) {
    const p = at + 2 + k * 12, type = v.getUint16(p + 2, le), count = v.getUint32(p + 4, le), size = SIZE[type] ?? 1, from = size * count <= 4 ? p + 8 : v.getUint32(p + 8, le);
    tags[v.getUint16(p, le)] = Array.from({ length: count }, (_, i) => get(type, from + i * size));
  }
  const one = (t, d) => tags[t]?.[0] ?? d, width = one(256), height = one(257), bits = one(258, 8), format = one(339, 1);
  if (one(259, 1) !== 1) throw new Error("the service packs its answer (TIFF compression), which cannot be read here");
  if (one(277, 1) !== 1) throw new Error("this layer is a picture with colours, not a map with values");
  const bytes = bits / 8, kind = `${format}:${bits}`;
  const read = { "1:8": (p) => v.getUint8(p), "1:16": (p) => v.getUint16(p, le), "1:32": (p) => v.getUint32(p, le), "2:8": (p) => v.getInt8(p), "2:16": (p) => v.getInt16(p, le), "2:32": (p) => v.getInt32(p, le), "3:32": (p) => v.getFloat32(p, le), "3:64": (p) => v.getFloat64(p, le) }[kind];
  if (!read) throw new Error(`the service gives numbers of a kind that cannot be read here (${kind})`);
  let place;
  if (tags[324]) { const w = one(322), h = one(323), across = Math.ceil(width / w); place = (x, y) => tags[324][Math.floor(y / h) * across + Math.floor(x / w)] + ((y % h) * w + (x % w)) * bytes; }
  else { const h = one(278, height); place = (x, y) => tags[273][Math.floor(y / h)] + ((y % h) * width + x) * bytes; }
  const m = tags[34264], s = tags[33550], t = tags[33922];
  const geo = m ? { west: m[3], north: m[7], dx: m[0], dy: -m[5] } : s && t ? { west: t[3] - t[0] * s[0], north: t[4] + t[1] * s[1], dx: s[0], dy: s[1] } : null;
  if (!geo) throw new Error("the answer of the service does not say where it lies on the map");
  const nodata = tags[42113] ? Number.parseFloat(String.fromCharCode(...tags[42113])) : null;
  return { width, height, ...geo, nodata, value: (x, y) => read(place(x, y)) };
}

// ------------------------------------------------------------ squares: adding up
export const newSum = (ref) => ref.classes.map(() => ({ squares: 0, km2: 0, sum: 0, min: Infinity, max: -Infinity }));
// Adds the squares of one block whose middle lies in the area. A service gives a strip more than was asked for,
// which the next block has too: only squares with their middle in the block itself count, so none counts twice.
export function addBlock(sum, ref, tiff, view, block = view) {
  const area = { west: Math.max(view.west, block.west), south: Math.max(view.south, block.south), east: Math.min(view.east, block.east), north: Math.min(view.north, block.north) };
  const tops = ref.classes.map((c) => c.to ?? Infinity), last = tops.length - 1, none = tiff.nodata;
  const big = none !== null && Math.abs(none) > 1e30, least = ref.missing_below ?? -Infinity;
  for (let y = 0; y < tiff.height; y++) {
    const lat = tiff.north - (y + 0.5) * tiff.dy;
    if (lat < area.south || lat >= area.north) continue;
    const km2 = tiff.dx * tiff.dy * KM * KM * Math.cos(lat * Math.PI / 180);
    const x0 = Math.max(0, Math.ceil((area.west - tiff.west) / tiff.dx - 0.5)), x1 = Math.min(tiff.width, Math.ceil((area.east - tiff.west) / tiff.dx - 0.5));
    for (let x = x0; x < x1; x++) {
      const v = tiff.value(x, y);
      if (!Number.isFinite(v) || v === none || (big && Math.abs(v) > 1e30) || v < least) continue;
      let k = 0;
      while (k < last && v > tops[k]) k++;
      const c = sum[k];
      c.squares++; c.km2 += km2; c.sum += v * km2;
      if (v < c.min) c.min = v;
      if (v > c.max) c.max = v;
    }
  }
  return sum;
}
export function sumRows(ref, sum) {
  const all = sum.reduce((s, c) => s + c.km2, 0);
  return ref.classes.map((c, i) => { const s = sum[i], some = s.squares > 0; return [i + 1, c.label, i ? ref.classes[i - 1].to : null, c.to ?? null, s.squares, round(s.km2, 6), all ? round(s.km2 / all, 6) : null, some ? round(s.sum / s.km2, 4) : null, some && num(s.min) ? round(s.min, 4) : null, some && num(s.max) ? round(s.max, 4) : null]; });
}
export const GRID_COLUMNS = ["n", "class", "from", "to", "squares", "area_km2", "share", "mean", "min", "max"];

// ------------------------------------------------------------ areas and places
const PAGE = 200;
export function pageUrl(ref, area, start = 0) {
  const box = [area.west, area.south, area.east, area.north].join(",");
  if (ref.kind === "wfs") return query(ref.address, { service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: ref.layer, outputFormat: "application/json", srsName: "EPSG:4326", bbox: `${box},EPSG:4326`, count: 1000, startIndex: start });
  return query(`${ref.address.replace(/\/$/, "")}/collections/${encodeURIComponent(ref.layer)}/items`, { f: "json", limit: PAGE, bbox: box, datetime: ref.datetime });
}
export const ringArea = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(s / 2); };
// A ring cut off at the edges of the area (Sutherland-Hodgman).
export function clipRing(ring, a) {
  let pts = ring;
  for (const [k, edge, keep] of [[0, a.west, (p) => p[0] >= a.west], [0, a.east, (p) => p[0] <= a.east], [1, a.south, (p) => p[1] >= a.south], [1, a.north, (p) => p[1] <= a.north]]) {
    const out = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const p = pts[j], q = pts[i], pin = keep(p), qin = keep(q);
      if (pin !== qin) { const t = (edge - p[k]) / (q[k] - p[k]); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
      if (qin) out.push(q);
    }
    pts = out;
    if (!pts.length) break;
  }
  return pts;
}
// The part of a shape inside the area, 0 to 1. A place is in or out; of a line the part of its points.
export function shareInside(g, a) {
  if (!g) return null;
  if (g.type === "GeometryCollection") { const s = (g.geometries ?? []).map((x) => shareInside(x, a)).filter(num); return s.length ? Math.max(...s) : null; }
  if (g.type === "Polygon" || g.type === "MultiPolygon") {
    let all = 0, inside = 0;
    for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) poly.forEach((ring, i) => { const f = i ? -1 : 1; all += f * ringArea(ring); inside += f * ringArea(clipRing(ring, a)); });
    return all > 0 ? Math.min(1, Math.max(0, inside / all)) : null;
  }
  const pts = g.type === "Point" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates.flat() : g.coordinates ?? [];
  return pts.length ? pts.filter(([x, y]) => x >= a.west && x < a.east && y >= a.south && y < a.north).length / pts.length : null;
}
const cell = (v) => { if (v === null || v === undefined) return ""; const s = typeof v === "object" ? JSON.stringify(v) : String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const csvLine = (r) => r.map(cell).join(",");

// ------------------------------------------------------------ reading a source
// A block over the edge of a layer makes some services (GeoServer) read the whole layer, which they
// refuse as too much. Halves tell on which side the layer lies; what is left at the end is a strip of
// some 100 metres along the edge, which counts as without figures.
async function readBlock(r, b, io, take, depth = 0) {
  const bytes = await io.bytes(blockUrl(r, b));
  if (bytes) return take(bytes, b);
  if (bytes === null || depth >= 6) return;
  const lat = round((b.south + b.north) / 2, 6), lon = round((b.west + b.east) / 2, 6);
  const ways = [[{ ...b, north: lat }, { ...b, south: lat }], [{ ...b, east: lon }, { ...b, west: lon }]];
  for (const halves of ways) {
    const got = await Promise.all(halves.map((h) => io.bytes(blockUrl(r, h))));
    if (got.every((x) => x === undefined) && halves !== ways[1]) continue; // the edge runs the other way
    for (const [i, h] of halves.entries()) if (got[i]) take(got[i], h); else if (got[i] === undefined) await readBlock(r, h, io, take, depth + 1);
    return;
  }
}
// The counts made beforehand (map-overview.js) belong to this layer, with these classes or columns.
export const overviewKey = (ref) => JSON.stringify({ address: ref.address, ...essence(ref) });
// ready: {tiles, d, sq, area} or {columns, areas, area}, unpacked counts of a large area; kept: {get(key), put(key, value)}, what
// the browser remembers per block. With more than FAR blocks (or FAR_AREAS areas) in view these are used; `counted` says so.
const within = (b, a) => !!a && b.west >= a.west - 1e-6 && b.east <= a.east + 1e-6 && b.south >= a.south - 1e-6 && b.north <= a.north + 1e-6;
export const blockKey = (ref, b) => `${overviewKey(ref)}|${b.west}|${b.south}`;
// The tiles of one block, from the service. Also used to count beforehand.
export async function tilesOfBlock(r, b, io, stop = () => {}) {
  const tiles = new Map(), K = r.classes.length;
  await readBlock(r, b, io, (bytes, part) => { stop(); addTiles(tiles, r, readTiff(bytes), part); });
  return [...tiles].map(([id, t]) => [id, t.map((v, k) => (k >= K && k < 2 * K ? round(v, 2) : v))]);
}
async function fromTiles(r, io, { onPart, stop, together, ready, kept }) {
  const sum = newSum(r), d = tileDeg(r.cell_m), all = [...blocksOf(r, r.area)], todo = [];
  if (ready?.tiles) sumTiles(sum, ready.tiles, r.area, d);
  for (const b of all) if (!(ready?.tiles && within(b, ready.area))) todo.push(b);
  // A block at the edge of what was counted beforehand is read whole; its tiles must not count twice.
  const had = ready?.tiles, queue = todo.values();
  let done = 0;
  await Promise.all(Array.from({ length: Math.min(together, todo.length) }, async () => {
    for (const b of queue) {
      stop();
      const key = blockKey(r, b);
      let x = await kept?.get(key);
      if (!x) { x = await tilesOfBlock(r, b, io, stop); await kept?.put(key, x); }
      sumTiles(sum, had ? x.filter(([id]) => !had.has(id)) : x, r.area, d);
      stop(); onPart?.(++done, todo.length);
    }
  }));
  return { csv: `${[GRID_COLUMNS, ...sumRows(r, sum)].map(csvLine).join("\n")}\n`, rows: r.classes.length, version: null, counted: true };
}
// How many blocks of a view still have to come from the service.
export function blocksToRead(ref, area, ready, has = () => false) {
  const n = blockCount(ref, area);
  if (n <= FAR) return n;
  let k = 0;
  for (const b of blocksOf(ref, area)) if (!(ready && within(b, ready)) && !has(blockKey(ref, b))) k++;
  return k;
}
// Counts a layer beforehand for an area: {made, key, area, gz}, to keep in the model as data.<name>.overview.
export async function makeOverview(ref, area, io, { onPart, signal, together = 6, kept, extent, today = new Date().toISOString().slice(0, 10) } = {}) {
  const stop = () => { if (signal?.aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" }); };
  if (ref.kind === "wms") throw new Error("this map service is only a picture; it has no figures to count");
  const key = overviewKey(ref), all = (a) => (extent && within(extent, a) ? { whole: true } : {}); // whole: outside this area the layer has nothing
  if (ref.kind === "wcs") {
    const d = blockDeg(ref.cell_m), a = cleanArea({ west: Math.floor(area.west / d + 1e-9) * d, south: Math.floor(area.south / d + 1e-9) * d, east: Math.ceil(area.east / d - 1e-9) * d, north: Math.ceil(area.north / d - 1e-9) * d });
    const tiles = new Map(), of = blockCount(ref, a), todo = blocksOf(ref, a);
    let done = 0;
    await Promise.all(Array.from({ length: Math.min(together, of) }, async () => {
      for (const b of todo) {
        stop();
        let x = await kept?.get(blockKey(ref, b));
        if (!x) { x = await tilesOfBlock(ref, b, io, stop); await kept?.put(blockKey(ref, b), x); }
        for (const [id, t] of x) tiles.set(id, t);
        stop(); onPart?.(++done, of);
      }
    }));
    if (!tiles.size) throw new Error("the service has no figures in this area");
    return { made: today, key, area: a, ...all(a), gz: await packTiles(tiles, ref.classes.length, tileDeg(ref.cell_m)) };
  }
  const areas = [];
  let cols = null;
  await eachArea(ref, area, io, { stop, onPart, take: (c, list) => { cols ??= c; for (const { f, values } of list) areas.push(smallArea(f.geometry, csvLine(values))); } });
  if (!areas.length) throw new Error("the service has no areas here");
  return { made: today, key, area: cleanArea(area), ...all(area), gz: await packAreas(cols, areas) };
}
const EVERYWHERE = { west: -180, south: -90, east: 180, north: 90 };
export const coverOf = (o) => (o.whole ? EVERYWHERE : o.area);
export const fits = (ref, o) => !!o && !overviewProblem(o) && o.key === overviewKey(ref); // not for other classes or columns
export async function openOverview(ref, o) {
  if (!fits(ref, o)) return null;
  return { area: coverOf(o), made: o.made, ...(ref.kind === "wcs" ? await unpackTiles(o.gz, ref.classes.length) : await unpackAreas(o.gz)) };
}
export function overviewProblem(o) {
  return isObj(o) && typeof o.made === "string" && typeof o.key === "string" && !areaProblem(o.area) && typeof o.gz === "string" && /^[A-Za-z0-9+/=]+$/.test(o.gz) ? "" : "needs made, key, area and gz, as prepare_map_overview makes it";
}

// io: {json(url), bytes(url) -> ArrayBuffer, null when the block holds nothing, undefined when it is too much for the service}. onPart(done, of) tells how far it is; of is null when it is not known.
export async function fetchCsv(url, io, { onPart, signal, together = 4, keepShape, ready = null, kept = null } = {}) {
  const r = refOf(url);
  if (!r) throw new Error("the address of this map service cannot be read; add it again on the Data page");
  if (r.kind === "wms") throw new Error("this map service is only a picture, to show on the map; it has no figures to read");
  const stop = () => { if (signal?.aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" }); };
  if (r.kind === "wcs") {
    const of = blockCount(r, r.area);
    if (of > FAR) return fromTiles(r, io, { onPart, stop, together, ready, kept });
    const sum = newSum(r), todo = blocksOf(r, r.area);
    let done = 0;
    await Promise.all(Array.from({ length: Math.min(together, of) }, async () => {
      for (const b of todo) { stop(); await readBlock(r, b, io, (bytes, part) => { stop(); addBlock(sum, r, readTiff(bytes), r.area, part); }); stop(); onPart?.(++done, of); }
    }));
    return { csv: `${[GRID_COLUMNS, ...sumRows(r, sum)].map(csvLine).join("\n")}\n`, rows: r.classes.length, version: null };
  }
  if (ready?.areas && within(r.area, ready.area) && !keepShape) { const list = touching(ready, r.area); if (list.length > FAR_AREAS) return { ...areasCsv(ready, list, r.area), counted: true }; }
  const parts = [];
  let cols = null;
  const rows = await eachArea(r, r.area, io, { stop, onPart, keep: (f) => { const s = shareInside(f.geometry, r.area); return s === 0 ? undefined : s; }, // its box touches the area, its shape does not
    take: (c, list) => { cols = c; if (list.length) parts.push(new Blob([`${list.map(({ values, kept: s }) => csvLine([...values, s === null ? null : round(s, 6)])).join("\n")}\n`])); for (const { f } of list) keepShape?.(f); } }); // the browser keeps a Blob outside the memory of the page
  return { csv: new Blob([`${csvLine([...(cols ?? r.columns ?? []), "share_in_view"])}\n`, ...parts]), rows, version: null };
}
// The areas of a service, page by page: take(columns, [{f, values, kept}]). keep(f) undefined leaves one out.
async function eachArea(r, area, io, { stop, onPart, take, keep = () => null }) {
  let before = new Set(); // the ids of the page before: a service that shifts between two pages gives one twice
  let cols = r.columns?.length ? r.columns : null, next = pageUrl(r, area), rows = 0, start = 0;
  for (let page = 1; next; page++) {
    stop();
    const x = await io.json(next), list = x?.features;
    if (!Array.isArray(list)) throw new Error("the service did not answer with a list of areas (GeoJSON)");
    cols ??= list.length ? Object.entries(list[0].properties ?? {}).filter(([, v]) => typeof v !== "object" || v === null).map(([k]) => k) : null;
    const good = [], ids = new Set();
    for (const f of list) {
      const id = f.id ?? JSON.stringify(f.properties);
      if (before.has(id) || ids.has(id)) continue;
      ids.add(id);
      const kept = keep(f), p = f.properties ?? {};
      if (kept !== undefined) good.push({ f, kept, values: cols.map((c) => { const v = p[c]; return num(v) && num(r.missing_below) && v < r.missing_below ? null : v; }) });
    }
    before = ids;
    rows += good.length;
    take(cols ?? [], good);
    onPart?.(page, null, rows);
    start += list.length;
    if (r.kind === "wfs") next = list.length >= 1000 ? pageUrl(r, area, start) : null;
    else {
      const to = x.links?.find((l) => l.rel === "next")?.href, was = next;
      next = to && list.length ? new URL(to, was).href : null;
      if (next && new URL(next).host !== new URL(was).host) throw new Error("the service sends the next page from another address");
      if (next === was) next = null;
    }
  }
  return rows;
}

// ------------------------------------------------------------ the picture on the map
// Pictures of 512 pixels for the map library, which fills in the box itself.
export function pictureUrl(p) {
  const base = query(p.address, { service: "WMS", version: "1.1.1", request: "GetMap", layers: p.layer, format: "image/png", transparent: "true", srs: "EPSG:3857", width: 512, height: 512 });
  return `${base}&styles=${encodeURIComponent(p.style ?? "")}&bbox={bbox-epsg-3857}`;
}
export const pictureOf = (r) => (r.kind === "wms" ? { address: r.address, layer: r.layer, style: r.style } : r.picture ?? null);

// ------------------------------------------------------------ what a service has
// Any address of a service, also one copied with its questions: the bare address and a guess of the kind.
export function cleanAddress(text) {
  let u;
  try { u = new URL(String(text ?? "").trim()); } catch { throw new Error("give the https address of a map service"); }
  if (u.protocol !== "https:") throw new Error("the address must start with https://");
  const q = new Map([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v])), service = (q.get("service") ?? "").toLowerCase();
  const kept = [...u.searchParams].filter(([k]) => !["service", "request", "version", "f"].includes(k.toLowerCase()));
  const col = /^(.*?)\/collections(?:\/([^/]+))?(?:\/items)?\/?$/.exec(u.pathname);
  const path = (col ? col[1] : u.pathname).replace(/\/$/, "");
  const guess = ["wcs", "wfs", "wms"].includes(service) ? service : col || /\/ogc\/|\/ogcapi/i.test(u.pathname) ? "features" : /\/(wcs|wfs|wms)(\/|$)/i.exec(u.pathname)?.[1].toLowerCase() ?? null;
  const keep = guess === "features" ? "" : kept.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  return { address: `${u.origin}${path}${keep ? `?${keep}` : ""}`, kind: guess, ...(col?.[2] ? { layer: decodeURIComponent(col[2]) } : {}) };
}
export const listUrl = (kind, address) => (kind === "features" ? `${address.replace(/\/$/, "")}/collections?f=json` : query(address, { service: kind.toUpperCase(), request: "GetCapabilities", version: { wcs: "2.0.1", wfs: "2.0.0", wms: "1.3.0" }[kind] }));
const entity = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const inside = (xml, tag) => { const m = new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`).exec(xml); return m ? entity(m[1]) : ""; };
const each = (xml, tag) => [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, "g"))].map((m) => m[1]);
const bounds = (b) => { const a = b?.length === 4 ? { west: b[0], south: b[1], east: b[2], north: b[3] } : b?.length === 6 ? { west: b[0], south: b[1], east: b[3], north: b[4] } : null; return a && !areaProblem(a) ? { area: cleanArea(a) } : {}; };
// The layers of a service: [{layer, title, description, area?}].
export function layersOf(kind, answer) {
  if (kind === "features") return (answer?.collections ?? []).map((c) => ({ layer: String(c.id), title: c.title || String(c.id), description: entity(String(c.description ?? "")).slice(0, 300), ...bounds(c.extent?.spatial?.bbox?.[0]) }));
  const xml = String(answer);
  if (/ExceptionReport|ServiceException/.test(xml.slice(0, 2000))) throw new Error(inside(xml, "ExceptionText") || inside(xml, "ServiceException") || "the service gave an error");
  const box = (x) => bounds([...inside(x, "LowerCorner").split(" "), ...inside(x, "UpperCorner").split(" ")].map(Number));
  if (kind === "wcs") return each(xml, "CoverageSummary").map((x) => { const id = inside(x, "CoverageId"), at = each(x, "WGS84BoundingBox")[0]; return { layer: id, title: inside(x, "Title") || id, description: inside(x, "Abstract").slice(0, 300), ...(at ? box(at) : {}) }; }).filter((x) => x.layer);
  if (kind === "wfs") return each(xml, "FeatureType").map((x) => { const id = inside(x, "Name"), at = each(x, "WGS84BoundingBox")[0]; return { layer: id, title: inside(x, "Title") || id, description: inside(x, "Abstract").slice(0, 300), ...(at ? box(at) : {}) }; }).filter((x) => x.layer);
  // Layers stand inside each other: each one is read up to the next.
  return xml.split(/<(?:[\w-]+:)?Layer(?:\s[^>]*)?>/).slice(1).map((x) => { const own = x.split(/<(?:[\w-]+:)?Style(?:\s[^>]*)?>/)[0], id = inside(own, "Name"); return { layer: id, title: inside(own, "Title") || id, description: inside(own, "Abstract").slice(0, 300) }; }).filter((x) => x.layer);
}
export const licenceIn = (kind, answer) => { const t = kind === "features" ? String((answer?.links ?? []).find((l) => l.rel === "license")?.href ?? "") : `${inside(String(answer), "AccessConstraints")} ${inside(String(answer), "Fees")}`; return /publicdomain|public domain|cc0/i.test(t) ? "Public domain" : /licenses\/by\/(\d\.\d)|CC[ -]?BY[ -](\d\.\d)/i.test(t) ? `CC BY ${/(\d\.\d)/.exec(t)[1]}` : t.replace(/\b(none|geen)\b/gi, "").trim().slice(0, 200); };
// The size of a square in metres, from the description of a coverage.
export const describeUrl = (r) => query(r.address, { service: "WCS", version: "2.0.1", request: "DescribeCoverage", coverageId: r.layer });
export function cellOf(xml) {
  const v = [...String(xml).matchAll(/<(?:[\w-]+:)?offsetVector[^>]*>([^<]+)</g)].flatMap((m) => m[1].trim().split(/\s+/).map(Number)).filter((x) => x), size = Math.min(...v.map(Math.abs));
  if (!Number.isFinite(size)) return null;
  return round(size < 0.2 ? size * KM * 1000 : size, 3); // small numbers are degrees
}
// The classes and colours a service gives for its own picture (GeoServer): [{to, label, color}].
export const legendUrl = (p) => query(p.address, { service: "WMS", version: "1.1.1", request: "GetLegendGraphic", layer: p.layer, format: "application/json" });
export function classesOf(legend) {
  const map = (legend?.Legend ?? []).flatMap((l) => l.rules ?? []).flatMap((r) => r.symbolizers ?? []).map((s) => s.Raster?.colormap).find((c) => c?.entries?.length);
  if (!map || map.type !== "intervals") return null;
  const all = map.entries.map((e) => ({ to: Number(e.quantity), label: String(e.label ?? "").trim(), color: String(e.color ?? "").toLowerCase(), clear: Number(e.opacity ?? 1) < 0.05 })).filter((e) => Number.isFinite(e.to) && /^#[0-9a-f]{6}$/.test(e.color));
  // Makers put the title and the unit in the first entries, below every value.
  while (all.length > 2 && all[0].to <= 0 && (all[0].clear || all[0].color === "#ffffff")) all.shift();
  return all.length ? all.map(({ clear, ...e }, i) => (i === all.length - 1 ? { label: e.label || `more than ${all[i - 1]?.to ?? 0}`, color: e.color } : { to: e.to, label: e.label || `up to ${e.to}`, color: e.color })) : null;
}
// Classes for a layer without a legend: five equal parts between two values.
const RAMP = ["#fff7bc", "#fec44f", "#fe9929", "#d95f0e", "#7f2704"];
export function evenClasses(min, max) {
  if (!num(min) || !num(max) || min >= max) throw new Error("give a lowest and a highest value for the classes");
  const w = (max - min) / 5;
  return RAMP.map((color, i) => { const a = round(min + i * w, 2), b = round(min + (i + 1) * w, 2); return i === 4 ? { label: `more than ${a}`, color } : { to: b, label: i ? `${a} to ${b}` : `up to ${b}`, color }; });
}

// ------------------------------------------------------------ adding one
// io: {json(url), text(url)}. The service behind an address, tried as the kinds it can be: {address, kind, layer?, licence, layers}.
export async function askService(text, io, wanted) {
  const at = cleanAddress(text), kinds = wanted ? [wanted] : at.kind ? [at.kind] : ["features", "wcs", "wfs", "wms"];
  let why = "";
  for (const kind of kinds) {
    try {
      const answer = await io[kind === "features" ? "json" : "text"](listUrl(kind, at.address)), layers = layersOf(kind, answer);
      if (layers.length) return { ...at, kind, licence: licenceIn(kind, answer), layers };
      why ||= "it lists no layers";
    } catch (e) { if (e.kind === "not_allowed" || e.kind === "offline") throw e; why = String(e.message).replace(/\.$/, ""); }
  }
  throw new Error(`no map service was found at this address (${why}). Give the address of a WCS, WFS, WMS or OGC API Features service`);
}
// The first view of a layer without a chosen area: 8 by 5.6 km around its middle.
export function firstArea(box) {
  const lat = box ? (box.south + box.north) / 2 : 0, lon = box ? (box.west + box.east) / 2 : 0, dy = 2.8 / KM, dx = 4 / (KM * Math.cos((lat * Math.PI) / 180));
  return cleanArea({ west: lon - dx, east: lon + dx, south: lat - dy, north: lat + dy });
}
// The data entry of a layer. choice: {title, unit, min, max, licence, attribution, classes}; area: that of the notebook.
export async function entryOf(service, layer, choice, area, io) {
  const l = service.layers.find((x) => x.layer === layer);
  if (!l) throw new Error(`no layer '${layer}' in this service`);
  const ref = { kind: service.kind, address: service.address, layer };
  if (ref.kind === "wcs") {
    ref.cell_m = cellOf(await io.text(describeUrl(ref)));
    if (!ref.cell_m) throw new Error("the service does not say how large the squares of this layer are");
    // The picture comes from the picture service next to it, where the same layer has a colon in its name (GeoServer).
    const picture = { address: ref.address.replace(/\/wcs(?=\/?($|\?))/i, "/wms"), layer: layer.replace("__", ":") };
    let own = null, seen = false;
    if (picture.address !== ref.address) try { own = classesOf(await io.json(legendUrl(picture))); seen = true; } catch { /* no picture service: classes from the two values */ }
    if (seen) ref.picture = picture;
    ref.classes = choice.classes ?? own ?? null;
    if (!ref.classes) {
      if (!num(choice.min) || !num(choice.max)) throw new Error("this layer states no classes: give the lowest and the highest value (min and max) to make five");
      ref.classes = evenClasses(choice.min, choice.max);
    }
  }
  if (ref.kind === "features" && choice.datetime) ref.datetime = choice.datetime;
  if (num(choice.missing_below)) ref.missing_below = choice.missing_below;
  if (choice.unit) ref.unit = choice.unit;
  const licence = choice.licence || service.licence;
  return { source: sourceFor(ref, area), title: choice.title || l.title, ...(l.description ? { description: l.description } : {}), ...(licence ? { licence } : {}), attribution: choice.attribution || new URL(ref.address).host, map_service: ref, read_only: true };
}
