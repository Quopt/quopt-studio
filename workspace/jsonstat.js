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
// Statistical offices that publish JSON-stat 2.0 (ROADMAP A10): Statistics
// Norway and Statistics Sweden over PxWebApi 2 (a table, with codes chosen per
// variable), and CSO Ireland over PxStat (a whole table). The browser reads
// them itself (CORS: *). Statistics Denmark's StatBank API answers JSON-stat 1.0
// (a "dataset" wrapper, the ids and sizes inside "dimension"), which is read
// the same way after datasetOf. The answer becomes one long CSV (a row per figure:
// per variable its code and title, then the value), kept as the local copy.
// The address ends in #json-stat.

import { dimensionTitles, withUnit } from "./column-names.js";
import { byTitle } from "./table-list.js";

export const JSONSTAT_HINT = "#json-stat";
export const isJsonStat = (url) => String(url).endsWith(JSONSTAT_HINT);
export const JSONSTAT_OFFICES = {
  SSB: { name: "Statistics Norway", kind: "pxweb2", own: "no", base: "https://data.ssb.no/api/pxwebapi/v2", licence: "CC BY 4.0", attribution: "Source: Statistics Norway", notes: ["At most 30 queries a minute; at most 800,000 figures per query."] },
  SCB: { name: "Statistics Sweden", kind: "pxweb2", own: "sv", base: "https://statistikdatabasen.scb.se/api/v2", licence: "CC0", attribution: "Source: Statistics Sweden", notes: ["At most 30 queries per 10 seconds and 150,000 figures per query. Tables of other agencies name that agency as the source."] },
  DST: { name: "Statistics Denmark", kind: "dst", base: "https://api.statbank.dk/v1", licence: "CC BY 4.0", attribution: "Source: Statistics Denmark", notes: ["Free use, also commercial, with the source named; processed figures: “own calculations based on data from Statistics Denmark” (dst.dk, checked 2026-12-19).", "A variable not chosen is asked for whole."] },
  CSO: { name: "CSO Ireland", kind: "pxstat", base: "https://ws.cso.ie/public/api.restful", licence: "CC BY 4.0", attribution: "Source: CSO Ireland", notes: ["A table is read whole."] },
};
const TABLE_RE = /^[A-Za-z0-9_]{2,20}$/;
const CODE_RE = /^[A-Za-z0-9_.+*-]{1,40}$/;
const DIM_RE = /^[\p{L}\p{N}_][\p{L}\p{N}_ -]{0,60}$/u; // Statistics Denmark names variables such as OMRÅDE
// Offices whose tables can be searched and whose codes can be chosen (PxStat reads a table whole).
export const canChoose = (office) => officeOf(office).kind !== "pxstat";

export function officeOf(office) {
  const o = JSONSTAT_OFFICES[String(office ?? "").toUpperCase()];
  if (!o) throw new Error(`unknown office '${office}'; known: ${Object.keys(JSONSTAT_OFFICES).join(", ")}`);
  return o;
}
const checkTable = (t) => { if (!TABLE_RE.test(String(t ?? ""))) throw new Error(`'${t}' is no table id`); return String(t); };

// The address of a source: {office, table, filter: {variable: [codes] | "*"}}.
export function dataUrl(ref) {
  const o = officeOf(ref.office), table = checkTable(ref.table);
  if (o.kind === "pxstat") return `${o.base}/PxStat.Data.Cube_API.ReadDataset/${table}/JSON-stat/2.0/en${JSONSTAT_HINT}`;
  const q = [];
  for (const [dim, codes] of Object.entries(ref.filter ?? {})) {
    if (!DIM_RE.test(dim)) throw new Error(`'${dim}' is no variable name`);
    const list = [].concat(codes ?? []).filter((c) => c !== "" && c != null);
    for (const c of list) if (!CODE_RE.test(String(c))) throw new Error(`code '${c}' of ${dim} has characters codes do not have`);
    if (list.length) q.push(o.kind === "dst" ? `${encodeURIComponent(dim)}=${list.map(encodeURIComponent).join(",")}` : `valueCodes[${encodeURIComponent(dim)}]=${list.map(encodeURIComponent).join(",")}`);
  }
  if (o.kind === "dst") return `${o.base}/data/${table}/JSONSTAT?lang=en${q.length ? `&${q.join("&")}` : ""}${JSONSTAT_HINT}`;
  return `${o.base}/tables/${table}/data?lang=en&outputFormat=json-stat2${q.length ? `&${q.join("&")}` : ""}${JSONSTAT_HINT}`;
}
export function metadataUrl(office, table) {
  const o = officeOf(office);
  if (o.kind === "dst") return `${o.base}/tableinfo/${checkTable(table)}?lang=en&format=JSON`;
  return o.kind === "pxstat" ? `${o.base}/PxStat.Data.Cube_API.ReadMetadata/${checkTable(table)}/JSON-stat/2.0/en` : `${o.base}/tables/${checkTable(table)}/metadata?lang=en`;
}
// Without words: every table. The offices give up to 10,000 tables in one answer (measured
// 2026-12-26: Norway 3,795, Sweden 2,843); PxStat (Ireland) has no search, only its whole list.
export const PAGE_SIZE = 10000;
export function searchUrl(office, words, { page = 1, lang = "en" } = {}) {
  const o = officeOf(office);
  const w = encodeURIComponent(String(words ?? "").trim());
  if (o.kind === "dst") return `${o.base}/tables?lang=en&format=JSON${w ? `&searchText=${w}` : ""}`;
  if (o.kind !== "pxweb2") return `${o.base}/PxStat.Data.Cube_API.ReadCollection`;
  return `${o.base}/tables?lang=${lang}${w ? `&query=${w}` : ""}&pageSize=${PAGE_SIZE}${page > 1 ? `&pageNumber=${page}` : ""}`;
}
// {office, table} back from an address.
export function refOf(url) {
  const u = String(url);
  for (const [k, o] of Object.entries(JSONSTAT_OFFICES)) {
    if (!u.startsWith(o.base) || !isJsonStat(u)) continue;
    const m = o.kind === "pxstat" ? /ReadDataset\/([A-Za-z0-9_]+)\//.exec(u) : o.kind === "dst" ? /\/data\/([A-Za-z0-9_]+)\/JSONSTAT/.exec(u) : /\/tables\/([A-Za-z0-9_]+)\/data/.exec(u);
    if (m) return { office: k, table: m[1] };
  }
  return null;
}
export function jsonstatEntry(ref, extra = {}) {
  const o = officeOf(ref.office);
  return { title: extra.title ?? `${o.name} ${ref.table}`, jsonstat: { office: ref.office.toUpperCase(), table: ref.table, ...(ref.filter && Object.keys(ref.filter).length ? { filter: ref.filter } : {}) },
    source: dataUrl(ref), read_only: true, licence: o.licence, attribution: o.attribution, ...extra };
}
// A JSON-stat 1.0 answer (Statistics Denmark) as 2.0: the dataset, with id and size at the top.
export function datasetOf(js) {
  const d = js?.dataset && !js.dimension ? js.dataset : js;
  if (d?.id || !Array.isArray(d?.dimension?.id)) return d;
  const { id, size, role, ...dims } = d.dimension;
  return { ...d, id, size, role, dimension: dims };
}
// Search answers as [{id, label, firstPeriod, lastPeriod, updated}].
export function searchResults(office, json) {
  if (officeOf(office).kind === "dst") return (Array.isArray(json) ? json : []).filter((t) => t.active !== false).map((t) => ({ id: t.id, label: t.text, firstPeriod: t.firstPeriod, lastPeriod: t.latestPeriod, updated: t.updated }));
  if (officeOf(office).kind === "pxstat") return (json?.link?.item ?? []).filter((t) => t.extension?.matrix).map((t) => ({ id: t.extension.matrix, label: String(t.label ?? t.extension.matrix), updated: t.updated }));
  return (json?.tables ?? []).map(({ id, label, firstPeriod, lastPeriod, updated }) => ({ id, label, firstPeriod, lastPeriod, updated }));
}
// Every table that has the words, the best first; without words all of them, in alphabetical order.
const kept = new Map(); // the whole list of PxStat (47 MB) is read once per visit; only id, title and date stay
export async function search(office, words, getJSON) {
  const o = officeOf(office), w = String(words ?? "").trim();
  let found;
  if (o.kind === "pxstat") {
    if (!kept.has(office)) kept.set(office, getJSON(searchUrl(office)).then((r) => searchResults(office, r)).catch((e) => { kept.delete(office); throw e; }));
    const ws = w.toLowerCase().split(/\s+/).filter(Boolean);
    found = (await kept.get(office)).filter((t) => { const s = `${t.id} ${t.label}`.toLowerCase(); return ws.every((x) => s.includes(x)); });
    if (w) found.sort((a, b) => a.label.length - b.label.length);
  } else {
    const all = async (words, lang) => {
      const first = await getJSON(searchUrl(office, words, { lang })), out = searchResults(office, first);
      for (let page = 2; page <= (first?.page?.totalPages ?? 1); page++) out.push(...searchResults(office, await getJSON(searchUrl(office, words, { page, lang }))));
      return out;
    };
    found = await all(w, "en");
    // Words in the office's own language (arbeidsledighet): the same tables, with their English titles.
    if (!found.length && w && o.own) {
      const own = await all(w, o.own);
      const english = own.length ? new Map((await all("", "en")).map((t) => [t.id, t])) : new Map();
      found = own.flatMap((t) => english.get(t.id) ?? []);
    }
  }
  return w ? found : byTitle(found, (t) => t.label);
}
// A table's metadata as {title, updated, vars}.
export function tableOf(office, json) {
  if (officeOf(office).kind === "dst") return { title: json.text ?? json.description, updated: json.updated, vars: (json.variables ?? []).map((v) => ({ id: v.id, title: v.text ?? v.id, codes: (v.values ?? []).map((x) => ({ id: x.id, title: x.text ?? x.id })) })) };
  return { title: json.label, updated: json.updated, vars: variablesOf(json) };
}
// Variables of a JSON-stat 2.0 dataset: [{id, title, codes: [{id, title}]}].
export function variablesOf(js) {
  js = datasetOf(js);
  return (js.id ?? Object.keys(js.dimension ?? {})).map((id) => {
    const d = js.dimension[id], idx = d.category?.index ?? Object.keys(d.category?.label ?? {});
    const codes = Array.isArray(idx) ? idx : Object.keys(idx).sort((a, b) => idx[a] - idx[b]);
    return { id, title: d.label ?? id, codes: codes.map((c) => ({ id: c, title: d.category?.label?.[c] ?? c })) };
  });
}
// A list of figures has one for every cell; an answer with fewer is broken, and its figures would end up in the wrong rows.
export function wholeAnswer(js, total) {
  if (Array.isArray(js.value) && js.value.length !== total) throw new Error(`the source sent ${js.value.length.toLocaleString("en")} figures for ${total.toLocaleString("en")} cells; this answer is not used`);
}
const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// One long CSV from a JSON-stat 2.0 dataset; values in row-major order (the last variable runs fastest).
// titles: what the office calls the columns, for the readable names (column-names.js). The figures have
// the name of what is measured when the table holds one measure.
export function toCsv(js, { maxRows = 500000 } = {}) {
  js = datasetOf(js);
  const vars = variablesOf(js), size = vars.map((v) => v.codes.length);
  const total = size.reduce((a, b) => a * b, 1);
  if (total > maxRows) throw new Error(`this selection has ${total.toLocaleString("en")} figures; choose fewer codes (at most ${maxRows.toLocaleString("en")})`);
  wholeAnswer(js, total);
  const value = js.value ?? [], status = js.status ?? {};
  // A missing figure stays empty (a number column); its reason (such as "..") goes in a status column.
  const hasStatus = Array.isArray(status) ? status.length > 0 : Object.keys(status).length > 0;
  const lines = [[...vars.flatMap((v) => [v.id, `${v.id}_title`]), "value", ...(hasStatus ? ["status"] : [])].map(csvCell).join(",")];
  const pos = new Array(vars.length).fill(0);
  for (let i = 0; i < total; i++) {
    let rest = i;
    for (let k = vars.length - 1; k >= 0; k--) { pos[k] = rest % size[k]; rest = Math.floor(rest / size[k]); }
    const v = Array.isArray(value) ? value[i] : value[i] ?? value[String(i)];
    const st = Array.isArray(status) ? status[i] : status[i] ?? status[String(i)];
    lines.push([...vars.flatMap((x, k) => [x.codes[pos[k]].id, x.codes[pos[k]].title]), v ?? "", ...(hasStatus ? [st ?? ""] : [])].map(csvCell).join(","));
  }
  const what = vars.filter((v) => (js.role?.metric ?? []).includes(v.id)), one = what.length === 1 && what[0].codes.length === 1 ? what[0] : null;
  const unit = one && js.dimension[one.id]?.category?.unit?.[one.codes[0].id];
  return { csv: lines.join("\n") + "\n", rows: total, version: js.updated ? String(js.updated) : null, titles: { ...dimensionTitles(vars), ...(one ? { value: withUnit(one.codes[0].title, unit?.base ?? unit?.label) } : {}) } };
}
