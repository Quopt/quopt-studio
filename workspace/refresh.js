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
// New figures for a table stored in the model file (ADR-0042, SPEC-004 §2b; owner, 2026-12-24).
//
//   data.<name>.refresh     {data: {name: source entry}, steps: [...]}
//     data    the sources the table was made from, as in the `data` of a model
//     steps   how it was made from them: one reader, or a recipe; the last step gives the table
//   data.<name>.retrieved   the date its figures were retrieved (yyyy-mm-dd)
//
// Only a maker asks for new figures, never the app by itself. What changes is shown first; the table
// is replaced after a yes. This module is pure (no DOM, no network); the page is refresh-ui.js.

import { checkModel, findRow } from "./model-file.js";

export const READERS = ["io.csv_source", "io.parquet_source", "io.json_source", "io.odata_source", "io.sdmx_source", "io.excel_source", "io.stat_file_source"];
// What a recipe may hold: standard steps that read a source or work on tables. No Python, SQL or script.
export const RECIPE_STEPS = [...READERS, "io.embedded_source", "data.compute", "data.filter", "data.select", "data.sort", "data.join", "data.pivot", "data.unpivot", "data.head", "data.top_n",
  "data.distinct", "data.missing", "data.recode", "data.stack", "data.bin", "data.window", "stats.aggregate", "harm.reference_period"];
const ADDRESS = /^(path|paths|url|urls|href|file|files|source|code|sql|query|script|table)$/i;
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function problem(r) {
  if (!isObj(r) || !isObj(r.data) || !Array.isArray(r.steps) || !r.steps.length) return "needs data and steps";
  if (r.steps.length > 40) return "has more than 40 steps";
  const list = Object.values(r.data);
  if (!list.some((d) => typeof d?.source === "string")) return "names no source";
  if (list.some((d) => /^upload:/.test(String(d?.source ?? "")))) return "names a file on a computer";
  for (const s of r.steps) {
    if (!RECIPE_STEPS.includes(s?.module)) return `holds a step (${s?.module ?? "without a type"}) that a recipe may not use`;
    const odd = Object.keys(isObj(s.params) ? s.params : {}).find((k) => ADDRESS.test(k));
    if (odd) return `has a step with the setting '${odd}'`;
  }
  const errs = checkModel({ id: "refresh", title: "Refresh", version: 1, data: r.data, pipeline: { id: "refresh", steps: r.steps } });
  return errs.length ? `is not right: ${errs[0]}` : "";
}
export function checkRefresh(model) {
  const errs = [];
  for (const [name, d] of Object.entries(isObj(model?.data) ? model.data : {})) {
    if (d?.refresh !== undefined) { const p = d.embedded === undefined ? "belongs to a table stored in the model" : problem(d.refresh); if (p) errs.push(`data '${name}': refresh ${p}; it is ignored`); }
    if (d?.retrieved !== undefined && !DATE.test(String(d.retrieved))) errs.push(`data '${name}': retrieved must be a date such as 2026-12-24; it is ignored`);
  }
  return errs;
}
// What is known about a stored table: {name, title, can, why?, from: [text], retrieved, recipe}.
export function refreshOf(model, name) {
  const d = model?.data?.[name];
  if (!d) throw new Error(`no data named '${name}'; the model has ${Object.keys(model?.data ?? {}).join(", ") || "none"}`);
  const out = { name, title: d.title || name, can: false, from: [], retrieved: DATE.test(String(d.retrieved ?? "")) ? d.retrieved : null, recipe: false };
  if (d.embedded === undefined) return { ...out, why: "it is not stored in the model: every run reads its source" };
  if (d.refresh === undefined) return { ...out, why: /^upload:/.test(String(d.embedded_from ?? "")) ? `it came from the file ${String(d.embedded_from).slice(7)} on a computer; add the new file and store it again` : d.embedded_from ? `it came from ${String(d.embedded_from).split("#")[0].split("?")[0]}, but the selection made there is not recorded; add the source again and store it` : "no source or recipe is recorded for it" };
  const p = problem(d.refresh);
  if (p) return { ...out, why: `its refresh ${p}` };
  return { ...out, can: true, recipe: d.refresh.steps.length > 1, from: Object.values(d.refresh.data).filter((x) => x.source).map((x) => x.title || String(x.source).split("?")[0]) };
}
// What to keep when a table goes into the model file: its source with the selection, and the step that read it.
export function refreshFrom(name, entry, step) {
  const { columns: _c, columns_from: _f, fingerprint: _v, bytes: _b, rows: _r, assistant: _a, ...keep } = entry;
  const r = { data: { [name]: clone(keep) }, steps: [{ id: "read", module: step.module, version: step.version, params: { ...clone(step.params ?? {}), data: name } }] };
  return problem(r) ? null : r;
}

// ------------------------------------------------------------ what changes
const names = (cols) => cols.map((c) => (typeof c === "string" ? c : c.name));
const near = (a, b) => a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));
// The columns that name a row: the first ones that together are different in every row of both tables.
function keyOf(cols, a, b) {
  for (let n = 1; n < cols.length; n++) {
    const unique = (rows) => new Set(rows.map((r) => JSON.stringify(r.slice(0, n)))).size === rows.length;
    if (unique(a) && unique(b)) return n;
  }
  return cols.length;
}
// The stored table against the new one. rows: the new rows in the order of the old ones, new rows last,
// so that nothing moves that did not change.
export function compareTables(old, fresh, { top = 10, variants = {}, name = "" } = {}) {
  const cols = names(old.columns), now = names(fresh.columns);
  if (cols.length !== now.length || cols.some((c) => !now.includes(c))) return { fits: false, why: `the source gives other columns now (${now.join(", ")}) than the table has (${cols.join(", ")})` };
  if (!fresh.rows.length) return { fits: false, why: "the source gives no rows now" };
  const at = cols.map((c) => now.indexOf(c)), next = fresh.rows.map((r) => at.map((i) => r[i] ?? null));
  const n = keyOf(cols, old.rows, next), key = (r) => JSON.stringify(r.slice(0, n)), named = (r) => Object.fromEntries(cols.slice(0, n).map((c, i) => [c, r[i]]));
  const groups = new Map();
  for (const r of next) { const k = key(r); if (groups.has(k)) groups.get(k).push(r); else groups.set(k, [r]); }
  const rows = [], removed = [], cells = [];
  let changed = 0;
  for (const r of old.rows) {
    const q = groups.get(key(r))?.shift();
    if (!q) { removed.push(r); continue; }
    rows.push(q);
    const diff = cols.map((c, i) => i).filter((i) => i >= n && !near(r[i], q[i]));
    if (diff.length) changed++;
    for (const i of diff) { const both = typeof r[i] === "number" && typeof q[i] === "number"; cells.push({ row: named(r), column: cols[i], was: r[i], becomes: q[i], ...(both ? { difference: Number((q[i] - r[i]).toPrecision(6)) } : {}) }); }
  }
  const added = [...groups.values()].flat();
  rows.push(...added);
  const size = (c) => (c.difference === undefined ? Infinity : Math.abs(c.difference));
  const embedded = { columns: old.columns, rows };
  const lost = Object.entries(variants).filter(([, v]) => v?.of === name && (v.changes ?? []).some((c) => findRow(old, c) >= 0 && (c.match ? findRow(embedded, c) < 0 : removed.length > 0))).map(([k]) => k);
  return { fits: true, key: cols.slice(0, n), rows_now: old.rows.length, rows_new: rows.length, added: added.length, removed: removed.length, changed, same: old.rows.length - removed.length - changed,
    largest: cells.sort((a, b) => (size(b) === size(a) ? 0 : size(b) - size(a))).slice(0, top), examples_added: added.slice(0, 5).map(named), examples_removed: removed.slice(0, 5).map(named), ...(lost.length ? { variants_lost: lost } : {}), embedded };
}
export const isSame = (c) => c.fits && !c.added && !c.removed && !c.changed;
// The new figures in place of the old ones; title, licence, definition and everything else stay.
export function replaceTable(model, name, compared, date) {
  if (!compared.fits) throw new Error(compared.why);
  if (compared.variants_lost) throw new Error(`the variant ${compared.variants_lost.join(", ")} changes a row that is no longer there; change or delete it first`);
  const d = model.data[name];
  model.data[name] = { ...d, ...(isSame(compared) ? {} : { embedded: compared.embedded }), retrieved: date };
  return { name, rows: compared.rows_new, added: compared.added, removed: compared.removed, changed: compared.changed, retrieved: date };
}
