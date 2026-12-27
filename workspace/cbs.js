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
// CBS StatLine over OData v4 (ROADMAP A9c, the former A9). The browser reads
// datasets.cbs.nl itself (CORS: *). A source is a table with a filter per
// dimension; its address ends in #cbs-odata. The app turns the answer into one
// long CSV (a row per figure: the dimension codes and titles, the measure, its
// unit and the value), keeps it as the local copy and the run reads that.
// Licence: CC BY 4.0, "Source: CBS" (licenses/third_party.json).

import { dimensionTitles, withUnit } from "./column-names.js";

export const CBS_BASE = "https://datasets.cbs.nl/odata/v1/CBS";
export const CBS_HINT = "#cbs-odata";
export const isCbs = (url) => String(url).endsWith(CBS_HINT);
export const MAX_ROWS = 500000;
const TABLE_RE = /^[A-Za-z0-9_-]{4,12}$/; // such as 86161NED, 71486ned and 7052_95
const CODE_RE = /^[A-Za-z0-9_ .-]{1,40}$/;
const DIM_RE = /^[A-Za-z][A-Za-z0-9_]{0,60}$/;
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

function checkTable(table) {
  if (!TABLE_RE.test(String(table ?? ""))) throw new Error(`'${table}' is no CBS table id (such as 86161NED)`);
  return String(table);
}

// Search the CBS catalogue: words in the title (all must occur), newest first; without words
// every table. Discontinued tables are left out, and withdrawn ones, which have no figures any more. A table id has a digit: "inkomen" is a word;
// in the catalogue some end in NED and others in ned, and it tells these apart.
export function searchUrl(words) {
  const ws = String(words ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const f = [...ws.map((w) => `contains(tolower(Title),${q(w)})`), "Status ne 'Gediscontinueerd'", "Status ne 'Vervallen'"];
  if (/^(?=.*\d)[a-z0-9_-]{4,12}$/i.test(String(words).trim())) return `${CBS_BASE}/Datasets?$filter=tolower(Identifier) eq ${q(String(words).trim().toLowerCase())}&$select=Identifier,Title,Language,Modified,Status,Version`;
  return `${CBS_BASE}/Datasets?$filter=${encodeURIComponent(f.join(" and "))}&$select=Identifier,Title,Language,Modified,Status,Version&$orderby=Modified desc`;
}
export const versionUrl = (table) => `${CBS_BASE}/Datasets?$filter=Identifier eq ${q(checkTable(table))}&$select=Identifier,Title,Version,Modified`;
export const dimensionsUrl = (table) => `${CBS_BASE}/${checkTable(table)}/Dimensions`;
export const codesUrl = (table, dim) => `${CBS_BASE}/${checkTable(table)}/${dim === "Measure" ? "MeasureCodes" : `${dim}Codes`}`;

// "in" for many codes: the CBS refuses "or" from some 200 codes on. Fewer keep the address that models already have.
const oneOf = (dim, codes, many) => (codes.length === 1 ? `${dim} eq ${q(codes[0])}` : many ? `${dim} in (${codes.map(q).join(",")})` : `(${codes.map((c) => `${dim} eq ${q(c)}`).join(" or ")})`);

// A few tables have a dimension without a list of codes, such as a postcode or a square of the map: its codes have no titles.
export const hasCodeList = (dim) => dim?.ContainsCodes !== false;

// The address of a source: {table, filter: {Dim: [codes]}, measures?: [codes]}.
export function dataUrl(ref) {
  const table = checkTable(ref?.table);
  const parts = [], many = [...Object.values(ref.filter ?? {}), ref.measures].flat().filter(Boolean).length > 150;
  for (const [dim, codes] of Object.entries(ref.filter ?? {})) {
    if (!DIM_RE.test(dim)) throw new Error(`'${dim}' is no dimension name`);
    const list = [].concat(codes ?? []).filter((c) => c !== "" && c != null);
    if (!list.length) continue;
    for (const c of list) if (!CODE_RE.test(String(c))) throw new Error(`code '${c}' of ${dim} has characters CBS codes do not have`);
    parts.push(oneOf(dim, list, many));
  }
  const ms = [].concat(ref.measures ?? []).filter(Boolean);
  for (const c of ms) if (!CODE_RE.test(String(c))) throw new Error(`measure '${c}' has characters CBS codes do not have`);
  if (ms.length) parts.push(oneOf("Measure", ms, many));
  return `${CBS_BASE}/${table}/Observations${parts.length ? `?$filter=${encodeURIComponent(parts.join(" and "))}` : ""}${CBS_HINT}`;
}

// {table, filter, measures} back from an address (for a model file's check).
export function refOf(url) {
  const m = /^https:\/\/datasets\.cbs\.nl\/odata\/v1\/CBS\/([A-Za-z0-9_-]+)\/Observations(?:\?\$filter=([^#]*))?#cbs-odata$/.exec(String(url));
  return m ? { table: m[1] } : null;
}

// A data entry for the model file.
export function cbsEntry(ref, extra = {}) {
  return { title: extra.title ?? `CBS ${ref.table}`, cbs: { table: ref.table, ...(ref.filter && Object.keys(ref.filter).length ? { filter: ref.filter } : {}), ...(ref.measures?.length ? { measures: ref.measures } : {}) },
    source: dataUrl(ref), read_only: true, licence: "CC BY 4.0", attribution: "Source: CBS", ...extra };
}

const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// The questions of one address: CBS refuses an address of some 8,000 characters (every municipality there ever was),
// so a long list of codes is asked for in parts. The model file keeps the one address.
const MAX_ADDRESS = 7000;
export function questions(url) {
  const base = url.split("#")[0];
  if (new URL(base).href.length <= MAX_ADDRESS) return [base];
  const [head, filter] = base.split("?$filter="), text = decodeURIComponent(filter ?? "");
  const list = [...text.matchAll(/ in \(([^)]*)\)/g)].sort((a, b) => b[1].length - a[1].length)[0], codes = list?.[1].split(",") ?? [];
  if (codes.length < 2) return [base];
  const half = Math.ceil(codes.length / 2), of = (part) => `${head}?$filter=${encodeURIComponent(`${text.slice(0, list.index)} in (${part.join(",")})${text.slice(list.index + list[0].length)}`)}`;
  return [codes.slice(0, half), codes.slice(half)].flatMap((part) => questions(of(part)));
}

// How many figures a selection has, asked before it is fetched: the largest tables have hundreds
// of millions, and reading up to the limit takes minutes. Throws when it cannot be used.
export async function checkSelection(url, getJSON, { maxRows = MAX_ROWS } = {}) {
  const table = refOf(url)?.table;
  const all = await Promise.all(questions(url).map((base) => getJSON(`${base}${base.includes("?") ? "&" : "?"}$count=true&$top=0`))).catch((e) => {
    if (e.status === 404) throw new Error(`CBS lists table ${table} but gives no figures for it.`);
    if (e.status === 414) throw new Error("Too many codes are chosen for one question to CBS. Choose fewer codes, or none in a dimension: that means all.");
    return null; // no answer now: the run asks again and says what is wrong
  });
  const n = all?.every((r) => Number.isInteger(r?.["@odata.count"])) ? all.reduce((a, r) => a + r["@odata.count"], 0) : null;
  if (n === 0) throw new Error(`CBS table ${table} has no figures for this choice of codes.`);
  if (n > maxRows) throw new Error(`This choice has ${n.toLocaleString("en")} figures; at most ${maxRows.toLocaleString("en")} can be read. Choose codes in more dimensions, such as one region, a few periods or one measure.`);
  return n ?? null;
}

// Fetch a source and return {csv, rows, version}. getJSON(url) -> parsed JSON
// (the app passes its own fetch, so the same rules and messages hold).
export async function fetchCsv(url, getJSON, { maxRows = MAX_ROWS } = {}) {
  const table = refOf(url)?.table;
  if (!table) throw new Error(`${url} is no CBS address`);
  const dims = (await getJSON(dimensionsUrl(table))).value ?? [];
  const names = dims.map((d) => d.Identifier).filter((d) => DIM_RE.test(d));
  const titles = {};
  for (const d of ["Measure", ...names]) {
    titles[d] = {};
    let next = hasCodeList(dims.find((x) => x.Identifier === d)) ? codesUrl(table, d) : null;
    while (next) { const r = await getJSON(next); for (const c of r.value ?? []) titles[d][c.Identifier] = { title: c.Title, unit: c.Unit }; next = r["@odata.nextLink"]; }
  }
  const head = [...names.flatMap((d) => [d, `${d}_title`]), "Measure", "Measure_title", "Unit", "Value"];
  const lines = [head.join(",")], measures = new Set();
  const ask = questions(url);
  let next = ask.shift();
  while (next) {
    const r = await getJSON(next);
    for (const o of r.value ?? []) {
      const m = titles.Measure[o.Measure] ?? {};
      measures.add(o.Measure);
      lines.push([...names.flatMap((d) => [o[d], titles[d][o[d]]?.title]), o.Measure, m.title, m.unit, o.Value ?? o.StringValue].map(csvCell).join(","));
    }
    if (lines.length - 1 > maxRows) throw new Error(`this CBS selection has more than ${maxRows.toLocaleString("en")} figures; choose fewer codes`);
    next = r["@odata.nextLink"] ?? ask.shift();
  }
  const v = (await getJSON(versionUrl(table)).catch(() => ({}))).value?.[0]?.Version;
  return { csv: lines.join("\n") + "\n", rows: lines.length - 1, version: v ? `cbs:${table}:${v}` : null,
    // What CBS calls the columns; the figures have the name of what is measured when that is one thing.
    titles: { ...dimensionTitles(dims.filter((d) => names.includes(d.Identifier)).map((d) => ({ id: d.Identifier, title: d.Title }))), ...(measures.size === 1 ? { Value: withUnit(titles.Measure[[...measures][0]]?.title, titles.Measure[[...measures][0]]?.unit) } : {}) } };
}
