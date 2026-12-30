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
// The water block of a story (ADR-0047; owner, 2026-12-30): a flood over a real landscape as a 3D film.
//
//   data.<name>.landscape   {kind, nx, ny, cell_m, hours, frames, layers, rules, photo?, view, ...}: the land
//   notebook.story          {type: "water", step, landscape, presets?: [{label, values: {slider: value}}]}
//
// The step is sim.water_over_land: its table `settings` says what is calculated, so sliders work as they do
// for every other step. This module is pure (no DOM): what a landscape is, how its layers are packed, what
// stands above the film and what the assistant reads. The film: water-ui.js; the picture: water-view.js;
// the calculation: compute/water-worker.js.

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const posInt = (v) => Number.isInteger(v) && v > 1;
export const WATER_STEP = "sim.water_over_land";
export const NOTICE = "Fictional scenario, for educational use only.";

// ------------------------------------------------------------ the landscape in the model
// A layer is a grid of nx x ny numbers (or a list), packed with gzip and written as text.
const LAYERS = { ground: [Int16Array, 0.01], mask: [Uint8Array], shore: [Uint8Array], land: [Uint8Array], people: [Uint16Array], soil_room: [Uint8Array], start_depth: [Uint16Array], streams: [Float32Array], river: [Int32Array], states: [Uint16Array], houses: [Uint16Array] };
const GRID = ["ground", "mask", "shore", "land", "people", "soil_room", "start_depth"];
const NEEDS = { coast: ["ground", "mask"], breach: ["ground", "mask", "river"], valley: ["ground", "mask", "soil_room", "start_depth"] };
export async function unpackLayers(packed) {
  const out = {};
  await Promise.all(Object.entries(packed ?? {}).filter(([k]) => LAYERS[k]).map(async ([k, text]) => {
    const [Type, scale] = LAYERS[k], bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const list = new Type(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    out[k] = scale ? Float32Array.from(list, (v) => v * scale) : list;
  }));
  return out;
}
// A layer of another size than the grid would read or write outside it.
export function layersProblem(land, layers) {
  const n = land.nx * land.ny, bad = GRID.find((k) => layers[k] && layers[k].length !== n);
  if (bad) return `layer '${bad}' has ${layers[bad].length} squares, not ${n}`;
  if (layers.river?.some((i) => i < 0 || i >= n)) return "layer 'river' names a square outside the grid";
  if (land.flows && layers.states?.length !== n * 2 * land.flows.length) return "layer 'states' does not have a picture per flow";
  return "";
}
export function landscapeProblem(d) {
  const l = d?.landscape;
  if (!isObj(l)) return "has no landscape";
  if (!NEEDS[l.kind]) return `has a landscape of kind “${l.kind ?? ""}”; known are ${Object.keys(NEEDS).join(", ")}`;
  if (![l.nx, l.ny, l.frames].every(posInt) || !(l.cell_m > 0) || !(l.hours > 0)) return "has a landscape without nx, ny, frames, cell_m or hours";
  if (Math.max(l.nx, l.ny) > 4096) return "has a landscape of more than 4,096 squares wide or high";
  const gone = NEEDS[l.kind].find((k) => typeof l.layers?.[k] !== "string");
  if (gone) return `has a landscape without the layer '${gone}'`;
  const n = l.nx * l.ny, cells = (l.rules?.gap ?? []).flat();
  if (l.kind === "breach" && (!cells.length || cells.some((i) => !Number.isInteger(i) || i < 0 || i >= n) || !(l.rules.cell_m > 0))) return "has a landscape whose rules.gap does not name squares of the grid";
  if (l.kind === "valley" && !(l.rules?.base_flow > 0)) return "has a landscape without rules.base_flow";
  const g = l.rules?.gauge;
  if (g !== undefined && !(Array.isArray(g) && g.length === 4 && g.every((v) => Number.isInteger(v) && v >= 0) && Math.max(...g) < Math.max(l.nx, l.ny))) return "has a landscape whose rules.gauge does not fit the grid";
  return "";
}
export const landscapes = (model) => Object.entries(model?.data ?? {}).filter(([, d]) => isObj(d?.landscape) && !landscapeProblem(d)).map(([name]) => name);
export const waterSteps = (model) => (model?.pipeline?.steps ?? []).filter((s) => s.module === WATER_STEP);
export function waterBlockProblem(b, model) {
  const s = waterSteps(model).find((x) => x.id === b.step), d = model?.data?.[b.landscape];
  if (!s) return `is a water block of step '${b.step ?? ""}', which is no step of the type Water over land`;
  if (!d) return `is a water block of the data '${b.landscape ?? ""}', which is not in the model`;
  const p = landscapeProblem(d);
  if (p) return `is a water block of the data '${b.landscape}', which ${p}`;
  if ((s.params?.kind ?? "coast") !== d.landscape.kind) return `is a water block of a landscape of kind ${d.landscape.kind}, but step '${b.step}' has kind ${s.params?.kind ?? "coast"}`;
  if (b.presets !== undefined && !(Array.isArray(b.presets) && b.presets.every((x) => isObj(x) && typeof x.label === "string" && isObj(x.values) && Object.values(x.values).every(Number.isFinite)))) return "is a water block whose presets are not a list of {label, values}";
  return "";
}
// A new block: the first step and landscape that fit, unless they are named.
export function newWaterBlock(model, { step, landscape, presets } = {}) {
  const s = step || waterSteps(model)[0]?.id, kind = waterSteps(model).find((x) => x.id === s)?.params?.kind ?? "coast";
  return { type: "water", step: s, landscape: landscape || landscapes(model).find((n) => model.data[n].landscape.kind === kind) || landscapes(model)[0], ...(presets ? { presets } : {}) };
}
export const placesOf = (d) => { const t = d?.embedded, c = (t?.columns ?? []).map((x) => (typeof x === "string" ? x : x.name)), [n, x, y] = ["name", "x", "y"].map((k) => c.indexOf(k)); return n < 0 || x < 0 || y < 0 ? [] : t.rows.map((r) => ({ name: String(r[n]), x: Number(r[x]), y: Number(r[y]) })); };
// The settings the step gives: {name: value}, or null when there is no result yet.
export function settingsIn(tables, step) {
  const t = tables?.[`${step}.settings`];
  if (!t) return null;
  const c = t.columns?.map((x) => (typeof x === "string" ? x : x.name)) ?? t.schema.map((f) => f.name), n = c.indexOf("name"), v = c.indexOf("value");
  return Object.fromEntries(t.rows.map((r) => [r[n], r[v]]));
}

// ------------------------------------------------------------ figures
export const num = (v, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const clock = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const signed = (v, d) => `${v < -0.5 * 10 ** -d ? "−" : "+"}${Math.abs(v).toFixed(d)}`;
export const levelText = (land, v) => { const { level = "", digits = 2 } = land.view ?? {}; return level === "NAP" ? `NAP ${signed(v, digits)} m` : `${signed(v, digits)} m${level ? ` ${level}` : ""}`; };
export const highest = (series, k) => series.reduce((a, b) => Math.max(a, b[k] ?? 0), 0);
// What one picture says: the wet land, who lives there, and how deep it is. first: which picture brought the water.
export function measure(land, layers, picture, k, start, deepest, first) {
  const { water } = picture, wet = (land.view?.wet_m ?? 0.1) * 100, n = land.nx * land.ny;
  let cells = 0, people = 0, danger = 0;
  for (let i = 0; i < n; i++) {
    const h = water[2 * i];
    if (h > deepest[2 * i]) deepest[2 * i] = h;
    if (h <= wet || layers.mask[i] || start[2 * i] > wet) continue;
    if (!first[i]) first[i] = k + 1;
    if (layers.land && !layers.land[i]) continue;
    cells++;
    if (layers.people) { people += layers.people[i]; if (h > 150) danger += layers.people[i]; }
  }
  return { hour: (k * land.hours) / land.frames, area: (cells * land.cell_m ** 2) / 1e6, people: people / 100, danger: danger / 100, level: picture.level, flow: picture.flow, soaked: picture.rained ? picture.soaked / picture.rained : 0 };
}
// Between which two calculated flows a flow lies: [index, part of the way to the next].
export function flowAt(flows, q) { let i = 0; while (i < flows.length - 2 && q > flows[i + 1]) i++; return [i, Math.max(0, Math.min(1, (q - flows[i]) / (flows[i + 1] - flows[i])))]; }
const landKm = (land, layers) => { let n = 0; for (const v of layers.land ?? []) n += v; return ((n || land.nx * land.ny) * land.cell_m ** 2) / 1e6; };
const hundreds = (v) => num(Math.round(v / 100) * 100);
// The date and what happened then, for a run with the settings of a flood that really took place.
export function realClock(land, settings, hour) {
  const c = land.real;
  if (!c || !Object.entries(c.only_with ?? {}).every(([k, v]) => settings[k] === v)) return null;
  const m = Math.round((hour + c.start_hour) * 60), day = Math.floor(m / 1440), then = c.events.filter(([h]) => h <= hour + 0.01).at(-1);
  return { value: `${c.day + day} ${c.month} ${clock((m - day * 1440) / 60)}`, label: `${c.title}: ${then?.[1] ?? ""}` };
}
// The tiles above the film: [{value, label}]. series: the pictures so far, before: those of the run before it.
export function tiles(land, layers, settings, series, at, before = null, close = null) {
  const s = series[at], out = [], add = (value, label) => out.push({ value, label }), real = realClock(land, settings, s.hour), flow = land.flow_at ?? "the gauge";
  if (real) out.push(real);
  if (close) {
    const [i, k] = flowAt(close.flows, s.flow), w = close.wet_houses;
    add(num(Math.max(0, s.flow)), `m³/s through ${close.title} now`);
    if (w) add(num(Math.round((w[i] * (1 - k) + w[i + 1] * k) / 10) * 10), "houses with water at the wall now");
    return out;
  }
  if (land.kind === "coast") {
    const pct = (v) => `${num((v / landKm(land, layers)) * 100)}%`;
    add(`${signed(s.level, 2)} m`, "above mean sea level (MSL), without waves"); add(pct(s.area), "of the land is under water now"); add(pct(highest(series, "area")), "at the worst moment");
    if (before) add(pct(highest(before, "area")), "worst moment, previous run");
  } else if (land.kind === "breach") {
    add(levelText(land, s.level), "river level now");
    if (layers.people) { add(hundreds(s.people), "people live where it is wet now"); add(hundreds(s.danger), "of them in water deeper than 1.5 m"); }
    add(`${num(s.area, 1)} km²`, "land under water");
    if (before && layers.people) add(hundreds(before.at(-1).people), "people at the end, previous run");
  } else {
    if (s.flow !== null) { add(num(Math.max(0, s.flow)), `m³/s past ${flow} now`); add(num(highest(series, "flow")), "m³/s at the peak"); if (before) add(num(highest(before, "flow")), "m³/s at the peak, previous run"); }
    add(`${num(s.soaked * 100)}%`, "of the rain is in the soil");
  }
  return out;
}
export const chartOf = (land, layers) => (land.kind === "valley" ? { key: "flow", title: `Flow past ${land.flow_at ?? "the gauge"} (m³/s)`, unit: "m³/s", least: 50 }
  : land.kind === "breach" && layers.people ? { key: "people", title: "People living in the flooded area", unit: "people", least: 1000 } : { key: "area", title: "Land under water (km²)", unit: "km²", least: 0.5 });
// What the assistant reads: the settings, the moment on show, the outcome and the course in at most 13 rows.
export function waterFacts({ land, layers, settings, series, at, close, mode, playing, title }) {
  const whole = series.length > land.frames, round = (v, d) => (v === null || v === undefined ? null : Number(v.toFixed(d))), every = Math.max(1, Math.ceil((series.length - 1) / 12));
  const row = (s) => ({ hour: round(s.hour, 1), ...(s.level === null ? {} : { level_outside_m: round(s.level, 2) }), ...(s.flow === null ? {} : { flow_m3_s: round(s.flow, 0) }), land_under_water_km2: round(s.area, 2), ...(layers.people ? { residents_in_wet_area: Math.round(s.people / 100) * 100, residents_in_water_deeper_than_1_5_m: Math.round(s.danger / 100) * 100 } : {}) });
  const worst = land.kind === "valley" ? "flow" : land.kind === "breach" ? "people" : "area", peak = series.reduce((a, b) => (b[worst] > a[worst] ? b : a), series[0]);
  return { notice: `${NOTICE} Not for safety or planning decisions.`, landscape: title, kind: land.kind, settings, hours: land.hours, calculated: whole ? "whole film" : `${Math.round(((series.length - 1) / land.frames) * 100)}%, still calculating`,
    now: { ...row(series[at]), shows: ["depth", "deepest", "arrival"][mode], playing, ...(close ? { close_up: close.title } : {}), tiles: tiles(land, layers, settings, series, at, null, close).map((t) => `${t.value} ${t.label}`) },
    [whole ? "worst_moment" : "worst_moment_so_far"]: row(peak), course: series.filter((_, i) => i % every === 0 || i === series.length - 1).map(row) };
}
// The presets as lines a maker can type, "Label: slider=1, other=2", and back; also a list, or a list as text.
export const presetLines = (list) => (list ?? []).map((p) => `${p.label}: ${Object.entries(p.values).map(([k, v]) => `${k}=${v}`).join(", ")}`).join("\n");
export function asPresets(v) {
  if (Array.isArray(v)) return v;
  const text = String(v ?? "").trim();
  if (text.startsWith("[")) return JSON.parse(text);
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.lastIndexOf(":"), values = Object.fromEntries(l.slice(i + 1).split(",").map((x) => x.split("=").map((y) => y.trim())).filter((x) => x[0]).map(([k, x]) => [k, x === undefined || x === "" ? NaN : Number(x)]));
    if (i < 1 || !Object.values(values).every(Number.isFinite)) throw new Error(`write a preset as “Label: slider=1, other=2”, not “${l}”`);
    return { label: l.slice(0, i).trim(), values };
  });
}
