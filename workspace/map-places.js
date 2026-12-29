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
// Places on the map: schools, hospitals and the like (owner, 2026-12-29). They come from the
// background map itself (OpenFreeMap, OpenMapTiles schema, layer poi, data of OpenStreetMap under
// the ODbL), read live for what is in view. They are never stored in a model or mixed into its
// tables, and "© OpenStreetMap" always stands on the map. This module is pure (no DOM); it reads
// the vector tiles itself. Tests: tests/map-places.test.mjs.

// kind: [what it is called, letter, shape, colour, the classes or subclasses of the map]
export const PLACE_KINDS = {
  school: ["Schools", "S", "square", "#1d4ed8", ["school"]],
  kindergarten: ["Childcare", "K", "circle", "#7c3aed", ["kindergarten", "childcare"]],
  college: ["Colleges and universities", "U", "square", "#0e7490", ["college", "university"]],
  hospital: ["Hospitals and mental health care", "+", "square", "#111827", ["hospital"]],
  clinic: ["Clinics", "C", "circle", "#334155", ["clinic"]],
  doctors: ["Doctors", "D", "circle", "#475569", ["doctors"]],
  nursing_home: ["Nursing and care homes", "V", "diamond", "#0f766e", ["nursing_home"]],
  pharmacy: ["Pharmacies", "P", "circle", "#166534", ["pharmacy"]],
  library: ["Libraries", "L", "square", "#86198f", ["library"]],
};
export const PLACE_ZOOM = 14; // the tiles in which the map has every place
export const MAX_KM = 25; // wider than this there are more places than a map can show

// ------------------------------------------------------------ a vector tile (Mapbox Vector Tile 2, protocol buffers)
function* fields(b, from, to) {
  let p = from;
  const varint = () => { let r = 0, m = 1, x; do { if (p >= to) throw new Error("a map tile ends too early"); x = b[p++]; r += (x & 127) * m; m *= 128; } while (x & 128); return r; };
  while (p < to) {
    const key = varint(), wire = key & 7, f = Math.floor(key / 8);
    if (wire === 0) yield { f, v: varint() };
    else if (wire === 2) { const n = varint(); yield { f, from: p, to: p + n }; p += n; }
    else if (wire === 5) { yield { f, from: p, to: p + 4 }; p += 4; }
    else if (wire === 1) { yield { f, from: p, to: p + 8 }; p += 8; }
    else throw new Error("a map tile that cannot be read");
  }
}
const packed = (b, from, to) => { const out = []; for (let p = from; p < to;) { let r = 0, m = 1, x; do { x = b[p++]; r += (x & 127) * m; m *= 128; } while (x & 128); out.push(r); } return out; };
const zig = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);
// The points of one layer: [{x, y (0 to 1 in the tile), props}].
export function pointsOf(bytes, layer = "poi") {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), text = new TextDecoder(), out = [];
  for (const l of fields(b, 0, b.length)) {
    if (l.f !== 3) continue;
    const keys = [], values = [], feats = [];
    let name = "", extent = 4096;
    for (const x of fields(b, l.from, l.to)) {
      if (x.f === 1) name = text.decode(b.subarray(x.from, x.to));
      else if (x.f === 2) feats.push(x);
      else if (x.f === 3) keys.push(text.decode(b.subarray(x.from, x.to)));
      else if (x.f === 4) { let v = null; for (const y of fields(b, x.from, x.to)) v = y.f === 1 ? text.decode(b.subarray(y.from, y.to)) : y.v ?? null; values.push(v); }
      else if (x.f === 5) extent = x.v;
    }
    if (name !== layer) continue;
    for (const f of feats) {
      let type = 0, tags = [], geo = [];
      for (const x of fields(b, f.from, f.to)) { if (x.f === 3) type = x.v; else if (x.f === 2) tags = packed(b, x.from, x.to); else if (x.f === 4) geo = packed(b, x.from, x.to); }
      if (type !== 1 || geo.length < 3) continue;
      const props = {};
      for (let i = 0; i + 1 < tags.length; i += 2) props[keys[tags[i]]] = values[tags[i + 1]];
      out.push({ x: zig(geo[1]) / extent, y: zig(geo[2]) / extent, props });
    }
  }
  return out;
}

// ------------------------------------------------------------ the tiles of an area
const tx = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const ty = (lat, z) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z; };
const lonOf = (x, z) => (x / 2 ** z) * 360 - 180;
const latOf = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
export function tilesOf(a, z = PLACE_ZOOM) {
  const out = [];
  for (let x = Math.floor(tx(a.west, z)); x < tx(a.east, z); x++) for (let y = Math.floor(ty(a.north, z)); y < ty(a.south, z); y++) out.push({ x, y, z });
  return out;
}
export const tileUrl = (template, t) => template.replace("{z}", t.z).replace("{x}", t.x).replace("{y}", t.y);
// The places of one tile that are of the asked kinds: [{kind, name, lon, lat}].
export function placesIn(bytes, t, kinds) {
  const by = new Map(kinds.flatMap((k) => (PLACE_KINDS[k]?.[4] ?? []).map((c) => [c, k])));
  return pointsOf(bytes).flatMap(({ x, y, props }) => {
    const kind = by.get(props.subclass) ?? (props.subclass === undefined || props.subclass === props.class ? by.get(props.class) : undefined);
    return kind && x >= 0 && x < 1 && y >= 0 && y < 1 ? [{ kind, name: String(props.name ?? props["name:latin"] ?? "").trim(), lon: lonOf(t.x + x, t.z), lat: latOf(t.y + y, t.z) }] : [];
  });
}
// One place is often drawn twice (its building and its site): the same kind and name within 150 m counts once.
export function onlyOnce(places) {
  const kept = new Map(), out = [];
  for (const p of places) {
    const key = `${p.kind}|${p.name.toLowerCase()}`, near = (kept.get(key) ?? []).some((q) => Math.hypot((p.lon - q.lon) * Math.cos((p.lat * Math.PI) / 180), p.lat - q.lat) * 111195 < (p.name ? 150 : 20));
    if (near) continue;
    kept.set(key, [...(kept.get(key) ?? []), p]);
    out.push(p);
  }
  return out;
}
export const inArea = (p, a) => p.lon >= a.west && p.lon < a.east && p.lat >= a.south && p.lat < a.north;
