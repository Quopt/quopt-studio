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
// The same figures of a map service for a view of a large area, counted beforehand (owner, 2026-12-29).
// Reading a country at 10 metres takes thousands of blocks, while only the counts per class are used.
//   squares  every tile (about 1 km for squares of 10 or 25 m, larger for coarser ones) keeps, per class, its number of squares and their mean;
//   areas    keep their figures and a simpler outline (about 25 m), enough to see how much is in view.
// In the model:  data.<name>.overview = {made: "2026-12-29", key, area, gz}; gz is packed text (base64).
// What is counted while a person looks at a large area is remembered in the browser, per block of
// the map, so the next time it is there at once (tilesOfBlock; the store is given by the page).
//
// A tile counts when its middle lies in the view. A view of a small area is still read square by
// square from the service: FAR tells from how many blocks on the tiles are used.
// COBOL principle: one block or page is counted and forgotten. Tests: tests/map-overview.test.mjs.

import { STEPS, KM, blockDeg, clipRing, csvLine, ringArea } from "./map-service.js";

export const FAR = 24; // blocks; about 25 km at squares of 10 m
export const FAR_AREAS = 200; // areas; one page of a service
export const KEEP_DAYS = 30; // what the browser remembers is counted again after this

// ------------------------------------------------------------ tiles of squares
// The smallest step that holds 40 squares or more and fits a whole number of times in a block.
export function tileDeg(cell_m) {
  const block = blockDeg(cell_m);
  return STEPS.find((d) => d <= block && (d * KM * 1000) / cell_m >= 40 && Math.abs(block / d - Math.round(block / d)) < 1e-9) ?? block;
}
export const tileKm = (cell_m) => Math.round(tileDeg(cell_m) * KM); // as the line under the map names it
const ROW = 100000;
const idOf = (lon, lat, d) => Math.floor((lat + 90) / d + 1e-9) * ROW + Math.floor((lon + 180) / d + 1e-9);
const middle = (id, d) => ({ lat: (Math.floor(id / ROW) + 0.5) * d - 90, lon: ((id % ROW) + 0.5) * d - 180 });

// The squares of one answer added to the tiles: Map(id -> [squares per class, total per class, size of a square
// in degrees x degrees]). A service gives squares of slightly other sizes from block to block.
export function addTiles(tiles, ref, tiff, block, d = tileDeg(ref.cell_m)) {
  const K = ref.classes.length, tops = ref.classes.map((c) => c.to ?? Infinity), none = tiff.nodata, big = none !== null && Math.abs(none) > 1e30, least = ref.missing_below ?? -Infinity;
  const size = tiff.dx * tiff.dy;
  for (let y = 0; y < tiff.height; y++) {
    const lat = tiff.north - (y + 0.5) * tiff.dy;
    if (lat < block.south || lat >= block.north) continue;
    for (let x = 0; x < tiff.width; x++) {
      const lon = tiff.west + (x + 0.5) * tiff.dx;
      if (lon < block.west || lon >= block.east) continue;
      const v = tiff.value(x, y);
      if (!Number.isFinite(v) || v === none || (big && Math.abs(v) > 1e30) || v < least) continue;
      let k = 0;
      while (k < K - 1 && v > tops[k]) k++;
      const id = idOf(lon, lat, d);
      let t = tiles.get(id);
      if (!t) { t = new Array(2 * K + 1).fill(0); t[2 * K] = size; tiles.set(id, t); }
      t[k]++; t[K + k] += v;
    }
  }
  return tiles;
}
// Tiles with their middle in the area, added to the sum that addBlock of map-service.js makes too.
// Lowest and highest value are not known per tile.
export function sumTiles(sum, tiles, area, d, K = sum.length) {
  for (const [id, t] of tiles) {
    const m = middle(id, d);
    if (m.lon < area.west || m.lon >= area.east || m.lat < area.south || m.lat >= area.north) continue;
    const km2 = t[2 * K] * KM * KM * Math.cos(m.lat * Math.PI / 180);
    for (let k = 0; k < K; k++) if (t[k]) { const c = sum[k]; c.squares += t[k]; c.km2 += t[k] * km2; c.sum += t[K + k] * km2; c.min = c.max = NaN; }
  }
  return sum;
}

// ------------------------------------------------------------ packing
class Bytes {
  constructor() { this.a = new Uint8Array(4096); this.n = 0; }
  byte(b) { if (this.n === this.a.length) { const x = new Uint8Array(this.n * 2); x.set(this.a); this.a = x; } this.a[this.n++] = b; }
  int(v) { while (v >= 128) { this.byte((v % 128) + 128); v = Math.floor(v / 128); } this.byte(v); }
  signed(v) { this.int(v < 0 ? -2 * v - 1 : 2 * v); }
  text(s) { const b = new TextEncoder().encode(s); this.int(b.length); for (const x of b) this.byte(x); }
  get all() { return this.a.subarray(0, this.n); }
}
class Reader {
  constructor(a) { this.a = a; this.p = 0; }
  byte() { if (this.p >= this.a.length) throw new Error("the counts are not complete"); return this.a[this.p++]; }
  int() { let v = 0, f = 1, b; do { b = this.byte(); v += (b & 127) * f; f *= 128; } while (b & 128); return v; }
  signed() { const v = this.int(); return v % 2 ? -(v + 1) / 2 : v / 2; }
  text() { const n = this.int(), s = new TextDecoder().decode(this.a.subarray(this.p, this.p + n)); this.p += n; return s; }
}
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const toText = (b) => { let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
const fromText = (s) => { const x = atob(s), b = new Uint8Array(x.length); for (let i = 0; i < b.length; i++) b[i] = x.charCodeAt(i); return b; };
const pack = async (b) => toText(await through(b, new CompressionStream("deflate-raw")));
const unpack = async (s) => new Reader(await through(fromText(s), new DecompressionStream("deflate-raw")));

// A mean is kept as one of 256 places between the lowest and the highest mean of its class.
export async function packTiles(tiles, K, d) {
  const ids = [...tiles.keys()].sort((a, b) => a - b), b = new Bytes(), lo = Array(K + 1).fill(Infinity), hi = Array(K + 1).fill(-Infinity);
  const mean = (t, k) => (k === K ? t[2 * K] : t[k] ? t[K + k] / t[k] : null); // the size of a square goes along as one more
  for (const t of tiles.values()) for (let k = 0; k <= K; k++) { const m = mean(t, k); if (m === null) continue; if (m < lo[k]) lo[k] = m; if (m > hi[k]) hi[k] = m; }
  b.text(JSON.stringify({ d, lo: lo.map((v) => (Number.isFinite(v) ? v : 0)), hi: hi.map((v) => (Number.isFinite(v) ? v : 0)), tiles: ids.length }));
  let was = 0;
  for (const id of ids) { b.int(id - was); was = id; }
  for (let k = 0; k < K; k++) for (const id of ids) b.int(tiles.get(id)[k]);
  for (let k = 0; k <= K; k++) for (const id of ids) { const m = mean(tiles.get(id), k); if (m !== null) b.byte(hi[k] > lo[k] ? Math.round(((m - lo[k]) / (hi[k] - lo[k])) * 255) : 0); }
  return pack(b.all);
}
export async function unpackTiles(text, K) {
  const r = await unpack(text), h = JSON.parse(r.text()), ids = [], tiles = new Map();
  if (h.lo?.length !== K + 1) throw new Error("the counts are of other classes");
  let id = 0;
  for (let i = 0; i < h.tiles; i++) { id += r.int(); ids.push(id); tiles.set(id, new Array(2 * K + 1).fill(0)); }
  for (let k = 0; k < K; k++) for (const i of ids) tiles.get(i)[k] = r.int();
  for (let k = 0; k < K; k++) for (const i of ids) { const t = tiles.get(i); if (t[k]) t[K + k] = t[k] * (h.lo[k] + (r.byte() / 255) * (h.hi[k] - h.lo[k])); }
  for (const i of ids) tiles.get(i)[2 * K] = h.lo[K] + (r.byte() / 255) * (h.hi[K] - h.lo[K]);
  return { d: h.d, tiles };
}

// ------------------------------------------------------------ areas with their figures
const UNIT = 1e4, SLACK = 2.5; // outlines on a grid of 0.0001 degree, at most 2.5 of it off
// Leaves out the points of a line that lie within SLACK of it (Douglas-Peucker).
export function simpler(pts, slack = SLACK) {
  const keep = new Uint8Array(pts.length), todo = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, len = dx * dx + dy * dy;
    let far = slack * slack, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - ax, py = pts[i][1] - ay, t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0, off = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (off > far) { far = off; at = i; }
    }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// One area made small: {row: text of its figures, rings: [[hole, [[x, y], …]], …]}; whole units of 0.0001 degree.
export function smallArea(geometry, row) {
  const polys = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : null;
  if (!polys) { if (geometry?.type === "Point") return { row, rings: [[0, [[Math.round(geometry.coordinates[0] * UNIT), Math.round(geometry.coordinates[1] * UNIT)]]]] }; throw new Error(`areas of the kind ${geometry?.type ?? "without a shape"} cannot be counted beforehand; polygons and points can`); }
  let rings = polys.flatMap((p) => p.map((ring, i) => { const at = ring.map(([x, y]) => [Math.round(x * UNIT), Math.round(y * UNIT)]), s = simpler(at); return [i ? 1 : 0, s.length >= 4 && ringArea(s) > 0 ? s : at]; }));
  const real = rings.filter(([, r]) => ringArea(r) > 0);
  if (real.length) rings = real; // specks that vanish on this grid
  return { row, rings };
}
export async function packAreas(columns, areas) {
  const b = new Bytes();
  b.text(JSON.stringify({ columns, areas: areas.length }));
  b.text(areas.map((a) => a.row).join("\n"));
  let x = 0, y = 0;
  for (const a of areas) { b.int(a.rings.length); for (const [hole, pts] of a.rings) { b.int(pts.length * 2 + hole); for (const p of pts) { b.signed(p[0] - x); b.signed(p[1] - y); [x, y] = p; } } }
  return pack(b.all);
}
export async function unpackAreas(text) {
  const r = await unpack(text), h = JSON.parse(r.text()), rows = linesOf(r.text()), areas = [];
  let x = 0, y = 0;
  for (let i = 0; i < h.areas; i++) {
    const rings = [], box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let n = r.int(); n > 0; n--) { const c = r.int(), pts = []; for (let k = (c - (c % 2)) / 2; k > 0; k--) { x += r.signed(); y += r.signed(); pts.push([x / UNIT, y / UNIT]); box[0] = Math.min(box[0], x / UNIT); box[1] = Math.min(box[1], y / UNIT); box[2] = Math.max(box[2], x / UNIT); box[3] = Math.max(box[3], y / UNIT); } rings.push([c % 2, pts]); }
    areas.push({ row: rows[i], rings, box });
  }
  return { columns: h.columns, areas };
}
// Lines of CSV; a line break between quotes belongs to the text.
function linesOf(s) {
  const out = [];
  for (let i = 0, from = 0, q = false; i <= s.length; i++) { if (s[i] === '"') q = !q; else if (i === s.length || (s[i] === "\n" && !q)) { out.push(s.slice(from, i)); from = i + 1; } }
  return out;
}
export const touching = (o, a) => o.areas.filter(({ box: b }) => b[0] < a.east && b[2] >= a.west && b[1] < a.north && b[3] >= a.south);
export function shareOf(x, a) {
  const [w, s, e, n] = x.box;
  if (w >= a.west && e <= a.east && s >= a.south && n <= a.north) return 1;
  let all = 0, inside = 0;
  for (const [hole, ring] of x.rings) { const f = hole ? -1 : 1; all += f * ringArea(ring); inside += f * ringArea(clipRing(ring, a)); }
  return all > 0 ? Math.min(1, Math.max(0, inside / all)) : 0;
}
// The same table as the service gives: a row per area in view, with share_in_view.
export function areasCsv(o, list, a) {
  const lines = [];
  for (const x of list) { const s = shareOf(x, a); if (s > 0) lines.push(`${x.row},${Number(s.toFixed(6))}`); }
  return { csv: new Blob([`${csvLine([...o.columns, "share_in_view"])}\n`, ...(lines.length ? [`${lines.join("\n")}\n`] : [])]), rows: lines.length, version: null };
}
// The outlines in view as GeoJSON, for thin lines on the map.
export const outlinesOf = (list) => list.map((x) => ({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: x.rings.map(([, r]) => r) } }));

// ------------------------------------------------------------ what the browser remembers
// Counts of blocks that were read before, one text per layer in a store {get, set, del, keys} (drafts.js):
// {at: day, blocks: {"west|south": [[id, …tile], …]}}. Counted again after KEEP_DAYS.
const DAY = 86400000;
export function createCounts(open, { now = () => Date.now(), wait = 4000 } = {}) {
  const layers = new Map(); // layer key -> {blocks: Map, ready, timer}
  let store = null;
  const nameOf = async (key) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
  const fresh = (at) => now() - at < KEEP_DAYS * DAY;
  store = Promise.resolve().then(open).catch(() => null).then(async (s) => { for (const k of (await s?.keys?.().catch(() => [])) ?? []) { const x = /^\{"at":(\d+)/.exec((await s.get(k)) ?? ""); if (!x || !fresh(Number(x[1]))) await s.del(k); } return s; });
  function layer(key) {
    let l = layers.get(key);
    if (l) return l;
    l = { at: now(), blocks: new Map(), loaded: false, timer: null };
    l.ready = (async () => {
      const s = await store, text = s && (await s.get(await nameOf(key)).catch(() => null));
      try { const x = JSON.parse(text ?? "null"); if (x && x.key === key && fresh(x.at)) { l.at = x.at; for (const [k, v] of Object.entries(x.blocks)) l.blocks.set(k, v); } } catch { /* not readable: counted again */ }
      l.loaded = true;
    })();
    layers.set(key, l);
    return l;
  }
  async function save(key, l) {
    l.timer = null;
    const s = await store;
    try { await s?.set(await nameOf(key), JSON.stringify({ at: l.at, key, blocks: Object.fromEntries(l.blocks) })); } catch { /* storage full: only in memory */ }
  }
  return {
    // For one layer: what map-service.js asks. has() is only sure after ready.
    of(key) {
      const l = layer(key), short = (k) => k.slice(key.length + 1);
      return {
        ready: l.ready, loaded: () => l.loaded, has: (k) => l.blocks.has(short(k)),
        async get(k) { await l.ready; return l.blocks.get(short(k)) ?? null; },
        async put(k, x) { l.blocks.set(short(k), x); l.timer ??= setTimeout(() => save(key, l), wait); },
        save: () => { clearTimeout(l.timer); return save(key, l); },
      };
    },
  };
}
