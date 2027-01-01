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
// A notebook that reads as a story (ADR-0039, SPEC-004 §2g; owner, 2026-12-24).
//
//   notebook.view   {open: true, calculate: true, hide: ["pipeline", "assistant", "run"]}
//   notebook.story  [{type: "text", text}, {type: "chart", step, scenarios?}, {type: "questions"},
//                    {type: "calculation", notes: {step id: text}}]
//   notebook.questions  [{question, answer}]: written by the maker, shown without the assistant too
//
// A text is Markdown and may hold figures of the last run, in a small fixed
// notation (nothing in it is ever run as code):
//
//   {{result.extra_work_needed_pct | year = 2050 | decimals 1 | unit %}}
//     step.column or step.output.column, then, in any order:
//     column = value       the row (a number, a text, first or last, or chosen: the moment of the time bar, time.js)
//     scenario name        the figure of a scenario; without it: the last run
//     choices       the figure with the choices of the sliders now (sliders.js); else that of the last run
//     decimals n, percent (x 100, with %), thousands (12,345), sign (+1.2), unit text
//
// A figure that is not there gives a neutral mark, never an old or an invented
// number. This module is pure (no DOM): the page, the exports and the tools use
// it, and the tests run it in Node.

import { language } from "../locales/index.js";

import { mapBlockProblem, checkMap, allLayers, asLayers, asMarkers } from "./map-block.js";
import { waterBlockProblem, newWaterBlock, asPresets } from "./water.js";
import { typesWith } from "./step-info.js";
import { minutesOf, asMinutes } from "./auto-refresh.js";
export const HIDEABLE = ["pipeline", "assistant", "run"];
export const HIDE_TEXT = { pipeline: "the pipeline", assistant: "the assistant", run: "running the model" };
export const BLOCK_TYPES = ["text", "chart", "questions", "calculation", "sliders", "map", "water"];
export const MISSING = "…";
const MAX_TEXT = 20000;
const REF = /\{\{([^{}]{1,400})\}\}/g;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// ------------------------------------------------------------ figures in a text
// One reference: {step, path, rows: [[column, value]], scenario, decimals, percent, thousands, sign, unit}; throws on anything it does not know.
export function parseRef(text) {
  const [head, ...parts] = String(text).split("|").map((s) => s.trim());
  const m = /^([A-Za-z_][\w-]*)\.(.+)$/.exec(head);
  if (!m) throw new Error(`“${head}” is not step.column`);
  const r = { step: m[1], path: m[2].trim(), rows: [], scenario: "", choices: false, decimals: null, percent: false, thousands: false, sign: false, unit: "" };
  for (const p of parts) {
    const eq = /^([^=]+?)\s*=\s*(.+)$/.exec(p);
    if (eq) { r.rows.push([eq[1].trim(), eq[2].trim()]); continue; }
    const [, word, rest] = /^(\S+)\s*(.*)$/.exec(p) ?? [null, "", ""];
    if (word === "decimals" && /^[0-6]$/.test(rest)) r.decimals = Number(rest);
    else if (["percent", "thousands", "sign", "choices"].includes(word) && !rest) r[word] = true;
    else if (word === "unit" && rest && rest.length <= 40) r.unit = rest;
    else if (word === "scenario" && rest) r.scenario = rest;
    else throw new Error(`“${p}” is not known; use column = value, scenario name, choices, decimals 0-6, percent, thousands, sign or unit text`);
  }
  if (r.choices && r.scenario) throw new Error("scenario and choices do not go together");
  return r;
}
// Every reference of a text: [{raw, ref}] or [{raw, error}].
export function refsIn(text) {
  return [...String(text ?? "").matchAll(REF)].map(([raw, body]) => { try { return { raw, ref: parseRef(body) }; } catch (e) { return { raw, error: e.message }; } });
}

export const columnsOf = (t) => t.columns?.map((c) => (typeof c === "string" ? c : c.name)) ?? t.schema?.map((f) => f.name) ?? [];
const outputsOf = (tables, step) => Object.keys(tables ?? {}).filter((k) => k.startsWith(`${step}.`));
// The table and the column a reference means: step.output.column when that output is there, else the step's only output or its output data.
export function place(tables, { step, path }) {
  const keys = outputsOf(tables, step), dot = path.indexOf(".");
  if (dot > 0 && keys.includes(`${step}.${path.slice(0, dot)}`)) return { table: tables[`${step}.${path.slice(0, dot)}`], column: path.slice(dot + 1), key: `${step}.${path.slice(0, dot)}` };
  const key = keys.includes(`${step}.data`) ? `${step}.data` : keys[0];
  return key ? { table: tables[key], column: path, key } : null;
}
// Whether the time bar goes over this column; notebook.time.column can name the output too (output.column), as a reference can.
export const timedBy = (t, column) => !!t && !!column && (t.column === column || String(t.column).endsWith(`.${column}`));
const same = (a, b) => a === b || (a !== null && a !== undefined && (String(a) === String(b) || (b !== "" && typeof a === "number" && Number(b) === a)));

// The number behind a reference. ctx.tables(scenario) gives the tables of the last run
// ({"step.output": {columns or schema, rows, num_rows}}) or null; ctx.year is the chosen year of the time bar.
export function valueOf(ref, ctx) {
  const tables = ctx?.tables?.(ref.scenario || "", ref.choices);
  if (!tables) return { ok: false, why: ref.scenario ? `scenario ${ref.scenario} has no result yet` : "the model has not run yet" };
  const at = place(tables, ref);
  if (!at) return { ok: false, why: `step ${ref.step} has no table in the last run` };
  const cols = columnsOf(at.table), k = cols.indexOf(at.column);
  if (k < 0) return { ok: false, why: `${at.key} has no column ${at.column}` };
  let rows = at.table.rows;
  for (const [c, w] of ref.rows) {
    const i = cols.indexOf(c), v = w === "chosen" ? ctx.chosen?.(c) ?? null : w;
    if (v === null) return { ok: false, why: `the notebook has no time bar over ${c}` };
    if (i < 0) return { ok: false, why: `${at.key} has no column ${c}` };
    if (v === "first" || v === "last") { const end = v === "first" ? rows[0] : rows.at(-1); rows = end ? rows.filter((r) => r[i] === end[i]) : []; }
    else rows = rows.filter((r) => same(r[i], v));
  }
  if (!rows.length) return { ok: false, why: `${at.key} has no row with ${ref.rows.map((x) => x.join(" = ")).join(", ") || "a value"}` };
  if (rows.length > 1) return { ok: false, why: `${at.key} has ${rows.length} rows here; name one with column = value` };
  const v = rows[0][k];
  if (v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v))) return { ok: false, why: `${at.key} has no value of ${at.column} there` };
  return { ok: true, value: v, where: `${at.key}, ${at.column}${ref.rows.length ? `, ${ref.rows.map(([c, w]) => `${c} = ${w === "chosen" ? ctx.chosen(c) : w}`).join(", ")}` : ""}${ref.scenario ? `, scenario ${ref.scenario}` : ""}` };
}
// lang: the language of the story (a pack of locales/), so a Dutch story has 6,0% and 1.234.
export function formatValue(v, ref = {}, lang = "en") {
  if (typeof v !== "number") return `${v}${ref.unit ? ` ${ref.unit}` : ""}`;
  const x = ref.percent ? v * 100 : v, whole = Number.isInteger(x);
  const max = ref.decimals ?? (whole ? 0 : 2);
  let s = Math.abs(x).toLocaleString(lang === "en" ? "en-US" : lang, { minimumFractionDigits: ref.decimals ?? 0, maximumFractionDigits: max, useGrouping: !!ref.thousands });
  const zero = !/[1-9]/.test(s);
  s = `${x < 0 && !zero ? "−" : ref.sign && !zero ? "+" : ""}${s}`;
  return `${s}${ref.percent ? "%" : ""}${ref.unit ? `${/^[%°]/.test(ref.unit) ? "" : " "}${ref.unit}` : ""}`;
}
// What a reference shows: {ok, text, where} or {ok: false, text: the mark, why}.
export function figure(x, ctx) {
  if (x.error) return { ok: false, text: MISSING, why: x.error };
  const v = valueOf(x.ref, ctx);
  return v.ok ? { ok: true, text: formatValue(v.value, x.ref, ctx.lang), where: v.where, mine: x.ref.choices } : { ok: false, text: MISSING, why: v.why };
}
// A text with its figures filled in, as plain text or Markdown (exports, reports, tools).
export function fillText(text, ctx) {
  return String(text ?? "").replace(REF, (raw, body) => { let x; try { x = { ref: parseRef(body) }; } catch (e) { x = { error: e.message }; } return figure(x, ctx).text; });
}
// The same as HTML: md is the Markdown renderer (which escapes everything); the figures go in after it, escaped as well.
export function fillHTML(text, ctx, md) {
  const found = [];
  const marked = String(text ?? "").replace(/[\uE000\uE001]/g, "").replace(REF, (raw, body) => { let x; try { x = { ref: parseRef(body) }; } catch (e) { x = { error: e.message }; } return `\uE000${found.push(figure(x, ctx)) - 1}\uE001`; });
  return md(marked).replace(/\uE000(\d+)\uE001/g, (_, i) => { const f = found[Number(i)]; return f.ok ? `<span class="fig${f.mine ? " mine" : ""}" title="${esc(f.where)}${f.mine ? ", with your choices" : ""}">${esc(f.text)}</span>` : `<span class="fig none" title="${esc(f.why)}"><span aria-hidden="true">${esc(f.text)}</span><span class="sr-only">(no figure yet)</span></span>`; });
}
// The figures of a text that are not there: [{raw, why}].
export const missingIn = (text, ctx) => refsIn(text).map((x) => ({ raw: x.raw, ...figure(x, ctx) })).filter((x) => !x.ok).map(({ raw, why }) => ({ raw, why }));

// ------------------------------------------------------------ a run saved with the model
// A model file can hold the run its maker saw ("Save notebook into the model as base"). Until the model
// has run here, the story shows the figures of that run, and says so (owner, 2026-12-28).
const cellSame = (a, b) => a.n === b.n && a.fingerprint === b.fingerprint;
const isModelRun = (c) => c?.kind === "run" && c.pipeline === "model" && !c.question;
// What the data of a model is, without what the app learned about it (columns, versions), as a short text.
export function dataMark(model) {
  const text = JSON.stringify(Object.entries(model?.data ?? {}).map(([name, d]) => [name, ...["embedded", "source", "cbs", "sdmx", "url", "path"].map((k) => d?.[k] ?? null)]));
  let a = 5381, b = 52711;
  for (let i = 0; i < text.length; i++) { const x = text.charCodeAt(i); a = ((a * 33) ^ x) >>> 0; b = ((b * 31) ^ x) >>> 0; }
  return `${text.length}-${a.toString(36)}${b.toString(36)}`;
}
// The cells to save in the model: the newest, always with the newest run that worked. current: the run on show now, which gets the mark of its data.
export function cellsToSave(cells, model, current = null, max = 20) {
  const run = cells.find((c) => isModelRun(c) && !c.errors), at = cells.indexOf(run);
  const list = at >= max ? [...cells.slice(0, max - 1), run] : cells.slice(0, max);
  return list.map((c) => (isModelRun(c) ? { ...c, data_mark: current && cellSame(c, current) ? dataMark(model) : c.data_mark ?? "unknown" } : c));
}
// The saved run whose figures are still those of this model, or null: the newest run, from the file, that worked,
// with the same steps and the same data. A file from before the mark has no data_mark; there the steps decide.
export function savedRun(model, cells, steps) {
  const c = (cells ?? []).find(isModelRun);
  if (!c || c.errors || !(model?.notebook?.cells ?? []).some((x) => isModelRun(x) && cellSame(x, c))) return null;
  let was = null;
  try { was = (typeof c.wf === "string" ? JSON.parse(c.wf) : c.wf)?.steps ?? null; } catch { /* no pipeline kept with it */ }
  if (!was || JSON.stringify(was) !== JSON.stringify(steps) || (c.data_mark !== undefined && c.data_mark !== dataMark(model))) return null;
  // A cell keeps at most 200 rows of a table. A longer one is left out: a figure in it could be another than that of the run.
  const tables = Object.fromEntries(Object.entries(c.tables ?? {}).filter(([, t]) => Array.isArray(t.rows) && (t.num_rows ?? Infinity) <= t.rows.length).map(([k, t]) => [k, { ...t, schema: t.schema ?? t.columns.map((name) => ({ name })) }]));
  return { res: { tables, fingerprint: c.fingerprint }, cell: c, saved: true };
}

// ------------------------------------------------------------ the story of a model
const blockProblem = (b, model) => {
  if (!isObj(b)) return "is not a block";
  if (!BLOCK_TYPES.includes(b.type)) return `has type “${b.type ?? ""}”; known are ${BLOCK_TYPES.join(", ")}`;
  if (b.type === "text" && (typeof b.text !== "string" || !b.text.trim())) return "is a text without text";
  if (b.type === "chart") {
    const s = (model.pipeline?.steps ?? []).find((x) => x.id === b.step);
    if (!s) return `shows step '${b.step ?? ""}', which is not in the pipeline`;
    if (!PICTURES.includes(s.module)) return `shows step '${b.step}', which draws no chart, map or board`;
    if (b.hide_when_empty !== undefined && typeof b.hide_when_empty !== "boolean") return "is a chart whose hide_when_empty is not true or false";
  }
  if (b.type === "map") return mapBlockProblem(b, model);
  if (b.type === "water") return waterBlockProblem(b, model);
  if (b.type === "calculation" && b.notes !== undefined && !isObj(b.notes)) return "is a calculation whose notes are not {step id: text}";
  return "";
};
export const PICTURES = typesWith("picture");
const rawBlocks = (model) => (Array.isArray(model?.notebook?.story) ? model.notebook.story : []);
// The blocks that can be shown, with their place in the file (n from 1); wrong ones are left out (checkStory names them).
export const storyBlocks = (model) => rawBlocks(model).map((b, i) => ({ ...(isObj(b) ? b : {}), n: i + 1, bad: blockProblem(b, model) })).filter((b) => !b.bad).map(({ bad, ...b }) => b);
// The language the story is written in: the one with the most common words in its texts and questions.
export const storyLanguage = (model) => language([...storyBlocks(model).map((b) => b.text), ...questionsOf(model).flatMap((q) => [q.question, q.answer])].filter((x) => typeof x === "string").join("\n")).id;
export const hasStory = (model) => storyBlocks(model).length > 0;
export function viewOf(model) {
  const v = isObj(model?.notebook?.view) ? model.notebook.view : {};
  return { open: v.open === true, calculate: v.calculate === true, refresh: minutesOf(v.refresh), dashboard: v.dashboard === true, ask: v.ask === true, hide: HIDEABLE.filter((h) => Array.isArray(v.hide) && v.hide.includes(h)) };
}
// ------------------------------------------------------------ calculate when the story opens
// The step types that may run without a click on a model of someone else (owner, 2026-12-24).
// Each one is a standard module of the app that only reads and writes tables in memory: no
// Python, SQL or script from the file, no address, no file, no map or package from elsewhere.
// data.compute parses its expression and interprets it itself: columns, operators and a fixed
// list of functions, no eval, no attributes, no imports. A new type is added here only after
// its code was read for this.
export const CALC_ALONE = typesWith("calculates_by_itself"); // 2026-12-30: read for this. A comparison only runs an earlier step of this list again. A map only fetches its boundaries from the app itself
const READS_A_SOURCE = typesWith("reads_a_source");
const ADDRESS = /^(path|paths|url|urls|href|file|files|source|code|sql|query|script)$/i;
// Why this model may not calculate by itself, or null. Read from the pipeline, the data and the
// variants themselves; nothing the file says about its own safety counts.
// allows(address): a story with a map may read its data and use SQL too, when the person who looks
// allowed every host it reads (owner, 2026-12-29). SQL runs in a database in memory, without access
// to the network or to files (data_sql.py). Without allows, as on another website, it may not.
export function calcRefusal(model, allows = null) {
  const steps = model?.pipeline?.steps ?? [], data = model?.data ?? {};
  if (!steps.length) return "the model has no steps";
  if (model.pipeline.refs !== undefined) return "the pipeline names files or addresses";
  const live = (n) => !isObj(data[n]) || !isObj(data[n].embedded) || data[n].source !== undefined;
  const map = !!allows && storyBlocks(model).some((b) => b.type === "map");
  // A model that refreshes itself reads its sources again, so it may read them when it opens under the same
  // condition as a map: the person who looks allowed every host (owner, 2027-01-01).
  const fresh = !!allows && viewOf(model).refresh > 0;
  for (const s of steps) {
    if (((map && s.module === "io.csv_source" && Object.keys(s.params ?? {}).join() === "data") || (fresh && READS_A_SOURCE.includes(s.module) && !Object.keys(s.params ?? {}).some((k) => ADDRESS.test(k)))) && live(s.params?.data)) {
      const url = data[s.params.data]?.source;
      if (typeof url !== "string" || !/^https:\/\//.test(url)) return `the data '${s.params.data}' have no https address`;
      if (!allows(url)) return `the source of '${s.params.data}' is not allowed in this browser yet`;
      continue;
    }
    if ((map || fresh) && s.module === "data.sql" && Object.keys(s.params ?? {}).every((k) => ["query", "aliases"].includes(k))) continue;
    if (!CALC_ALONE.includes(s.module)) return `step '${s.id}' (${s.module}) is not a type that may start by itself`;
    const p = isObj(s.params) ? s.params : {}, odd = Object.keys(p).find((k) => ADDRESS.test(k));
    if (odd) return `step '${s.id}' has the setting '${odd}'`;
    if (p.data !== undefined && (typeof p.data !== "string" || live(p.data))) return `the data '${p.data}' are not stored in the model`;
  }
  // A scenario only changes cells of stored tables; anything else in it is not run unasked.
  for (const [n, v] of Object.entries(model.variants ?? {})) {
    if (!isObj(v) || live(v.of)) return `variant '${n}' changes data that are not stored in the model`;
    if (["steps", "pipeline", "params", "module", "code", "source"].some((k) => v[k] !== undefined)) return `variant '${n}' changes more than the cells of a table`;
  }
  for (const [n, c] of Object.entries(model.scenarios ?? {})) {
    if (!isObj(c) || ["steps", "pipeline", "params", "module", "code", "source", "data"].some((k) => c[k] !== undefined)) return `scenario '${n}' changes more than the cells of a table`;
  }
  return null;
}
// Every text of the model that may hold references: [{where, text}].
export function storyTexts(model) {
  return [...storyBlocks(model).flatMap((b) => (b.type === "text" || (b.type === "sliders" && typeof b.text === "string") ? [{ where: `notebook.story ${b.n}`, text: b.text }]
    : b.type === "calculation" ? Object.entries(b.notes ?? {}).filter(([, t]) => typeof t === "string").map(([id, t]) => ({ where: `notebook.story ${b.n}, step ${id}`, text: t })) : [])),
  ...questionsOf(model).map((q) => ({ where: `notebook.questions ${q.n}`, text: q.answer })),
  ...(Array.isArray(model?.notebook?.sliders) ? model.notebook.sliders : []).flatMap((s) => [s?.note, s?.note_moved].filter((t) => typeof t === "string").map((text) => ({ where: `notebook.sliders ${s.id}`, text })))];
}
// ------------------------------------------------------------ prewritten questions
const goodQuestion = (q) => isObj(q) && ["question", "answer"].every((k) => typeof q[k] === "string" && q[k].trim());
export const questionsOf = (model) => (Array.isArray(model?.notebook?.questions) ? model.notebook.questions : []).map((q, i) => ({ q, n: i + 1 })).filter(({ q }) => goodQuestion(q)).map(({ q, n }) => ({ n, question: q.question, answer: q.answer }));
const plain = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// The prewritten question a person typed or clicked (case, accents and punctuation aside), or null.
export const findQuestion = (model, text) => { const t = plain(text); return (t && questionsOf(model).find((q) => plain(q.question) === t)) || null; };
const qBrief = (q, n, count) => ({ n, questions: count, question: q.question, answer: q.answer.length > 160 ? `${q.answer.slice(0, 157)}…` : q.answer });
function qAt(model, n) {
  const list = Array.isArray(model.notebook?.questions) ? model.notebook.questions : [];
  if (!list[Number(n) - 1]) throw new Error(`no question ${n}; there are ${list.length} question(s)`);
  return { list, i: Number(n) - 1 };
}
export function addQuestion(model, { question, answer } = {}) {
  const q = { question: cleanText(question).replace(/\s+/g, " ").slice(0, 300), answer: cleanText(answer) };
  if (!goodQuestion(q)) throw new Error("a question needs its question and its answer");
  if (findQuestion(model, q.question)) throw new Error("this question is there already; change it with edit_question");
  const list = Array.isArray(model.notebook?.questions) ? model.notebook.questions : [];
  list.push(q);
  model.notebook = { ...(model.notebook ?? {}), questions: list };
  return qBrief(q, list.length, list.length);
}
export function editQuestion(model, n, { question, answer, to } = {}) {
  const { list, i } = qAt(model, n);
  const q = { ...list[i], ...(question !== undefined ? { question: cleanText(question).replace(/\s+/g, " ").slice(0, 300) } : {}), ...(answer !== undefined ? { answer: cleanText(answer) } : {}) };
  if (!goodQuestion(q)) throw new Error("a question needs its question and its answer; remove it with delete_question");
  list[i] = q;
  let k = i;
  if (to != null && to !== "") {
    k = Math.trunc(Number(to)) - 1;
    if (!(k >= 0 && k < list.length)) throw new Error(`to is a question number from 1 to ${list.length}`);
    list.splice(i, 1); list.splice(k, 0, q);
  }
  return qBrief(q, k + 1, list.length);
}
export function deleteQuestion(model, n) {
  const { list, i } = qAt(model, n), [gone] = list.splice(i, 1);
  if (!list.length) delete model.notebook.questions;
  return { deleted: gone.question ?? "", questions: list.length };
}
// ------------------------------------------------------------ how it is calculated
// The notes of the maker per step, over all calculation blocks: {step id: text}.
export const notesOf = (model) => Object.assign({}, ...storyBlocks(model).filter((b) => b.type === "calculation").map((b) => Object.fromEntries(Object.entries(b.notes ?? {}).filter(([, t]) => typeof t === "string" && t.trim()))));
// Sets the note of a step ("" removes it); a story without a calculation block gets one.
export function setNote(model, step, text) {
  if (!(model.pipeline?.steps ?? []).some((s) => s.id === step)) throw new Error(`no step '${step}' in the pipeline`);
  const t = cleanText(text), n = storyBlocks(model).find((b) => b.type === "calculation")?.n;
  if (!n) { if (!t) return { step, note: "" }; addStoryBlock(model, { type: "calculation" }); return setNote(model, step, t); }
  const b = rawBlocks(model)[n - 1], notes = { ...(b.notes ?? {}) };
  if (t) notes[step] = t; else delete notes[step];
  if (Object.keys(notes).length) b.notes = notes; else delete b.notes;
  return { step, note: t };
}
// What is wrong, in words (SPEC-004 §3). What is wrong is ignored; the rest of the story shows.
export function checkStory(model) {
  const errs = [], nb = model?.notebook ?? {}, steps = new Set((model?.pipeline?.steps ?? []).map((s) => s.id));
  if (nb.view !== undefined) {
    if (!isObj(nb.view)) errs.push("notebook.view must be an object with open, calculate and hide; it is ignored");
    else {
      if (nb.view.open !== undefined && typeof nb.view.open !== "boolean") errs.push("notebook.view: open is true or false; it is ignored");
      if (nb.view.calculate !== undefined && typeof nb.view.calculate !== "boolean") errs.push("notebook.view: calculate is true or false; it is ignored");
      if (nb.view.calculate === true && calcRefusal(model, () => true)) errs.push(`notebook.view: calculate does nothing, because ${calcRefusal(model, () => true)}; the reader starts the calculation`);
      if (nb.view.refresh !== undefined && !minutesOf(nb.view.refresh)) errs.push("notebook.view: refresh is a whole number of minutes from 1 to 1440; it is ignored");
      if (nb.view.dashboard !== undefined && typeof nb.view.dashboard !== "boolean") errs.push("notebook.view: dashboard is true or false; it is ignored");
      if (nb.view.ask !== undefined && typeof nb.view.ask !== "boolean") errs.push("notebook.view: ask is true or false; it is ignored");
      if (nb.view.hide !== undefined && !Array.isArray(nb.view.hide)) errs.push(`notebook.view: hide is a list of ${HIDEABLE.join(", ")}; it is ignored`);
      for (const h of Array.isArray(nb.view.hide) ? nb.view.hide : []) if (!HIDEABLE.includes(h)) errs.push(`notebook.view: hide does not know “${h}” (${HIDEABLE.join(", ")}); it is ignored`);
    }
  }
  if (nb.story !== undefined) {
    if (!Array.isArray(nb.story)) errs.push("notebook.story must be a list of blocks; it is ignored");
    else nb.story.forEach((b, i) => { const p = blockProblem(b, model); if (p) errs.push(`notebook.story ${i + 1} ${p}; it is left out`); });
  }
  if (nb.questions !== undefined) {
    if (!Array.isArray(nb.questions)) errs.push("notebook.questions must be a list of {question, answer}; it is ignored");
    else nb.questions.forEach((q, i) => { if (!goodQuestion(q)) errs.push(`notebook.questions ${i + 1} needs a question and an answer; it is left out`); });
  }
  for (const b of storyBlocks(model)) if (b.type === "sliders" && b.text !== undefined && typeof b.text !== "string") errs.push(`notebook.story ${b.n}: the result below the sliders is not a text; it is ignored`);
  for (const b of storyBlocks(model)) for (const [id, t] of Object.entries((b.type === "calculation" && b.notes) || {})) {
    if (!steps.has(id)) errs.push(`notebook.story ${b.n} explains step '${id}', which is not in the pipeline; it is left out`);
    else if (typeof t !== "string") errs.push(`notebook.story ${b.n}: the explanation of step '${id}' is not a text; it is left out`);
  }
  if (storyBlocks(model).filter((b) => b.type === "map").length > 1) errs.push("notebook.story has more than one map; only the first is shown");
  if (storyBlocks(model).filter((b) => b.type === "water").length > 1) errs.push("notebook.story has more than one water film; only the first is shown");
  errs.push(...checkMap(model));
  for (const { where, text } of storyTexts(model)) for (const x of refsIn(text)) {
    if (x.error) errs.push(`${where}: the figure ${x.raw} cannot be read: ${x.error}`);
    else if (!steps.has(x.ref.step)) errs.push(`${where}: the figure ${x.raw} names step '${x.ref.step}', which is not in the pipeline`);
    else if (x.ref.rows.some(([c, v]) => v === "chosen" && !timedBy(nb.time, c))) errs.push(`${where}: the figure ${x.raw} asks for the chosen moment, but the notebook has no time bar over that column`);
    else if (x.ref.scenario && !model.scenarios?.[x.ref.scenario]) errs.push(`${where}: the figure ${x.raw} names scenario '${x.ref.scenario}', which is not in the model`);
  }
  return errs;
}
// The tables of scenarios the story needs, as "step.output" chosen from what a run gave: they are kept with the run.
export function scenarioFigures(model, name, tables) {
  const out = {};
  for (const { text } of storyTexts(model)) for (const x of refsIn(text)) {
    if (x.error || x.ref.scenario !== name) continue;
    const at = place(tables, x.ref);
    if (at) out[at.key] = { columns: columnsOf(at.table), rows: at.table.rows.slice(0, 200), num_rows: at.table.num_rows ?? at.table.rows.length };
  }
  return out;
}

// ------------------------------------------------------------ changing it
const cleanText = (v) => String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, MAX_TEXT);
const brief = (b) => (b.type === "text" ? { type: "text", starts_with: b.text.length > 120 ? `${b.text.slice(0, 117)}…` : b.text } : { ...b });
function made(model, { type, text, step, scenarios, notes, hide_when_empty, layers, markers, outline, landscape, presets }) {
  const t = type || (step ? "chart" : "text");
  if (t === "map") {
    const b = { type: t, layers: layers === undefined || layers === null ? allLayers(model) : asLayers(layers, model), ...(asMarkers(markers).length ? { markers: asMarkers(markers) } : {}), ...(outline ? { outline } : {}) }, p = blockProblem(b, model);
    if (p) throw new Error(`this block ${p}`);
    return b;
  }
  if (t === "water") {
    const list = presets === undefined || presets === null ? [] : asPresets(presets), b = newWaterBlock(model, { step, landscape, presets: list.length ? list : undefined }), p = blockProblem(b, model);
    if (p) throw new Error(`this block ${p}`);
    return b;
  }
  const b = t === "text" ? { type: t, text: cleanText(text) } : t === "chart" ? { type: t, step: String(step ?? ""), ...(scenarios ? { scenarios: true } : {}), ...(hide_when_empty ? { hide_when_empty: true } : {}) } : { type: t, ...(t === "calculation" && isObj(notes) ? { notes } : {}), ...(t === "sliders" && String(text ?? "").trim() ? { text: cleanText(text) } : {}) };
  const p = blockProblem(b, model);
  if (p) throw new Error(`this block ${p}`);
  return b;
}
function at(model, n) {
  const list = rawBlocks(model), i = Number(n) - 1;
  if (!list[i]) throw new Error(`no story block ${n}; the story has ${list.length} block(s)`);
  return i;
}
// Adds a block after block `after` (0: at the start; left out: at the end). A model without a story gets one.
export function addStoryBlock(model, { after, ...p } = {}) {
  const b = made(model, p);
  if (b.type === "map" && storyBlocks(model).some((x) => x.type === "map")) throw new Error("the story has a map already; edit_story_block changes it");
  if (b.type === "water" && storyBlocks(model).some((x) => x.type === "water")) throw new Error("the story has a water film already; edit_story_block changes it");
  const list = rawBlocks(model), pos = after == null || after === "" ? list.length : Math.trunc(Number(after));
  if (!(pos >= 0 && pos <= list.length)) throw new Error(`after is a block number from 0 to ${list.length}`);
  list.splice(pos, 0, b);
  model.notebook = { ...(model.notebook ?? {}), story: list };
  return { n: pos + 1, blocks: list.length, ...brief(b) };
}
export function editStoryBlock(model, n, { to, ...p } = {}) {
  const i = at(model, n), list = rawBlocks(model);
  const given = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));
  if (Object.keys(given).length) list[i] = made(model, { ...list[i], ...given });
  let k = i;
  if (to != null && to !== "") {
    k = Math.trunc(Number(to)) - 1;
    if (!(k >= 0 && k < list.length)) throw new Error(`to is a block number from 1 to ${list.length}`);
    const [b] = list.splice(i, 1);
    list.splice(k, 0, b);
  }
  return { n: k + 1, blocks: list.length, ...brief(list[k]) };
}
export function deleteStoryBlock(model, n) {
  const i = at(model, n), [gone] = rawBlocks(model).splice(i, 1), left = rawBlocks(model).length;
  if (!left) delete model.notebook.story;
  return { deleted: brief(gone), blocks: left };
}
// The texts of a dashboard: of a text block its headings and the paragraphs that hold a figure, without the
// title of the story (the bar has it). "" when the block has no figure: then it stays in the story only.
export function dashText(text) {
  const parts = String(text ?? "").split(/\n\s*\n/), keep = parts.map((p) => refsIn(p).length > 0);
  if (!keep.includes(true)) return "";
  return parts.filter((p, i) => keep[i] || (/^#{2,6} [^\n]*$/.test(p.trim()) && keep[i + 1])).map((p) => p.replace(/^# /, "### ")).join("\n\n");
}
// A short text with a figure stands as a tile with the bold figure large.
export const isTile = (text) => { const t = dashText(text); return !!t && t.replace(/\{\{[^}]*\}\}/g, "00").length <= 180; };
// A model without a story gets one with the picture of every step that draws one, so that it has a dashboard.
export function startDashboard(model) {
  if (hasStory(model)) return 0;
  const steps = (model.pipeline?.steps ?? []).filter((s) => PICTURES.includes(s.module));
  if (!steps.length) throw new Error("a dashboard shows the charts, maps and boards of the pipeline and the figures in the story; this model has none yet. Add a chart step first");
  for (const s of steps) addStoryBlock(model, { type: "chart", step: s.id });
  return steps.length;
}
// refresh: every so many minutes the sources are read again and the model calculates (0: never); dashboard: it opens as a dashboard;
// ask: the question field of the assistant stands on the dashboard.
// open: the model opens in the notebook; calculate: the story calculates when it opens; hide: what a reader does not see.
export function setView(model, { open, calculate, hide, refresh, dashboard, ask } = {}) {
  const v = viewOf(model), was = v.refresh;
  if (refresh !== undefined) v.refresh = asMinutes(refresh);
  if (calculate !== undefined) {
    const no = calculate ? calcRefusal(withRefresh(model, v.refresh), () => true) : null; // the hosts are asked of the reader
    if (no) throw new Error(`this model cannot calculate when it opens: ${no}`);
    v.calculate = !!calculate;
  } else if (v.calculate && was && !v.refresh && calcRefusal(withRefresh(model, 0), () => true)) v.calculate = false; // it could only because it refreshed
  if (dashboard !== undefined) v.dashboard = !!dashboard;
  if (ask !== undefined) v.ask = !!ask;
  if (open !== undefined) v.open = !!open;
  if (hide !== undefined) {
    const list = Array.isArray(hide) ? hide : String(hide).split(",").map((s) => s.trim()).filter(Boolean), odd = list.filter((h) => !HIDEABLE.includes(h));
    if (odd.length) throw new Error(`hide is a list of ${HIDEABLE.join(", ")}; not ${odd.join(", ")}`);
    v.hide = HIDEABLE.filter((h) => list.includes(h));
  }
  const kept = { ...(isObj(model.notebook?.view) ? model.notebook.view : {}) };
  delete kept.open; delete kept.calculate; delete kept.hide; delete kept.refresh; delete kept.dashboard; delete kept.ask;
  const next = { ...(v.open ? { open: true } : {}), ...(v.calculate ? { calculate: true } : {}), ...(v.refresh ? { refresh: v.refresh } : {}), ...(v.dashboard ? { dashboard: true } : {}), ...(v.ask ? { ask: true } : {}), ...(v.hide.length ? { hide: v.hide } : {}), ...kept };
  model.notebook = { ...(model.notebook ?? {}), view: next };
  if (!Object.keys(next).length) delete model.notebook.view;
  return v;
}
// The model with another refresh setting, to ask calcRefusal about it before it is set.
export const withRefresh = (model, refresh) => ({ ...model, notebook: { ...(model.notebook ?? {}), view: { ...(isObj(model.notebook?.view) ? model.notebook.view : {}), refresh } } });
