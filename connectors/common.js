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
// What the connectors (connectors/<kind>.js) share: checks on what a person fills in, tables from
// the answers, pages of a long answer, and which licences the app accepts.

export const MAX_ROWS = 500000;
export const OPEN_ID = { "cc-by": "CC BY", "cc-zero": "CC0", "odc-pddl": "Public domain (PDDL)", "odc-by": "ODC-By", "other-pd": "Public domain" };
export const OPEN_NAME = /^(cc[ -]by( \d\.\d)?( igo)?|cc0( 1\.0)?( universal)?|public domain( u\.s\. government)?|creative commons attribution( \d\.\d)?( international)?( licen[sc]e)?|creative commons 1\.0 universal \(public domain dedication\)|open data commons attribution licen[sc]e)$/i;
// The licence in words when anyone may use the data, also commercially, at most with the source named; else null.
export function openLicence(stated) {
  const s = String(stated ?? "").trim();
  return OPEN_ID[s.toLowerCase()] ?? (OPEN_NAME.test(s) ? s : null);
}
export function needOpen(stated, title) {
  const l = openLicence(stated);
  if (!l) throw new Error(`'${title}' ${stated ? `has the licence “${stated}”` : "states no licence"}, so it is not certain that everyone may use it, also commercially. Quopt Studio only adds datasets with an open licence such as CC BY or CC0.`);
  return l;
}
export const enc = encodeURIComponent;
export const free = (id, title, more = {}) => ({ id, title, codes: [], free: true, ...more });
export const code = (id, title = id) => ({ id: String(id), title: String(title ?? id) });
export const one = (ref, k) => ref.filter?.[k]?.[0];
export const year = () => new Date().getFullYear();
export const day = (d = new Date()) => d.toISOString().slice(0, 10);
export const need = (test, what) => { if (!test) throw new Error(what); };
export const tooMany = (n) => { if (n > MAX_ROWS) throw new Error(`this choice has ${n.toLocaleString("en")} rows, more than ${MAX_ROWS.toLocaleString("en")}; choose fewer codes, years or values`); };
export const date = (ref, k) => { const v = one(ref, k); if (v && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(v)) throw new Error(`${k} '${v}' is no date (YYYY, YYYY-MM or YYYY-MM-DD)`); return v; };
// 2020 -> 2020-01-01, or 2020-12-31 at the end of a period.
export const fullDay = (v, end) => (!v ? v : v.length === 10 ? v : v.length === 7 ? (end ? day(new Date(Date.UTC(+v.slice(0, 4), +v.slice(5), 0))) : `${v}-01`) : end ? `${v}-12-31` : `${v}-01-01`);
export const number = (ref, k, lo, hi) => { const v = one(ref, k); if (v === undefined) return undefined; const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${k} '${v}' must be a number from ${lo} to ${hi}`); return n; };
// Titles that hold every word; without one, those that hold most of them. Without words all items.
export function pick(items, words) {
  const ws = String(words ?? "").toLowerCase().split(/[\s,;]+/).filter((w) => w.length > 1);
  if (!ws.length) return items;
  const scored = items.map((x) => { const t = `${x.id} ${x.label} ${x.about ?? ""}`.toLowerCase(); return [ws.filter((w) => t.includes(w)).length, x]; }).filter(([s]) => s);
  const best = Math.max(0, ...scored.map(([s]) => s));
  return scored.filter(([s]) => s === best).sort((a, b) => a[1].label.length - b[1].label.length).map(([, x]) => x);
}
// Records as columns and rows, in the order the columns first appear.
export function fromRecords(records, columns) {
  const cols = columns ?? [...new Set(records.flatMap((r) => Object.keys(r)))];
  return { columns: cols, rows: records.map((r) => cols.map((c) => r[c] ?? "")) };
}
export function records(text) {
  const out = [];
  let row = [], cell = "", quoted = false;
  const t = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c !== '"') cell += c; else if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); out.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  const [columns = [], ...rows] = out.filter((r) => r.length > 1 || r[0]);
  return { columns, rows };
}
// All pages of an answer: page(offset) gives {items, total?}.
export async function pages(size, page) {
  const out = [];
  for (;;) {
    const { items, total } = await page(out.length);
    if (total != null) tooMany(total);
    for (const x of items) out.push(x);
    tooMany(out.length);
    if (items.length < size || (total != null && out.length >= total)) return out;
  }
}
export const columnVars = (cols) => cols.map((c) => free(c.id, c.title ?? c.id, { hint: "values to keep" }));
export const inIndex = async (source, io) => (await io.index()).filter((r) => r[0] === source).map((r) => ({ id: r[1], label: r[2] || r[3], ...(r[4] ? { firstPeriod: r[4] } : {}), ...(r[5] ? { lastPeriod: r[5] } : {}) }));
export const listed = (o, id, what) => { need(Object.hasOwn(o, id), `no ${what} '${id}'; known: ${Object.keys(o).join(", ")}`); return Array.isArray(o[id]) ? o[id][1] : o[id]; };
export const datastoreColumns = (r) => (r.fields ?? []).filter((f) => f.id !== "_id").map((f) => f.id);
