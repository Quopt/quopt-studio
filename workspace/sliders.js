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
// Sliders in the notebook (ADR-0040; owner, 2026-12-24): each is bound to one number of the
// model, and moving it is a temporary choice of the person who reads. In the model file (all optional):
//   notebook.sliders  [{id, label, cell: {data, row: {column: value}, column} | param: {step, name},
//                       min, max, step, unit?, note?, note_moved?, min_text?, start_text?, max_text?}]
// The start is the number in the model itself, so there is one place for it. `note` is a text
// with figures (story.js); a figure with `choices` is the one with the choices of now. `note_moved`
// follows it once this slider is moved. The three words stand below the ends and the start.
// This module is pure (no DOM).

import { refsIn } from "./story.js";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v) => typeof v === "number" && Number.isFinite(v);
const colName = (c) => (typeof c === "string" ? c : c.name);
const eq = (a, b) => a === b || (a !== null && a !== undefined && String(a) === String(b));
export const MAX_SLIDERS = 12;
const TEXTS = ["unit", "note", "note_moved", "min_text", "start_text", "max_text"]; // the texts a slider may leave out

const rowOf = (t, row) => { const cols = t.columns.map(colName), hits = t.rows.map((r, i) => i).filter((i) => Object.entries(row ?? {}).every(([k, v]) => eq(t.rows[i][cols.indexOf(k)], v))); return hits.length === 1 ? hits[0] : -1; };
// The number in the model a slider starts from, or null.
export function startOf(model, s) {
  if (isObj(s?.param)) { const v = model.pipeline?.steps?.find((x) => x.id === s.param.step)?.params?.[s.param.name]; return num(v) ? v : null; }
  const t = isObj(s?.cell) && model.data?.[s.cell.data]?.source === undefined ? model.data?.[s.cell.data]?.embedded : null;
  if (!t || !isObj(s.cell.row)) return null;
  const i = rowOf(t, s.cell.row), v = i < 0 ? null : t.rows[i][t.columns.map(colName).indexOf(s.cell.column)];
  return num(v) ? v : null;
}
export function sliderProblem(s, model) {
  if (!isObj(s) || typeof s.id !== "string" || !/^[A-Za-z_][\w-]{0,59}$/.test(s.id)) return "needs an id of letters, digits and _";
  if (typeof s.label !== "string" || !s.label.trim()) return "needs a label";
  if (![s.min, s.max, s.step].every(num) || !(s.min < s.max) || !(s.step > 0) || s.step > s.max - s.min) return "needs min below max, and a step that fits between them";
  if (isObj(s.cell) === isObj(s.param)) return "needs either cell {data, row, column} or param {step, name}";
  const v = startOf(model, s);
  if (v === null) return s.param ? `names '${s.param.step}.${s.param.name}', which is not a number in the pipeline` : "names a cell that is not one number of a table stored in the model";
  if (v < s.min || v > s.max) return `runs from ${s.min} to ${s.max}, but the model has ${v}`;
  for (const k of TEXTS) if (s[k] !== undefined && typeof s[k] !== "string") return `has a ${k} that is not a text`;
  const bad = [...refsIn(s.note), ...refsIn(s.note_moved)].find((x) => x.error);
  return bad ? `has a note with ${bad.raw}: ${bad.error}` : "";
}
const raw = (model) => (Array.isArray(model?.notebook?.sliders) ? model.notebook.sliders : []);
// The sliders that work, with their start; wrong or double ones are left out (checkSliders names them).
export function slidersOf(model) {
  const seen = new Set();
  return raw(model).slice(0, MAX_SLIDERS).filter((s) => !sliderProblem(s, model) && !seen.has(s.id) && seen.add(s.id)).map((s) => ({ ...s, start: startOf(model, s) }));
}
export function checkSliders(model) {
  const list = model?.notebook?.sliders;
  if (list === undefined) return [];
  if (!Array.isArray(list)) return ["notebook.sliders must be a list; it is ignored"];
  const seen = new Set(), errs = [];
  list.forEach((s, i) => { const p = i >= MAX_SLIDERS ? `is one too many (at most ${MAX_SLIDERS})` : sliderProblem(s, model) || (seen.has(s.id) ? `has the id '${s.id}' of another slider` : ""); if (p) errs.push(`notebook.sliders ${i + 1} ${p}; it is left out`); else seen.add(s.id); });
  return errs;
}
// A value on the slider: within its ends and on a step from min, without a tail like 0.30000000000000004.
export function snap(s, v) {
  const x = Number(v);
  if (v === null || v === "" || !Number.isFinite(x)) throw new Error(`${s.label}: give a number from ${s.min} to ${s.max}`);
  if (x === s.start) return x;
  const y = s.min + Math.round((Math.min(s.max, Math.max(s.min, x)) - s.min) / s.step) * s.step;
  return Number(Math.min(s.max, y).toFixed(10));
}
// The choices that differ from the start: {id: value}.
export const moved = (model, values) => Object.fromEntries(slidersOf(model).filter((s) => values?.[s.id] !== undefined && values[s.id] !== s.start).map((s) => [s.id, values[s.id]]));
// The model with the choices in it, for one calculation; the model itself does not change.
export function withChoices(model, values) {
  const data = { ...model.data };
  let steps = model.pipeline.steps;
  for (const s of slidersOf(model)) {
    const v = values?.[s.id];
    if (v === undefined || v === s.start) continue;
    if (s.param) { steps = steps.map((x) => (x.id === s.param.step ? { ...x, params: { ...x.params, [s.param.name]: v } } : x)); continue; }
    const d = data[s.cell.data], t = d.embedded, i = rowOf(t, s.cell.row), k = t.columns.map(colName).indexOf(s.cell.column);
    data[s.cell.data] = { ...d, embedded: { ...t, rows: t.rows.map((r, j) => (j === i ? r.map((x, q) => (q === k ? v : x)) : r)) } };
  }
  return { ...model, data, pipeline: { ...model.pipeline, steps } };
}
// The choices as text: "+1 hours"; a slider that goes both ways from 0 shows its sign.
export function shown(s, v) {
  const d = Math.max(0, ...[s.step, s.min].map((x) => (String(x).split(".")[1] ?? "").length)), t = Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: Math.max(d, 0) });
  return `${v < 0 ? "−" : v > 0 && s.start === 0 && s.min < 0 ? "+" : ""}${t}${s.unit ? `${/^[%°]/.test(s.unit) ? "" : " "}${s.unit}` : ""}`;
}

// The text of a slider at value v: what it is about, and once it is moved also what it becomes.
export const noteAt = (s, v) => [s.note, v !== s.start && s.note_moved].filter(Boolean).join(" ");
// The value as said to a screen reader: with the word that stands at that place.
export const said = (s, v) => [shown(s, v), v === s.start ? s.start_text : "", v === s.min ? s.min_text : "", v === s.max ? s.max_text : ""].filter(Boolean).join(", ");

// ------------------------------------------------------------ keeping a choice
// The choices as a variant per table and one scenario, as if made on the Data page (ADR-0032).
export function keepChoices(model, values, title) {
  const name = String(title ?? "").trim().replace(/\s+/g, " ").slice(0, 80), m = moved(model, values), list = slidersOf(model).filter((s) => s.id in m);
  if (!name) throw new Error("give the choice a name");
  if (!list.length) throw new Error("every slider is at its start; there is nothing to keep");
  if (list.some((s) => s.param)) throw new Error(`${list.find((s) => s.param).label} is a setting of a step; a variant keeps only numbers of a table. Change the setting in the pipeline instead`);
  const id = name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(?=\d)/, "v_").slice(0, 40) || "choice";
  const tables = [...new Set(list.map((s) => s.cell.data))], names = tables.map((t) => (tables.length > 1 ? `${id}_${t}` : id));
  if (model.scenarios?.[id] || names.some((n) => model.variants?.[n])) throw new Error(`there is already a variant or scenario '${id}'; choose another name`);
  const variants = { ...(model.variants ?? {}) };
  tables.forEach((t, k) => {
    const mine = list.filter((s) => s.cell.data === t);
    variants[names[k]] = { title: name, of: t, key: Object.keys(mine[0].cell.row), changes: mine.map((s) => ({ match: { ...s.cell.row }, column: s.cell.column, value: m[s.id], was: s.start })) };
  });
  model.variants = variants;
  model.scenarios = { ...(model.scenarios ?? {}), [id]: { title: name, variants: names } };
  return { scenario: id, title: name, variants: names, choices: m };
}

// ------------------------------------------------------------ changing the sliders
const FIELDS = ["id", "label", "cell", "param", "min", "max", "step", ...TEXTS];
const clean = (p) => Object.fromEntries(FIELDS.filter((k) => p[k] !== undefined && p[k] !== null && p[k] !== "").map((k) => [k, ["min", "max", "step"].includes(k) ? Number(p[k]) : ["cell", "param"].includes(k) ? p[k] : String(p[k]).trim()]));
export function addSlider(model, p = {}) {
  const list = raw(model), s = clean(p);
  if (list.length >= MAX_SLIDERS) throw new Error(`at most ${MAX_SLIDERS} sliders`);
  if (!s.id) { const base = String(s.label ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(?=\d)/, "s_").slice(0, 40) || "slider"; let id = base; for (let i = 2; list.some((x) => x?.id === id); i++) id = `${base}_${i}`; s.id = id; }
  if (list.some((x) => x?.id === s.id)) throw new Error(`there is already a slider '${s.id}'`);
  const bad = sliderProblem(s, model);
  if (bad) throw new Error(`this slider ${bad}`);
  model.notebook = { ...(model.notebook ?? {}), sliders: [...list, s] };
  return { slider: s.id, sliders: list.length + 1 };
}
const at = (model, id) => { const i = raw(model).findIndex((s) => s?.id === id); if (i < 0) throw new Error(`no slider '${id}'; there are ${raw(model).map((s) => s?.id).join(", ") || "none"}`); return i; };
export function editSlider(model, id, { to, ...p } = {}) {
  const list = raw(model), i = at(model, id), given = Object.fromEntries(Object.entries(p).filter(([k, v]) => FIELDS.includes(k) && k !== "id" && v !== undefined));
  const s = { ...list[i], ...clean(given) };
  for (const k of TEXTS) if (given[k] === "") delete s[k];
  if (given.cell) delete s.param; else if (given.param) delete s.cell;
  const bad = sliderProblem(s, model);
  if (bad) throw new Error(`this slider ${bad}`);
  list[i] = s;
  if (to != null && to !== "") { const k = Math.trunc(Number(to)) - 1; if (!(k >= 0 && k < list.length)) throw new Error(`to is a place from 1 to ${list.length}`); list.splice(i, 1); list.splice(k, 0, s); }
  return { slider: s.id, sliders: list.length };
}
export function deleteSlider(model, id) {
  const list = raw(model); list.splice(at(model, id), 1);
  if (!list.length) delete model.notebook.sliders;
  return { deleted: id, sliders: list.length };
}
// The numbers a slider can be bound to: [{label, value, cell | param}], small stored tables and numeric settings.
export function targets(model, stepLabel = (s) => s.title ?? s.id) {
  const out = [];
  for (const [data, d] of Object.entries(model.data ?? {})) {
    const t = d.source === undefined ? d.embedded : null;
    if (!t || t.rows.length > 60) continue;
    const cols = t.columns.map(colName), key = cols.find((c, k) => t.rows.every((r) => r[k] !== null) && new Set(t.rows.map((r) => String(r[k]))).size === t.rows.length);
    if (!key) continue;
    for (const r of t.rows) cols.forEach((c, k) => { if (c !== key && num(r[k])) out.push({ label: `${d.title || data}: ${r[cols.indexOf(key)]}, ${c}`, value: r[k], cell: { data, row: { [key]: r[cols.indexOf(key)] }, column: c } }); });
  }
  for (const s of model.pipeline?.steps ?? []) for (const [name, v] of Object.entries(s.params ?? {})) if (num(v)) out.push({ label: `Step ${stepLabel(s)}: ${name}`, value: v, param: { step: s.id, name } });
  return out.slice(0, 400);
}
