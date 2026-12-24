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
//   notebook.view   {open: true, hide: ["pipeline", "assistant", "run"]}
//   notebook.story  [{type: "text", text}, {type: "chart", step, scenarios?}]
//
// A text is Markdown and may hold figures of the last run, in a small fixed
// notation (nothing in it is ever run as code):
//
//   {{result.extra_work_needed_pct | year = 2050 | decimals 1 | unit %}}
//     step.column or step.output.column, then, in any order:
//     column = value       the row (a number, a text, first or last)
//     scenario name        the figure of a scenario; without it: the last run
//     decimals n, percent (x 100, with %), thousands (12,345), sign (+1.2), unit text
//
// A figure that is not there gives a neutral mark, never an old or an invented
// number. This module is pure (no DOM): the page, the exports and the tools use
// it, and the tests run it in Node.

export const HIDEABLE = ["pipeline", "assistant", "run"];
export const HIDE_TEXT = { pipeline: "the pipeline", assistant: "the assistant", run: "running the model" };
export const BLOCK_TYPES = ["text", "chart"];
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
  const r = { step: m[1], path: m[2].trim(), rows: [], scenario: "", decimals: null, percent: false, thousands: false, sign: false, unit: "" };
  for (const p of parts) {
    const eq = /^([^=]+?)\s*=\s*(.+)$/.exec(p);
    if (eq) { r.rows.push([eq[1].trim(), eq[2].trim()]); continue; }
    const [, word, rest] = /^(\S+)\s*(.*)$/.exec(p) ?? [null, "", ""];
    if (word === "decimals" && /^[0-6]$/.test(rest)) r.decimals = Number(rest);
    else if (["percent", "thousands", "sign"].includes(word) && !rest) r[word] = true;
    else if (word === "unit" && rest && rest.length <= 40) r.unit = rest;
    else if (word === "scenario" && rest) r.scenario = rest;
    else throw new Error(`“${p}” is not known; use column = value, scenario name, decimals 0-6, percent, thousands, sign or unit text`);
  }
  return r;
}
// Every reference of a text: [{raw, ref}] or [{raw, error}].
export function refsIn(text) {
  return [...String(text ?? "").matchAll(REF)].map(([raw, body]) => { try { return { raw, ref: parseRef(body) }; } catch (e) { return { raw, error: e.message }; } });
}

const columnsOf = (t) => t.columns?.map((c) => (typeof c === "string" ? c : c.name)) ?? t.schema?.map((f) => f.name) ?? [];
const outputsOf = (tables, step) => Object.keys(tables ?? {}).filter((k) => k.startsWith(`${step}.`));
// The table and the column a reference means: step.output.column when that output is there, else the step's only output or its output data.
function place(tables, { step, path }) {
  const keys = outputsOf(tables, step), dot = path.indexOf(".");
  if (dot > 0 && keys.includes(`${step}.${path.slice(0, dot)}`)) return { table: tables[`${step}.${path.slice(0, dot)}`], column: path.slice(dot + 1), key: `${step}.${path.slice(0, dot)}` };
  const key = keys.includes(`${step}.data`) ? `${step}.data` : keys[0];
  return key ? { table: tables[key], column: path, key } : null;
}
const same = (a, b) => a === b || (a !== null && a !== undefined && (String(a) === String(b) || (b !== "" && typeof a === "number" && Number(b) === a)));

// The number behind a reference. ctx.tables(scenario) gives the tables of the last run
// ({"step.output": {columns or schema, rows, num_rows}}) or null; ctx.year is the chosen year of the time bar.
export function valueOf(ref, ctx) {
  const tables = ctx?.tables?.(ref.scenario || "");
  if (!tables) return { ok: false, why: ref.scenario ? `scenario ${ref.scenario} has no result yet` : "the model has not run yet" };
  const at = place(tables, ref);
  if (!at) return { ok: false, why: `step ${ref.step} has no table in the last run` };
  const cols = columnsOf(at.table), k = cols.indexOf(at.column);
  if (k < 0) return { ok: false, why: `${at.key} has no column ${at.column}` };
  let rows = at.table.rows;
  for (const [c, v] of ref.rows) {
    const i = cols.indexOf(c);
    if (i < 0) return { ok: false, why: `${at.key} has no column ${c}` };
    if (v === "first" || v === "last") { const end = v === "first" ? rows[0] : rows.at(-1); rows = end ? rows.filter((r) => r[i] === end[i]) : []; }
    else rows = rows.filter((r) => same(r[i], v));
  }
  if (!rows.length) return { ok: false, why: `${at.key} has no row with ${ref.rows.map((x) => x.join(" = ")).join(", ") || "a value"}` };
  if (rows.length > 1) return { ok: false, why: `${at.key} has ${rows.length} rows here; name one with column = value` };
  const v = rows[0][k];
  if (v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v))) return { ok: false, why: `${at.key} has no value of ${at.column} there` };
  return { ok: true, value: v, where: `${at.key}, ${at.column}${ref.rows.length ? `, ${ref.rows.map((x) => x.join(" = ")).join(", ")}` : ""}${ref.scenario ? `, scenario ${ref.scenario}` : ""}` };
}
export function formatValue(v, ref = {}) {
  if (typeof v !== "number") return `${v}${ref.unit ? ` ${ref.unit}` : ""}`;
  const x = ref.percent ? v * 100 : v, whole = Number.isInteger(x);
  const max = ref.decimals ?? (whole ? 0 : 2);
  let s = Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: ref.decimals ?? 0, maximumFractionDigits: max, useGrouping: !!ref.thousands });
  const zero = !/[1-9]/.test(s);
  s = `${x < 0 && !zero ? "−" : ref.sign && !zero ? "+" : ""}${s}`;
  return `${s}${ref.percent ? "%" : ""}${ref.unit ? `${/^[%°]/.test(ref.unit) ? "" : " "}${ref.unit}` : ""}`;
}
// What a reference shows: {ok, text, where} or {ok: false, text: the mark, why}.
export function figure(x, ctx) {
  if (x.error) return { ok: false, text: MISSING, why: x.error };
  const v = valueOf(x.ref, ctx);
  return v.ok ? { ok: true, text: formatValue(v.value, x.ref), where: v.where } : { ok: false, text: MISSING, why: v.why };
}
// A text with its figures filled in, as plain text or Markdown (exports, reports, tools).
export function fillText(text, ctx) {
  return String(text ?? "").replace(REF, (raw, body) => { let x; try { x = { ref: parseRef(body) }; } catch (e) { x = { error: e.message }; } return figure(x, ctx).text; });
}
// The same as HTML: md is the Markdown renderer (which escapes everything); the figures go in after it, escaped as well.
export function fillHTML(text, ctx, md) {
  const found = [];
  const marked = String(text ?? "").replace(/[\uE000\uE001]/g, "").replace(REF, (raw, body) => { let x; try { x = { ref: parseRef(body) }; } catch (e) { x = { error: e.message }; } return `\uE000${found.push(figure(x, ctx)) - 1}\uE001`; });
  return md(marked).replace(/\uE000(\d+)\uE001/g, (_, i) => { const f = found[Number(i)]; return f.ok ? `<span class="fig" title="${esc(f.where)}">${esc(f.text)}</span>` : `<span class="fig none" title="${esc(f.why)}"><span aria-hidden="true">${esc(f.text)}</span><span class="sr-only">(no figure yet)</span></span>`; });
}
// The figures of a text that are not there: [{raw, why}].
export const missingIn = (text, ctx) => refsIn(text).map((x) => ({ raw: x.raw, ...figure(x, ctx) })).filter((x) => !x.ok).map(({ raw, why }) => ({ raw, why }));

// ------------------------------------------------------------ the story of a model
const blockProblem = (b, model) => {
  if (!isObj(b)) return "is not a block";
  if (!BLOCK_TYPES.includes(b.type)) return `has type “${b.type ?? ""}”; known are ${BLOCK_TYPES.join(", ")}`;
  if (b.type === "text" && (typeof b.text !== "string" || !b.text.trim())) return "is a text without text";
  if (b.type === "chart") {
    const s = (model.pipeline?.steps ?? []).find((x) => x.id === b.step);
    if (!s) return `shows step '${b.step ?? ""}', which is not in the pipeline`;
    if (!PICTURES.includes(s.module)) return `shows step '${b.step}', which draws no chart or map`;
  }
  return "";
};
export const PICTURES = ["viz.chart", "viz.map", "viz.distribution"];
const rawBlocks = (model) => (Array.isArray(model?.notebook?.story) ? model.notebook.story : []);
// The blocks that can be shown, with their place in the file (n from 1); wrong ones are left out (checkStory names them).
export const storyBlocks = (model) => rawBlocks(model).map((b, i) => ({ ...(isObj(b) ? b : {}), n: i + 1, bad: blockProblem(b, model) })).filter((b) => !b.bad).map(({ bad, ...b }) => b);
export const hasStory = (model) => storyBlocks(model).length > 0;
export function viewOf(model) {
  const v = isObj(model?.notebook?.view) ? model.notebook.view : {};
  return { open: v.open === true, hide: HIDEABLE.filter((h) => Array.isArray(v.hide) && v.hide.includes(h)) };
}
// Every text of the model that may hold references: [{where, text}].
export function storyTexts(model) {
  return storyBlocks(model).filter((b) => b.type === "text").map((b) => ({ where: `notebook.story ${b.n}`, text: b.text }));
}
// What is wrong, in words (SPEC-004 §3). What is wrong is ignored; the rest of the story shows.
export function checkStory(model) {
  const errs = [], nb = model?.notebook ?? {}, steps = new Set((model?.pipeline?.steps ?? []).map((s) => s.id));
  if (nb.view !== undefined) {
    if (!isObj(nb.view)) errs.push("notebook.view must be an object with open and hide; it is ignored");
    else {
      if (nb.view.open !== undefined && typeof nb.view.open !== "boolean") errs.push("notebook.view: open is true or false; it is ignored");
      if (nb.view.hide !== undefined && !Array.isArray(nb.view.hide)) errs.push(`notebook.view: hide is a list of ${HIDEABLE.join(", ")}; it is ignored`);
      for (const h of Array.isArray(nb.view.hide) ? nb.view.hide : []) if (!HIDEABLE.includes(h)) errs.push(`notebook.view: hide does not know “${h}” (${HIDEABLE.join(", ")}); it is ignored`);
    }
  }
  if (nb.story !== undefined) {
    if (!Array.isArray(nb.story)) errs.push("notebook.story must be a list of blocks; it is ignored");
    else nb.story.forEach((b, i) => { const p = blockProblem(b, model); if (p) errs.push(`notebook.story ${i + 1} ${p}; it is left out`); });
  }
  for (const { where, text } of storyTexts(model)) for (const x of refsIn(text)) {
    if (x.error) errs.push(`${where}: the figure ${x.raw} cannot be read: ${x.error}`);
    else if (!steps.has(x.ref.step)) errs.push(`${where}: the figure ${x.raw} names step '${x.ref.step}', which is not in the pipeline`);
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
const brief = (b) => (b.type === "text" ? { type: "text", text: b.text.length > 120 ? `${b.text.slice(0, 117)}…` : b.text } : { ...b });
function made(model, { type, text, step, scenarios }) {
  const t = type ?? (step ? "chart" : "text");
  const b = t === "text" ? { type: t, text: cleanText(text) } : { type: t, step: String(step ?? "") , ...(scenarios ? { scenarios: true } : {}) };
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
// open: the model opens in the notebook; hide: what a reader does not see.
export function setView(model, { open, hide } = {}) {
  const v = viewOf(model);
  if (open !== undefined) v.open = !!open;
  if (hide !== undefined) {
    const list = Array.isArray(hide) ? hide : String(hide).split(",").map((s) => s.trim()).filter(Boolean), odd = list.filter((h) => !HIDEABLE.includes(h));
    if (odd.length) throw new Error(`hide is a list of ${HIDEABLE.join(", ")}; not ${odd.join(", ")}`);
    v.hide = HIDEABLE.filter((h) => list.includes(h));
  }
  const kept = { ...(isObj(model.notebook?.view) ? model.notebook.view : {}) };
  delete kept.open; delete kept.hide;
  const next = { ...(v.open ? { open: true } : {}), ...(v.hide.length ? { hide: v.hide } : {}), ...kept };
  model.notebook = { ...(model.notebook ?? {}), view: next };
  if (!Object.keys(next).length) delete model.notebook.view;
  return v;
}
