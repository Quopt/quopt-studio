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
// The map block of a story (owner, 2026-12-29), pure (no DOM). In the model file:
//   notebook.area   {west, south, east, north}: where the map opens, in degrees
//   notebook.story  {type: "map",
//                    layers: [{data, label?, step?, note?}],   a map service of the model, one shown at a time;
//                                                              step: gives the part of the view per class (n, share)
//                    markers: [{kind, label?, below_km?}],     places of the background map (map-places.js)
//                    outline: data?}                           draws the borders of these areas
//   and on a chart block: hide_when_empty: true
// The model is calculated for what is in view: withArea in map-service.js. The view is a choice of
// the person who looks, as with the sliders (ADR-0040): it changes no model.

import { areaProblem, cleanArea, mapData, pictureOf } from "./map-service.js";
import { PLACE_KINDS, MAX_KM } from "./map-places.js";

export const BELOW_KM = 12; // markers show when the view is narrower than this
export const WORLD = { west: -170, south: -58, east: 178, north: 78 };
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const opt = (v) => v === undefined || typeof v === "string";

export function mapBlockProblem(b, model) {
  const known = Object.fromEntries(mapData(model).map((d) => [d.name, d]));
  for (const k of ["layers", "markers"]) if (b[k] !== undefined && !Array.isArray(b[k])) return `is a map whose ${k} are not a list`;
  for (const l of b.layers ?? []) {
    if (!isObj(l) || !known[l.data]) return `is a map with layer '${l?.data ?? ""}', which is not a map service in the data of this model`;
    if (!pictureOf(known[l.data].map_service)) return `is a map with layer '${l.data}', which has no picture to show (map_service.picture)`;
    if (l.step !== undefined && !model.pipeline?.steps?.some((s) => s.id === l.step)) return `is a map with layer '${l.data}' and step '${l.step}', which is not in the pipeline`;
    if (!opt(l.label) || !opt(l.note)) return `is a map with a label or a note of layer '${l.data}' that is not a text`;
  }
  for (const m of b.markers ?? []) {
    if (!isObj(m) || !PLACE_KINDS[m.kind]) return `is a map with markers '${m?.kind ?? ""}'; known are ${Object.keys(PLACE_KINDS).join(", ")}`;
    if (!opt(m.label)) return `is a map with a label of markers '${m.kind}' that is not a text`;
    if (m.below_km !== undefined && !(m.below_km > 0 && m.below_km <= MAX_KM)) return `is a map with markers '${m.kind}' whose below_km is not a number up to ${MAX_KM}`;
  }
  if (b.outline !== undefined && !["features", "wfs"].includes(known[b.outline]?.map_service.kind)) return `is a map with outline '${b.outline}', which is not a map service with areas`;
  return "";
}
export const hasPicture = (d) => !!pictureOf(d.map_service);
export const areaOf = (model) => (areaProblem(model?.notebook?.area) ? null : cleanArea(model.notebook.area));
export function checkMap(model) {
  const a = model?.notebook?.area, errs = [];
  if (a !== undefined && areaProblem(a)) errs.push(`notebook.area ${areaProblem(a)}; it is ignored`);
  if (a === undefined && mapData(model).some((d) => d.map_service.kind !== "wms")) errs.push("notebook.area is missing: the map services of this model are asked for one area");
  return errs;
}
// What add_story_block and edit_story_block take: lists, or names joined by commas. A layer that was there keeps its fields.
const names = (v) => (Array.isArray(v) ? v : String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean));
const stepFor = (model, name) => { const src = model.pipeline?.steps?.find((s) => s.params?.data === name && s.module === "io.csv_source"); return src && model.data[name].map_service.kind === "wcs" ? src.id : undefined; };
const layerFor = (model, data) => ({ data, ...(model.data?.[data]?.map_service && stepFor(model, data) ? { step: stepFor(model, data) } : {}) });
export const allLayers = (model) => mapData(model).filter((d) => pictureOf(d.map_service)).map((d) => layerFor(model, d.name));
export const asLayers = (v, model) => names(v).map((l) => (isObj(l) ? l : (model.notebook?.story ?? []).find((b) => b?.type === "map")?.layers?.find((x) => x.data === l) ?? layerFor(model, l)));
export const asMarkers = (v) => names(v).map((m) => (isObj(m) ? m : { kind: m }));
// The marker kinds of a block, complete: [{kind, label, letter, shape, color, below_km}].
export const markersOf = (b) => (b.markers ?? []).map((m) => { const [label, letter, shape, color] = PLACE_KINDS[m.kind]; return { kind: m.kind, label: m.label || label, letter, shape, color, below_km: m.below_km ?? BELOW_KM }; });
export function layersOfBlock(b, model) {
  const known = Object.fromEntries(mapData(model).map((d) => [d.name, d]));
  return (b.layers ?? []).map((l) => { const d = known[l.data], r = d.map_service; return { data: l.data, label: l.label || d.title || l.data, note: l.note || d.description || "", step: l.step ?? null, unit: r.unit ?? "", classes: r.classes ?? [], picture: pictureOf(r), licence: d.licence ?? "", attribution: d.attribution ?? "" }; });
}
// The squares that a view does not need are not read: a layer that is not shown, when no text or chart
// uses it, and a very large one until a person asks for it. used: the steps of the story.
export function upstream(model, ids) {
  const by = Object.fromEntries((model.pipeline?.steps ?? []).map((s) => [s.id, s])), seen = new Set(), todo = [...ids];
  while (todo.length) { const id = todo.pop(), s = by[id]; if (!s || seen.has(id)) continue; seen.add(id); for (const r of Object.values(s.inputs ?? {}).flat()) todo.push(String(r).split(".")[0]); }
  return seen;
}
export function without(steps, names) {
  const gone = new Set();
  let more = true;
  while (more) { more = false; for (const s of steps) if (!gone.has(s.id) && (names.includes(s.params?.data) || Object.values(s.inputs ?? {}).flat().some((r) => gone.has(String(r).split(".")[0])))) { gone.add(s.id); more = true; } }
  return steps.filter((s) => !gone.has(s.id));
}
// What the figures of a layer say as a whole: the mean, and the part of the view (km2) that has a figure.
export function summaryOf(table, km2) {
  const cols = (table?.schema ?? table?.columns ?? []).map((c) => (typeof c === "string" ? c : c.name)), a = cols.indexOf("area_km2"), m = cols.indexOf("mean");
  if (a < 0 || m < 0) return null;
  const rows = table.rows.filter((r) => r[a] > 0 && typeof r[m] === "number"), all = rows.reduce((s, r) => s + r[a], 0);
  return { mean: all ? rows.reduce((s, r) => s + r[m] * r[a], 0) / all : null, covered: Math.min(1, all / km2) };
}
// The legend of a layer: the part of the view per class, from the table of its step (columns n and share).
export function legendOf(layer, table) {
  const cols = (table?.schema ?? table?.columns ?? []).map((c) => (typeof c === "string" ? c : c.name)), n = cols.indexOf("n"), s = cols.indexOf("share");
  return layer.classes.map((c, i) => { const row = n < 0 || s < 0 ? null : table.rows.find((r) => Number(r[n]) === i + 1); return { label: c.label, color: c.color ?? "#999999", share: typeof row?.[s] === "number" ? row[s] : null }; });
}
export const percent = (x) => (x === null ? "" : x > 0 && x < 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
// A chart of a run has nothing to show: no rows, or no number in any of them.
export const emptyChart = (ch) => !ch?.rows?.some((r) => r.slice(1).some((v) => typeof v === "number" && Number.isFinite(v)));
// The run with the tables of the view in place of its own.
export function overRun(run, out) {
  const by = Object.fromEntries((out.charts ?? []).map((c) => [c.step, c.rows]));
  // Scenarios were calculated for the area in which the model opens: they are left out, not shown as if they belong to this view.
  const { scenarios, ...cell } = run.cell ?? {};
  return { ...run, res: (out.res ??= { ...run.res, tables: out.tables, previews: out.previews ?? {}, samples: out.samples ?? {} }), cell: run.cell && { ...cell, charts: out.none ? [] : (run.cell.charts ?? []).map((c) => ({ ...c, rows: by[c.step] ?? [] })) } };
}
