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
// World Bank indicators over the Indicators API v2 (ROADMAP A9c, ADR-0037).
// The browser reads api.worldbank.org itself (CORS: *). A source is one
// indicator for a choice of countries and years; its address ends in
// #worldbank. An indicator outside the World Development Indicators names its
// database (database: 28 is Global Findex); the address then has source=28.
// The app turns the answer into one CSV (a row per country and
// year that has a figure), keeps it as the local copy and the run reads that.
// Regions and income groups ("World", "Euro area") are rows too: is_aggregate
// tells them apart, so nobody adds them to the countries they hold.
//
// Licence: CC BY 4.0 for the indicators in our index, which holds only
// indicators whose own metadata states a CC BY licence, and those of a few
// databases the World Bank makes itself and publishes without other terms, for
// which its general terms give CC BY 4.0 (checked by
// python/tools/build_source_index.py, because the page cannot read that
// metadata: it is sent without a CORS header). Tests: tests/worldbank.test.mjs.

import { byTitle } from "./table-list.js";

export const WB_BASE = "https://api.worldbank.org/v2";
export const WB_HINT = "#worldbank";
export const isWorldBank = (url) => String(url).endsWith(WB_HINT);
export const MAX_ROWS = 200000;
const PER_PAGE = 20000;
const INDICATOR_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{1,80}$/;
const COUNTRY_RE = /^[A-Za-z0-9]{2,3}$/;
const YEAR_RE = /^\d{4}$/;
const DATABASE_RE = /^\d{1,3}$/;
export const WB_LICENCE = "CC BY 4.0";

function checkIndicator(id) {
  if (!INDICATOR_RE.test(String(id ?? ""))) throw new Error(`'${id}' is no World Bank indicator id (such as SP.POP.TOTL)`);
  return String(id);
}
function years(ref) {
  for (const k of ["start", "end"]) if (ref[k] != null && ref[k] !== "" && !YEAR_RE.test(String(ref[k]))) throw new Error(`${k} '${ref[k]}' is no year`);
  const a = ref.start ? String(ref.start) : "", b = ref.end ? String(ref.end) : "";
  if (a && b && a > b) throw new Error(`start ${a} is after end ${b}`);
  return a || b ? `${a || "1960"}:${b || "2100"}` : "";
}

// The number of the database that holds the indicator, or "" for the World Bank's own choice.
function databaseOf(ref) {
  const d = String(ref?.database ?? "").trim();
  if (d && !DATABASE_RE.test(d)) throw new Error(`'${ref.database}' is no database number of the World Bank`);
  return d;
}
const fromDatabase = (d) => (d ? `&source=${d}` : "");

// The address of a source: {indicator, database?, countries?: [codes], start?, end?}.
// No countries: every country and aggregate.
export function dataUrl(ref) {
  const id = checkIndicator(ref?.indicator);
  const list = [].concat(ref.countries ?? []).map((c) => String(c).trim().toUpperCase()).filter(Boolean);
  for (const c of list) if (!COUNTRY_RE.test(c)) throw new Error(`'${c}' is no country code (ISO, such as NLD)`);
  const date = years(ref);
  return `${WB_BASE}/country/${list.length ? list.join(";") : "all"}/indicator/${id}?format=json&per_page=${PER_PAGE}${date ? `&date=${date}` : ""}${fromDatabase(databaseOf(ref))}${WB_HINT}`;
}
// {indicator, database?} back from an address.
export function refOf(url) {
  const m = /^https:\/\/api\.worldbank\.org\/v2\/country\/[A-Z0-9;]+\/indicator\/([A-Za-z0-9_.-]+)\?[^#]*#worldbank$/i.exec(String(url));
  const d = /[?&]source=(\d+)/.exec(String(url))?.[1];
  return m ? { indicator: m[1], ...(d ? { database: d } : {}) } : null;
}
export const indicatorUrl = (id) => `${WB_BASE}/indicator/${checkIndicator(id)}?format=json`;
export const countriesUrl = () => `${WB_BASE}/country?format=json&per_page=400`;
// One figure: the answer's header says when the database was last updated. Outside
// the main database it is asked of all countries: many have no figure for the world, and then
// state no date.
export const versionUrl = (id, database) => `${WB_BASE}/country/${database ? "all" : "WLD"}/indicator/${checkIndicator(id)}?format=json&per_page=1${fromDatabase(databaseOf({ database }))}`;

// [header, rows] of an answer. A refusal comes with HTTP 200 and a message.
export function answerOf(doc) {
  const msg = Array.isArray(doc) ? doc[0]?.message?.[0] : null;
  if (msg) throw new Error(`the World Bank does not know this indicator, country or period (${String(msg.value ?? msg.key).replace(/\.$/, "")})`);
  if (!Array.isArray(doc) || !doc[0] || typeof doc[0] !== "object") throw new Error("this is no answer of the World Bank's Indicators API");
  return [doc[0], Array.isArray(doc[1]) ? doc[1] : []];
}
export const versionOf = (id, header) => (header?.lastupdated ? `worldbank:${id}:${header.lastupdated}` : null);

// The countries and aggregates: [{code, code2, name, region, income, aggregate}].
export function countriesOf(doc) {
  return answerOf(doc)[1].map((c) => {
    const aggregate = c.region?.id === "NA";
    return { code: c.id, code2: c.iso2Code, name: String(c.name ?? "").trim(), region: aggregate ? "" : String(c.region?.value ?? "").trim(), income: aggregate ? "" : String(c.incomeLevel?.value ?? "").trim(), aggregate };
  });
}

// A data entry for the model file. licence: as the index states it, else not checked.
export function worldBankEntry(ref, extra = {}) {
  const countries = [].concat(ref.countries ?? []).map((c) => String(c).trim().toUpperCase()).filter(Boolean);
  const database = databaseOf(ref);
  const clean = { indicator: checkIndicator(ref.indicator), ...(database ? { database } : {}), ...(countries.length ? { countries } : {}), ...(ref.start ? { start: String(ref.start) } : {}), ...(ref.end ? { end: String(ref.end) } : {}) };
  return { title: `World Bank ${clean.indicator}`, worldbank: clean, source: dataUrl(clean), read_only: true, licence: WB_LICENCE, attribution: "Source: World Bank", ...extra };
}

const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// ref_area and year have the names io.sdmx_source gives, so the two join as they are.
export const COLUMNS = ["ref_area", "country", "region", "is_aggregate", "year", "value", "indicator", "indicator_name"];

// Rows of one answer page in the shape of COLUMNS; figures that are missing are left out.
export function rowsOf(records, countries = []) {
  const by = new Map(countries.flatMap((c) => [[c.code, c], [c.code2, c]]));
  return records.filter((r) => r.value !== null && r.value !== undefined).map((r) => {
    const c = by.get(r.countryiso3code) ?? by.get(r.country?.id);
    return [r.countryiso3code || c?.code || r.country?.id, r.country?.value, c?.region ?? "", c ? (c.aggregate ? 1 : 0) : "", r.date, r.value, r.indicator?.id, r.indicator?.value];
  });
}

// Fetch a source and return {csv, rows, version, titles}. getJSON(url) -> parsed JSON
// (the app passes its own fetch, so the same rules and messages hold).
export async function fetchCsv(url, getJSON, { maxRows = MAX_ROWS } = {}) {
  const id = refOf(url)?.indicator;
  if (!id) throw new Error(`${url} is no World Bank address`);
  const base = url.split("#")[0], lines = [];
  const countries = countriesOf(await getJSON(countriesUrl()));
  let header = null;
  for (let page = 1; page <= Number(header?.pages ?? 1); page++) {
    const [h, recs] = answerOf(await getJSON(page === 1 ? base : `${base}&page=${page}`));
    header = h;
    if (Number(h.total) > maxRows) throw new Error(`this World Bank selection has ${Number(h.total).toLocaleString("en")} figures, more than ${maxRows.toLocaleString("en")}; choose fewer countries or years`);
    lines.push(...rowsOf(recs, countries));
  }
  if (!lines.length) throw new Error(`the World Bank has no figures of ${id} for this choice of countries and years`);
  lines.sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[4]).localeCompare(String(b[4])));
  return { csv: [COLUMNS, ...lines].map((r) => r.map(csvCell).join(",")).join("\n") + "\n", rows: lines.length, version: versionOf(id, header), titles: { value: lines[0][7] ?? "" } };
}

// Search the indicators of the local index (rows of provider WB): every word
// must be in the title or id; short titles first. Without words every indicator, in
// alphabetical order. Only indicators under CC BY.
export function searchIndicators(index, words) {
  const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const ws = norm(words).split(/\s+/).filter(Boolean).slice(0, 8);
  const hits = [];
  for (const r of index?.items ?? []) {
    if (r[0] !== "WB") continue;
    const t = norm(`${r[2]} ${r[1]}`);
    if (ws.every((w) => t.includes(w))) hits.push({ indicator: r[1], title: r[2], ...(r[7] ? { database: index.databases?.WB?.[r[7]] ?? String(r[7]) } : {}), exact: norm(r[1]) === ws.join(" ") });
  }
  return (ws.length ? hits.sort((a, b) => b.exact - a.exact || a.title.length - b.title.length) : byTitle(hits, (h) => h.title)).map(({ exact: _, ...h }) => h);
}
// The number of the database an indicator of the index is in; "" for the main one or an unknown indicator.
export const databaseIn = (index, id) => String((index?.items ?? []).find((r) => r[0] === "WB" && r[1] === id)?.[7] ?? "");
// What the index says about the licence of an indicator:
// {licence, checked: true} | {licence, checked: true, restricted: true} | {licence: "not checked…", checked: false}.
export function licenceOf(index, id) {
  const bad = index?.restricted?.WB?.[id];
  if (bad) return { licence: bad, checked: true, restricted: true };
  if ((index?.items ?? []).some((r) => r[0] === "WB" && r[1] === id)) return { licence: WB_LICENCE, checked: true };
  return { licence: "not checked: see the indicator's metadata at the World Bank", checked: false };
}
