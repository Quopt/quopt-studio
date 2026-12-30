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
//
// Public sources with an interface of their own (owner, 2026-12-22): statistical
// offices and central banks outside Europe, UNHCR, agencies of the United States and
// open data portals. Each is read by the browser itself (CORS checked per source on
// 2026-12-22). They share one shape, the one of the JSON-stat offices (jsonstat.js), so
// the same form and the same tools (office_search, office_table, add_office_data) serve all:
//   search(source, words, io)  -> [{id, label, updated?}]
//   table(source, id, io)      -> {id, title, updated?, licence?, vars, rows?}
//   fetchCsv(url, io)          -> {csv, rows, version}
// A variable has codes to choose from, or is free: text to fill in (a year, a place, the
// values of a column). The answer becomes one CSV, kept as the local copy.
// The address of a source ends in #opendata=<source>/<table>?<variable>=<values>; the
// requests follow from it. A portal states a licence per dataset: only datasets that
// anyone may use, also commercially, at most with the source named, are found and added.
// The code per interface is in connectors/<kind>.js, the facts of a source in sources/<id>/.
// Tests: tests/open-data.test.mjs; live: test/sources/offices.mjs.

import { byTitle } from "./table-list.js";
import { CONNECTED } from "../sources/info.js";
import { KINDS } from "../connectors/index.js";
import { inIndex, need, pick, tooMany } from "../connectors/common.js";
export { MAX_ROWS, openLicence } from "../connectors/common.js";

const HINT = "#opendata=";
export const isOpenData = (url) => String(url).includes(HINT);

// base: where the data come from; hosts: every host that is asked. search: "live" (the
// source or its list is asked), "index" (the local index), "list" (a fixed list).
export const OPEN_SOURCES = CONNECTED.opendata; // from sources/<id>/source.json
export const hasOpenSource = (id) => Object.hasOwn(OPEN_SOURCES, String(id ?? "").toUpperCase());
export function sourceOf(id) {
  const o = OPEN_SOURCES[String(id ?? "").toUpperCase()];
  if (!o) throw new Error(`unknown source '${id}'; known: ${Object.keys(OPEN_SOURCES).join(", ")}`);
  return o;
}
export const hostsOf = (id) => sourceOf(id).hosts ?? [new URL(sourceOf(id).base).hostname];

// ---- references and addresses: {source, table, filter: {variable: [values]}}
const BAD = /[\u0000-\u001f<>"\\^`{|}]/;
function clean(ref) {
  const source = String(ref?.source ?? "").toUpperCase(), table = String(ref?.table ?? "").trim(), filter = {};
  sourceOf(source);
  if (!table || table.length > 300 || BAD.test(table) || table.split("/").includes("..")) throw new Error(`'${table}' is no table id`);
  for (const [k, v] of Object.entries(ref.filter ?? {})) {
    const list = [].concat(v ?? []).map((x) => String(x).trim()).filter(Boolean);
    if (list.length && !(list.length === 1 && list[0] === "*")) filter[k] = list;
  }
  return { source, table, ...(Object.keys(filter).length ? { filter } : {}) };
}
export function dataUrl(ref) {
  const r = clean(ref), q = Object.entries(r.filter ?? {}).map(([k, v]) => `${encodeURIComponent(k)}=${v.map(encodeURIComponent).join(",")}`).join("&");
  return `${sourceOf(r.source).base}${HINT}${r.source}/${encodeURIComponent(r.table)}${q ? `?${q}` : ""}`;
}
export function refOf(url) {
  const [base, rest] = String(url).split(HINT);
  const m = /^([A-Z]+)\/([^?]+)(?:\?(.*))?$/.exec(rest ?? "");
  if (!m || OPEN_SOURCES[m[1]]?.base !== base) return null;
  try {
    const filter = Object.fromEntries((m[3] ?? "").split("&").filter(Boolean).map((p) => { const [k, v = ""] = p.split("="); return [decodeURIComponent(k), v.split(",").map(decodeURIComponent)]; }));
    return clean({ source: m[1], table: decodeURIComponent(m[2]), filter });
  } catch { return null; }
}
export function openDataEntry(ref, extra = {}) {
  const r = clean(ref), o = sourceOf(r.source);
  return { title: `${o.name}: ${r.table}`, opendata: r, source: dataUrl(r), read_only: true, licence: o.licence, attribution: o.attribution, ...extra };
}

// ---- helpers
const csvCell = (v) => { const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const listOf = (o) => Object.entries(o).map(([id, t]) => ({ id, label: Array.isArray(t) ? t[1] : t }));
const kindOf = (o) => KINDS[o.kind];

// ---- what the app calls. io: {json(url, init?), text(url, init?), index()}; answers of long
// lists (the groups of the Bank of Canada, the tables of Fiscal Data) are kept for the page.
const lists = new Map();
function withOnce(io) {
  return { ...io, once: (url) => { if (!lists.has(url)) lists.set(url, io.json(url).catch((e) => { lists.delete(url); throw e; })); return lists.get(url); } };
}
export const forgetLists = () => lists.clear();
// Every table that has the words, the best first; without words all of them, in alphabetical order.
export async function search(source, words, io) {
  const found = await hits(source, words, io);
  return String(words ?? "").trim() ? found : byTitle(found, (x) => x.label);
}
async function hits(source, words, io) {
  const o = sourceOf(source), k = kindOf(o), w = String(words ?? "").trim();
  if (k.list) { const got = pick(listOf(k.list), w); return got.length ? got : listOf(k.list); }
  if (k.search) return k.search(o, w, withOnce(io));
  return pick(await inIndex(String(source).toUpperCase(), io), w);
}
export async function table(source, id, io) {
  const o = sourceOf(source), t = String(id ?? "").trim();
  return { id: t, licence: o.licence, attribution: o.attribution, ...(await kindOf(o).table(o, t, withOnce(io))) };
}
// The filter with the defaults of the free variables filled in, so the model says which period it holds.
export function withDefaults(t, filter = {}) {
  const out = Object.fromEntries(Object.entries(filter ?? {}).map(([k, v]) => [k, [].concat(v).map(String)]));
  for (const v of t.vars) {
    const has = out[v.id]?.some((x) => x.trim());
    if (!has && v.default !== undefined) out[v.id] = [v.default];
    need(has || !v.required, `give the ${v.title.toLowerCase()} (${v.id})`);
  }
  return out;
}
const stamp = (ref, v) => (v ? `opendata:${ref.source}:${ref.table}:${v}` : null);
export async function fetchCsv(url, io) {
  const ref = refOf(url);
  need(ref, `${url} is no address of a public source`);
  const o = sourceOf(ref.source), t = await kindOf(o).rows(o, ref, withOnce(io));
  need(t.rows.length, `${o.name} has no figures for this choice`);
  tooMany(t.rows.length);
  // A status column without any status is left out.
  const last = t.columns.length - 1, drop = t.columns[last] === "status" && t.rows.every((r) => r[last] === "");
  const line = (r) => (drop ? r.slice(0, last) : r).map(csvCell).join(",");
  return { csv: [t.columns, ...t.rows].map(line).join("\n") + "\n", rows: t.rows.length, version: stamp(ref, t.version), titles: t.titles ?? {} };
}
// Does the source say when its figures changed? Without it, the app compares the figures themselves.
export const statesVersion = (url) => { const ref = refOf(url); return !!ref && !!kindOf(sourceOf(ref.source)).version; };
export async function versionOf(url, io) {
  const ref = refOf(url), o = sourceOf(ref.source);
  return stamp(ref, await kindOf(o).version(o, ref, withOnce(io))) ?? "";
}
