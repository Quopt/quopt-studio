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
//
// Charts of Our World in Data over its Chart Data API (ROADMAP A9c, ADR-0037).
// The browser reads ourworldindata.org itself (CORS: *). A source is one
// chart for a choice of countries and years; its address ends in #owid. The
// whole chart is asked for and the choice is made here: the site's own country
// filter is not applied to every chart (the ones with a map; seen 2026-12-22).
// Regions and income groups ("World", "Africa") are rows too: is_aggregate
// tells them apart.
//
// Licence: the work of Our World in Data is CC BY 4.0, the figures it takes
// from others keep the licence of their maker. Each indicator of a chart states
// those (origins[].license); licenceOf() below reads them, and a chart whose
// makers do not all give an open licence is said to be restricted. Our World in
// Data refuses the figures it may not pass on (HTTP 403). Tests: tests/owid.test.mjs.

import { withUnit } from "./column-names.js";

export const OWID_BASE = "https://ourworldindata.org/grapher";
export const OWID_HINT = "#owid";
export const isOwid = (url) => String(url).endsWith(OWID_HINT);
export const MAX_ROWS = 200000;
export const OWID_LICENCE = "CC BY 4.0";
const API = "https://ourworldindata.org/api/search", INDICATORS = "https://api.ourworldindata.org/v1/indicators";
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,150}$/i;
const VIEW_RE = /^[\w-]+=[\w.%+-]*(&[\w-]+=[\w.%+-]*)*$/;
const TIME_RE = /^-?\d{1,6}$|^\d{4}-\d{2}(-\d{2})?$/;
// Parameters of a chart's address that say how it is drawn, not which figures it holds.
const DRAWING = new Set(["tab", "time", "country", "region", "facet", "stackMode", "zoomToSelection", "xScale", "yScale", "endpointsOnly", "showSelectionOnlyInTable", "showNoDataArea", "uniformYAxis", "tableSearch", "tableFilter", "mapSelect", "globe", "globeRotation", "globeZoom", "focus", "overlay", "hideControls", "csvType", "useColumnShortNames"]);

// "life-expectancy", "energy-mix?metric=per_capita&source=total" or the address of a chart -> {chart, view?}.
export function chartOf(text) {
  const t = String(text ?? "").trim().replace(/^https:\/\/(www\.)?ourworldindata\.org\/grapher\//i, "").split("#")[0];
  const [slug, query = ""] = t.split("?");
  if (!SLUG_RE.test(slug)) throw new Error(`'${text}' is no chart of Our World in Data (such as life-expectancy, or the address of the chart)`);
  const view = query.split("&").filter((p) => p && !DRAWING.has(p.split("=")[0])).join("&");
  if (view && !VIEW_RE.test(view)) throw new Error(`'${query}' is no choice of figures of a chart`);
  return { chart: slug, ...(view ? { view } : {}) };
}
export const chartId = (ref) => `${ref.chart}${ref.view ? `?${ref.view}` : ""}`;

function clean(ref) {
  const at = chartOf(chartId({ chart: ref?.chart, view: ref?.view }));
  const countries = [...new Set([].concat(ref.countries ?? []).map((c) => String(c).trim()).filter(Boolean))];
  const start = String(ref.start ?? "").trim(), end = String(ref.end ?? "").trim();
  for (const [k, v] of [["start", start], ["end", end]]) if (v && !TIME_RE.test(v)) throw new Error(`${k} '${v}' is no year or date`);
  if (start && end && beyond(start, end)) throw new Error(`start ${start} is after end ${end}`);
  return { ...at, ...(countries.length ? { countries } : {}), ...(start ? { start } : {}), ...(end ? { end } : {}) };
}
// a > b, for years (also before our era) and for dates; a year covers its dates.
function beyond(a, b) {
  if (/^-?\d+$/.test(a) && /^-?\d+$/.test(b)) return Number(a) > Number(b);
  const n = Math.min(a.length, b.length);
  return a.slice(0, n) > b.slice(0, n);
}

// The address of a source: {chart, view?, countries?: [codes or names], start?, end?}. No countries: all.
export function dataUrl(ref) {
  const r = clean(ref);
  const choice = (r.countries ? `&country=${r.countries.map(encodeURIComponent).join("~")}` : "") + (r.start || r.end ? `&time=${r.start ?? ""}..${r.end ?? ""}` : "");
  return `${OWID_BASE}/${r.chart}.csv?${r.view ? `${r.view}&` : ""}csvType=full&useColumnShortNames=true${choice}${OWID_HINT}`;
}
export function refOf(url) {
  const m = /^https:\/\/ourworldindata\.org\/grapher\/([\w-]+)\.csv\?(.*?)&?csvType=full&useColumnShortNames=true(?:&country=([^&#]*))?(?:&time=([^&#]*)\.\.([^&#]*))?#owid$/.exec(String(url));
  if (!m) return null;
  return { chart: m[1], ...(m[2] ? { view: m[2] } : {}), ...(m[3] ? { countries: m[3].split("~").map(decodeURIComponent) } : {}), ...(m[4] ? { start: m[4] } : {}), ...(m[5] ? { end: m[5] } : {}) };
}
// What is asked of the site: the whole chart.
export const fileUrl = (ref) => dataUrl({ chart: ref.chart, view: ref.view }).split("#")[0];
export const metadataUrl = (ref) => `${OWID_BASE}/${ref.chart}.metadata.json${ref.view ? `?${ref.view}` : ""}`;
export const indicatorUrl = (id) => { if (!/^\d+$/.test(String(id))) throw new Error(`'${id}' is no indicator number`); return `${INDICATORS}/${id}.metadata.json`; };
export const searchUrl = (words, page = 0) => `${API}?q=${encodeURIComponent(String(words ?? "").trim())}&type=charts&hitsPerPage=${SEARCH_PAGE}${page ? `&page=${page}` : ""}`;
export const SEARCH_PAGE = 100; // the most that the site gives at once; it stops after 10 pages (measured 2026-12-26)

export function searchResults(doc) {
  if (!Array.isArray(doc?.results)) throw new Error("this is no answer of the search of Our World in Data");
  return doc.results.flatMap((r) => { try { return [{ chart: chartId(chartOf(r.url)), title: String(r.title ?? "").trim(), ...(r.subtitle ? { about: String(r.subtitle).slice(0, 160) } : {}), ...(r.source ? { origin: String(r.source).slice(0, 120) } : {}) }]; } catch { return []; } });
}

// What the metadata of a chart says: title, columns with their unit, last update, version.
export function metaOf(ref, doc) {
  const cols = Object.values(doc?.columns ?? {});
  if (!doc?.chart || !cols.length) throw new Error(`Our World in Data gives no description of the chart ${chartId(ref)}`);
  const updated = cols.map((c) => c.lastUpdated ?? "").sort().at(-1) || "", ids = cols.map((c) => c.owidVariableId).filter(Boolean);
  return { title: doc.chart.title ?? ref.chart, about: String(doc.chart.subtitle ?? cols[0].descriptionShort ?? "").trim(), citation: String(doc.chart.citation ?? "").trim(), updated, indicators: ids,
    columns: cols.map((c) => ({ name: c.shortName ?? "", title: c.titleShort ?? c.titleLong ?? "", unit: c.unit ?? "" })),
    version: updated ? `owid:${chartId(ref)}:${updated}:${ids.length ? Math.max(...ids) : ""}` : null };
}

// Licences that let anyone use the figures, also commercially, at most with the source named.
const OPEN = /^(cc by( \d\.\d)?( igo)?( deed)?|creative commons by \d\.\d|cc0( 1\.0( universal)?)?|(u\.s\. )?public domain( u\.s\. government)?|ogl v3\.0|open government licen[cs]e( v3(\.0)?)?)$/i;
export const isOpenLicence = (name) => OPEN.test(String(name ?? "").trim().replace(/\.$/, ""));
// The licence of a chart from the metadata of its indicators:
// {licence, checked: true} | {licence, checked: true, restricted: true} | {licence: "not checked…", checked: false}; refused: the site does not pass the figures on.
export function licenceOf(indicators) {
  const names = [], refused = indicators.some((i) => i?.nonRedistributable);
  let unknown = !indicators.length;
  for (const i of indicators) {
    if (!i?.origins?.length) { unknown = true; continue; }
    for (const o of i.origins) { const n = String(o.license?.name ?? "").trim(); if (n) names.push([n, o.producer]); else unknown = true; }
  }
  const bad = [...new Set(names.filter(([n]) => !isOpenLicence(n)).map(([n, who]) => (who && !n.includes(who) ? `${n} (${who})` : n)))];
  if (bad.length || refused) return { licence: bad.slice(0, 3).join("; ") || "not to be passed on", checked: true, restricted: true, ...(refused ? { refused: true } : {}) };
  if (unknown) return { licence: "not checked: the chart does not state the licence of every maker of its figures", checked: false };
  const others = [...new Set(names.map(([n]) => n.replace(/\.$/, "")))].filter((n) => n !== OWID_LICENCE);
  return { licence: others.length ? `${OWID_LICENCE}; original figures ${others.join(", ")}` : OWID_LICENCE, checked: true };
}

// A data entry for the model file.
export function owidEntry(ref, extra = {}) {
  const r = clean(ref);
  return { title: `Our World in Data ${chartId(r)}`, owid: r, source: dataUrl(r), read_only: true, licence: OWID_LICENCE, attribution: "Source: Our World in Data", ...extra };
}

function records(text) {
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
  return out;
}
const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// Countries with a code of Our World in Data's own; its other own codes are groups of countries.
const OWN_COUNTRIES = new Set(["KOS", "CZS", "GDR", "USS", "YGS", "ERE", "SRM", "YAR", "YPR", "CYN", "SML", "ZAN", "ABK", "SOS", "TRS", "FRG", "RVN"].map((c) => `OWID_${c}`));
const isCountry = (code) => /^[A-Z]{3}$/.test(code) || OWN_COUNTRIES.has(code);

// The site's CSV as {columns, rows}: ref_area, country, is_aggregate, year (or date), then the figures of the
// chart by their short name. ref_area and year have the names io.sdmx_source gives. A country is chosen by
// its code or its name; one that the chart does not have is said, not skipped.
export function tableOf(text, ref = {}) {
  const [head = [], ...recs] = records(text), at = (n) => head.indexOf(n);
  const e = at("entity"), code = at("code"), time = at("day") >= 0 ? at("day") : at("year");
  if (e < 0 || time < 0) throw new Error("this is no file of Our World in Data (it has no entity and year)");
  const values = head.map((_, i) => i).filter((i) => ![e, code, time].includes(i));
  let keep = recs.filter((r) => r.length === head.length && values.some((i) => r[i] !== ""));
  if (ref.countries?.length) {
    const up = (s) => String(s).trim().toUpperCase(), ask = ref.countries.map((c) => (up(c) === "WLD" ? "OWID_WRL" : up(c)));
    const has = new Set(keep.flatMap((r) => [up(r[e]), code >= 0 ? up(r[code]) : ""]));
    const none = ref.countries.filter((_, i) => !has.has(ask[i]));
    if (none.length) throw new Error(`this chart has no figures for ${none.map((c) => `'${c}'`).join(", ")}; give a name as on Our World in Data, or an ISO code such as NLD`);
    const want = new Set(ask);
    keep = keep.filter((r) => want.has(up(r[e])) || (code >= 0 && r[code] && want.has(up(r[code]))));
  }
  if (ref.start) keep = keep.filter((r) => !beyond(String(ref.start), r[time]));
  if (ref.end) keep = keep.filter((r) => !beyond(r[time], String(ref.end)));
  const used = new Set(["ref_area", "country", "is_aggregate", "year", "date"]);
  const names = values.map((i) => { let n = head[i] || "value"; while (used.has(n)) n += "_2"; used.add(n); return n; });
  return { columns: ["ref_area", "country", "is_aggregate", head[time] === "day" ? "date" : "year", ...names],
    rows: keep.map((r) => [code >= 0 ? r[code] : "", r[e], code >= 0 ? (isCountry(r[code]) ? 0 : 1) : "", r[time], ...values.map((i) => r[i])]) };
}

// Fetch a source and return {csv, rows, version, titles}. getText and getJSON are the app's own fetch.
export async function fetchCsv(url, getText, getJSON, { maxRows = MAX_ROWS } = {}) {
  const ref = refOf(url);
  if (!ref) throw new Error(`${url} is no address of Our World in Data`);
  const [text, meta] = await Promise.all([getText(fileUrl(ref)), getJSON(metadataUrl(ref)).then((d) => metaOf(ref, d), () => null)]);
  const t = tableOf(text, ref);
  if (!t.rows.length) throw new Error(`Our World in Data has no figures of ${chartId(ref)} for this choice of countries and years`);
  if (t.rows.length > maxRows) throw new Error(`this choice has ${t.rows.length.toLocaleString("en")} rows, more than ${maxRows.toLocaleString("en")}; choose fewer countries or years`);
  return { csv: [t.columns, ...t.rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n", rows: t.rows.length, version: meta?.version ?? null,
    titles: Object.fromEntries((meta?.columns ?? []).filter((c) => t.columns.includes(c.name)).map((c) => [c.name, withUnit(c.title, c.unit)])) };
}
