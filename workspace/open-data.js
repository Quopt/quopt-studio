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
// Tests: tests/open-data.test.mjs; live: test/sources/offices.mjs.

import { datasetOf, variablesOf, wholeAnswer } from "./jsonstat.js";
import { dimensionTitles, withUnit } from "./column-names.js";
import { allPages, byTitle } from "./table-list.js";

const HINT = "#opendata=";
export const isOpenData = (url) => String(url).includes(HINT);
export const MAX_ROWS = 500000;
const US = { licence: "Public domain (US government)", group: "us" };

// base: where the data come from; hosts: every host that is asked. search: "live" (the
// source or its list is asked), "index" (the local index), "list" (a fixed list).
export const OPEN_SOURCES = {
  PSA: { name: "Philippine Statistics Authority", kind: "pxweb1", search: "live", base: "https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB", format: "json-stat", /* its json-stat2 holds one figure, 1, whatever is asked (2026-12-27) */ licence: "CC BY 4.0", attribution: "Source: Philippine Statistics Authority", example: "population age" },
  GEOSTAT: { name: "National Statistics Office of Georgia", kind: "pxweb1", search: "live", base: "https://pc-axis.geostat.ge/PXWeb/api/v1/en/Database", format: "json-stat", licence: "Free use with the source named", attribution: "Source: National Statistics Office of Georgia (Geostat)", example: "population regions" },
  STATCAN: { name: "Statistics Canada", kind: "statcan", search: "index", base: "https://www150.statcan.gc.ca/t1/wds", licence: "Statistics Canada Open Licence", attribution: "Source: Statistics Canada. Reproduced on an “as is” basis with permission", example: "unemployment rate", notes: ["scalar_factor is a power of ten: 3 means that the value is in thousands."] },
  BOC: { name: "Bank of Canada", kind: "boc", search: "live", base: "https://www.bankofcanada.ca/valet", licence: "Free use with the source named", attribution: "Source: Bank of Canada", example: "exchange rates, mortgage" },
  MALAYSIA: { name: "Malaysia (data.gov.my)", kind: "malaysia", search: "index", base: "https://api.data.gov.my/data-catalogue", licence: "CC BY 4.0", attribution: "Source: data.gov.my", example: "consumer price", whole: true },
  SINGAPORE: { name: "Singapore (data.gov.sg)", kind: "singapore", search: "index", base: "https://data.gov.sg/api/action/datastore_search", hosts: ["data.gov.sg", "api-production.data.gov.sg"], licence: "Singapore Open Data Licence", attribution: "Contains information from data.gov.sg, made available under the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence)", example: "household income" },
  ILCBS: { name: "Israel Central Bureau of Statistics", kind: "ilcbs", search: "index", base: "https://apis.cbs.gov.il/series", licence: "Open licence of the Israel CBS", attribution: "Source: Israel Central Bureau of Statistics, under its licence (https://www.cbs.gov.il/en/Pages/Enduser-license.aspx)", example: "population" },
  UNHCR: { name: "UNHCR Refugee Data", kind: "unhcr", search: "list", base: "https://api.unhcr.org/population/v1", licence: "CC BY 4.0", attribution: "Source: UNHCR Refugee Population Statistics Database", example: "asylum" },
  NASA: { ...US, name: "NASA POWER (weather and sunshine for any place)", kind: "nasa", search: "list", base: "https://power.larc.nasa.gov/api/temporal", attribution: "Source: NASA Langley Research Center (LaRC) POWER Project", example: "monthly" },
  NOAA: { ...US, name: "NOAA weather stations", kind: "noaa", search: "live", base: "https://www.ncei.noaa.gov/access/services", attribution: "Source: NOAA National Centers for Environmental Information", example: "latitude, longitude: 52.1, 5.2" },
  USGS: { ...US, name: "USGS earthquakes", kind: "usgs", search: "list", base: "https://earthquake.usgs.gov/fdsnws/event/1", attribution: "Source: U.S. Geological Survey", example: "earthquakes" },
  TREASURY: { ...US, name: "US Treasury Fiscal Data", kind: "treasury", search: "live", base: "https://api.fiscaldata.treasury.gov/services", attribution: "Source: U.S. Treasury, Fiscal Data", example: "debt, interest rates" },
  NYFED: { ...US, licence: "Free use with the source named", name: "New York Fed reference rates", kind: "nyfed", search: "list", base: "https://markets.newyorkfed.org/api/rates", attribution: "Source: Federal Reserve Bank of New York, subject to the Terms of Use at newyorkfed.org. The New York Fed is not responsible for this publication and does not endorse it. SOFR and BGCR are calculated with data of DTCC Solutions, which has no liability for them", example: "SOFR" },
  BLS: { ...US, name: "US Bureau of Labor Statistics", kind: "bls", search: "list", base: "https://api.bls.gov/publicAPI/v2/timeseries/data", attribution: "Source: U.S. Bureau of Labor Statistics", example: "unemployment, or a series id such as LNS14000000", notes: ["At most 25 questions a day from one network address; ten years take one question."] },
  CDC: { ...US, name: "US CDC (health)", kind: "socrata", search: "live", base: "https://data.cdc.gov", hosts: ["data.cdc.gov", "api.us.socrata.com"], licence: "Per dataset", attribution: "Source: Centers for Disease Control and Prevention", example: "life expectancy", portal: true },
  QATAR: { name: "Qatar Open Data", kind: "ods", search: "live", base: "https://www.data.gov.qa/api/explore/v2.1/catalog/datasets", licence: "Per dataset", attribution: "Source: Qatar Open Data Portal (National Planning Council)", example: "population", portal: true },
  DATAGOVIL: { name: "Israel open data (data.gov.il)", kind: "ckan", search: "live", base: "https://data.gov.il/api/3/action", licence: "Per dataset", attribution: "Source: data.gov.il", example: "Hebrew words, such as אוכלוסייה", portal: true },
  CHILE: { name: "Chile open data (datos.gob.cl)", kind: "ckan", search: "live", base: "https://datos.gob.cl/api/3/action", licence: "Per dataset", attribution: "Source: datos.gob.cl", example: "Spanish words, such as población", portal: true },
  TUNISIA: { name: "Tunisia open data (data.gov.tn)", kind: "ckan", search: "live", base: "https://catalog.data.gov.tn/api/3/action", licence: "Per dataset", attribution: "Source: data.gov.tn", example: "French words, such as population", portal: true },
};
export const hasOpenSource = (id) => Object.hasOwn(OPEN_SOURCES, String(id ?? "").toUpperCase());
export function sourceOf(id) {
  const o = OPEN_SOURCES[String(id ?? "").toUpperCase()];
  if (!o) throw new Error(`unknown source '${id}'; known: ${Object.keys(OPEN_SOURCES).join(", ")}`);
  return o;
}
export const hostsOf = (id) => sourceOf(id).hosts ?? [new URL(sourceOf(id).base).hostname];

// ---- licences of datasets on a portal
const OPEN_ID = { "cc-by": "CC BY", "cc-zero": "CC0", "odc-pddl": "Public domain (PDDL)", "odc-by": "ODC-By", "other-pd": "Public domain" };
const OPEN_NAME = /^(cc[ -]by( \d\.\d)?( igo)?|cc0( 1\.0)?( universal)?|public domain( u\.s\. government)?|creative commons attribution( \d\.\d)?( international)?( licen[sc]e)?|creative commons 1\.0 universal \(public domain dedication\)|open data commons attribution licen[sc]e)$/i;
// The licence in words when anyone may use the data, also commercially, at most with the source named; else null.
export function openLicence(stated) {
  const s = String(stated ?? "").trim();
  return OPEN_ID[s.toLowerCase()] ?? (OPEN_NAME.test(s) ? s : null);
}
function needOpen(stated, title) {
  const l = openLicence(stated);
  if (!l) throw new Error(`'${title}' ${stated ? `has the licence “${stated}”` : "states no licence"}, so it is not certain that everyone may use it, also commercially. Quopt Studio only adds datasets with an open licence such as CC BY or CC0.`);
  return l;
}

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
const enc = encodeURIComponent;
const free = (id, title, more = {}) => ({ id, title, codes: [], free: true, ...more });
const code = (id, title = id) => ({ id: String(id), title: String(title ?? id) });
const one = (ref, k) => ref.filter?.[k]?.[0];
const year = () => new Date().getFullYear();
const day = (d = new Date()) => d.toISOString().slice(0, 10);
const csvCell = (v) => { const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const need = (test, what) => { if (!test) throw new Error(what); };
const tooMany = (n) => { if (n > MAX_ROWS) throw new Error(`this choice has ${n.toLocaleString("en")} rows, more than ${MAX_ROWS.toLocaleString("en")}; choose fewer codes, years or values`); };
const date = (ref, k) => { const v = one(ref, k); if (v && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(v)) throw new Error(`${k} '${v}' is no date (YYYY, YYYY-MM or YYYY-MM-DD)`); return v; };
// 2020 -> 2020-01-01, or 2020-12-31 at the end of a period.
const fullDay = (v, end) => (!v ? v : v.length === 10 ? v : v.length === 7 ? (end ? day(new Date(Date.UTC(+v.slice(0, 4), +v.slice(5), 0))) : `${v}-01`) : end ? `${v}-12-31` : `${v}-01-01`);
const number = (ref, k, lo, hi) => { const v = one(ref, k); if (v === undefined) return undefined; const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${k} '${v}' must be a number from ${lo} to ${hi}`); return n; };
// Titles that hold every word; without one, those that hold most of them. Without words all items.
export function pick(items, words) {
  const ws = String(words ?? "").toLowerCase().split(/[\s,;]+/).filter((w) => w.length > 1);
  if (!ws.length) return items;
  const scored = items.map((x) => { const t = `${x.id} ${x.label} ${x.about ?? ""}`.toLowerCase(); return [ws.filter((w) => t.includes(w)).length, x]; }).filter(([s]) => s);
  const best = Math.max(0, ...scored.map(([s]) => s));
  return scored.filter(([s]) => s === best).sort((a, b) => a[1].label.length - b[1].label.length).map(([, x]) => x);
}
const show = ({ about, ...x }) => x;
// Records as columns and rows, in the order the columns first appear.
function fromRecords(records, columns) {
  const cols = columns ?? [...new Set(records.flatMap((r) => Object.keys(r)))];
  return { columns: cols, rows: records.map((r) => cols.map((c) => r[c] ?? "")) };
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
  const [columns = [], ...rows] = out.filter((r) => r.length > 1 || r[0]);
  return { columns, rows };
}
// All pages of an answer: page(offset) gives {items, total?}.
async function pages(size, page) {
  const out = [];
  for (;;) {
    const { items, total } = await page(out.length);
    if (total != null) tooMany(total);
    for (const x of items) out.push(x);
    tooMany(out.length);
    if (items.length < size || (total != null && out.length >= total)) return out;
  }
}
const columnVars = (cols) => cols.map((c) => free(c.id, c.title ?? c.id, { hint: "values to keep" }));
const inIndex = async (source, io) => (await io.index()).filter((r) => r[0] === source).map((r) => ({ id: r[1], label: r[2] || r[3], ...(r[4] ? { firstPeriod: r[4] } : {}), ...(r[5] ? { lastPeriod: r[5] } : {}) }));
const titleInIndex = async (source, id, io) => { try { return (await inIndex(source, io)).find((x) => x.id === id)?.label; } catch { return undefined; } };

// ---- fixed lists
const UNHCR = {
  population: "Refugees, asylum seekers, internally displaced and stateless people",
  demographics: "Displaced people by age and sex",
  "asylum-applications": "Asylum applications",
  "asylum-decisions": "Decisions on asylum applications",
  solutions: "Returns, resettlement and naturalisation of refugees",
  idmc: "Internally displaced people (figures of IDMC)",
  unrwa: "Palestine refugees under UNRWA",
};
const NASA = { monthly: "Weather and sunshine at a place, by month", yearly: "Weather and sunshine at a place, by year", daily: "Weather and sunshine at a place, by day" };
const NASA_PARAMS = [["T2M", "Temperature at 2 m (°C)"], ["T2M_MAX", "Highest temperature at 2 m (°C)"], ["T2M_MIN", "Lowest temperature at 2 m (°C)"], ["PRECTOTCORR", "Precipitation (mm per day)"], ["RH2M", "Relative humidity at 2 m (%)"], ["WS2M", "Wind speed at 2 m (m/s)"], ["WS10M", "Wind speed at 10 m (m/s)"], ["PS", "Surface pressure (kPa)"], ["ALLSKY_SFC_SW_DWN", "Solar radiation on a flat surface"], ["CLRSKY_SFC_SW_DWN", "Solar radiation under a clear sky"]];
const NOAA = { "global-summary-of-the-month": "Climate by month", "global-summary-of-the-year": "Climate by year", "daily-summaries": "Weather by day" };
const NOAA_TYPES = [["TAVG", "Average temperature (°C)"], ["TMAX", "Highest temperature (°C)"], ["TMIN", "Lowest temperature (°C)"], ["PRCP", "Precipitation (mm)"], ["SNOW", "Snowfall (mm)"], ["AWND", "Average wind speed (m/s)"]];
const NYFED = { sofr: ["secured", "Secured Overnight Financing Rate (SOFR)"], bgcr: ["secured", "Broad General Collateral Rate (BGCR)"], tgcr: ["secured", "Tri-Party General Collateral Rate (TGCR)"], effr: ["unsecured", "Effective Federal Funds Rate (EFFR)"], obfr: ["unsecured", "Overnight Bank Funding Rate (OBFR)"] };
const BLS = {
  LNS14000000: "Unemployment rate, United States, seasonally adjusted (%)", LNS11300000: "Labour force participation rate, United States, seasonally adjusted (%)", LNS12300000: "Employment-population ratio, United States, seasonally adjusted (%)",
  CES0000000001: "Employment outside farming (nonfarm payrolls), United States, thousands, seasonally adjusted", CES0500000003: "Average hourly earnings of private employees, United States, dollars, seasonally adjusted", CES0500000002: "Average weekly hours of private employees, United States, seasonally adjusted",
  CUUR0000SA0: "Consumer price index (CPI), all items, US city average, 1982-84 = 100", CUSR0000SA0: "Consumer price index (CPI), all items, seasonally adjusted", CUUR0000SA0L1E: "Consumer price index without food and energy (core inflation)", CUUR0000SAF1: "Consumer price index, food", CUUR0000SETB01: "Consumer price index, petrol (gasoline)", CUUR0000SEHA: "Consumer price index, rent of the home",
  WPUFD4: "Producer price index, final demand", JTS000000000000000JOL: "Job openings, total, thousands, seasonally adjusted", PRS85006092: "Labour productivity, nonfarm business, change on the quarter before (%)", CIU1010000000000A: "Employment cost index, all civilian workers, change over 12 months (%)",
};
const listOf = (o) => Object.entries(o).map(([id, t]) => ({ id, label: Array.isArray(t) ? t[1] : t }));
const listed = (o, id, what) => { need(Object.hasOwn(o, id), `no ${what} '${id}'; known: ${Object.keys(o).join(", ")}`); return Array.isArray(o[id]) ? o[id][1] : o[id]; };

// ---- one reader per interface
const pxPath = (id) => String(id).split("/").map(enc).join("/");
// A JSON-stat answer as columns and rows (a missing figure stays empty, its reason goes in status).
function statRows(js) {
  js = datasetOf(js);
  const vars = variablesOf(js), size = vars.map((v) => v.codes.length), total = size.reduce((a, b) => a * b, 1), pos = size.map(() => 0), rows = [];
  wholeAnswer(js, total);
  for (let i = 0; i < total; i++) {
    let rest = i;
    for (let k = size.length - 1; k >= 0; k--) { pos[k] = rest % size[k]; rest = Math.floor(rest / size[k]); }
    rows.push([...vars.flatMap((v, k) => [v.codes[pos[k]].id, v.codes[pos[k]].title]), js.value?.[i] ?? "", js.status?.[i] ?? ""]);
  }
  return { columns: [...vars.flatMap((v) => [v.id, `${v.id}_title`]), "value", "status"], rows };
}
const PX_CELLS = 50000; // per question; a larger choice is asked for in parts
const statcanMeta = async (o, id, io) => {
  need(/^\d{8}$/.test(id), `'${id}' is no table number of Statistics Canada (8 digits, such as 17100005)`);
  const r = await io.json(`${o.base}/rest/getCubeMetadata`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify([{ productId: Number(id) }]) });
  const c = r?.[0]?.status === "SUCCESS" ? r[0].object : null;
  need(c, `Statistics Canada has no table ${id}`);
  return { ...c, dims: [...c.dimension].sort((a, b) => a.dimensionPositionId - b.dimensionPositionId) };
};
// A table with one variable (population by quarter, 17100009): the SDMX service answers "Syntax error"
// to every key of one part (2026-12-27), so its series are asked for by coordinate, 50 at a time.
const statcanPeriod = (day, frequency) => ([6, 20].includes(frequency) ? day.slice(0, 7) : [9, 19].includes(frequency) ? `${day.slice(0, 4)}-Q${Math.ceil(+day.slice(5, 7) / 3)}` : (frequency >= 12 && frequency <= 18) && day.endsWith("-01-01") ? day.slice(0, 4) : day);
async function statcanSeries(o, ref, c, io) {
  const [d] = c.dims, name = d.dimensionNameEn, titles = new Map(d.member.map((m) => [String(m.memberId), m.memberNameEn])), ids = ref.filter?.[name] ?? [...titles.keys()];
  const from = fullDay(date(ref, "start")) ?? "", to = fullDay(date(ref, "end"), true) ?? "9999", rows = [];
  for (let i = 0; i < ids.length; i += 50) {
    const got = await io.json(`${o.base}/rest/getDataFromCubePidCoordAndLatestNPeriods`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(ids.slice(i, i + 50).map((x) => ({ productId: Number(ref.table), coordinate: [x, ...Array(9).fill(0)].join("."), latestN: 20000 }))) });
    for (const { object: s } of (Array.isArray(got) ? got : []).filter((x) => x.status === "SUCCESS")) {
      const id = String(s.coordinate).split(".")[0];
      for (const p of s.vectorDataPoint ?? []) if (p.refPer >= from && p.refPer <= to) rows.push([id, titles.get(id) ?? id, statcanPeriod(p.refPer, p.frequencyCode), p.value ?? "", p.scalarFactorCode ?? ""]);
    }
    tooMany(rows.length);
  }
  return { columns: [name, `${name}_title`, "period", "value", "scalar_factor"], rows };
}
const xmlAttr = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? "";
const socrataId = (id) => { need(/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(id), `'${id}' is no dataset id (such as 9bhg-hcku)`); return id; };
const q$ = (v) => `'${String(v).replace(/'/g, "''")}'`;
const ckan = async (o, action, params, io) => { const r = await io.json(`${o.base}/${action}?${Object.entries(params).map(([k, v]) => `${k}=${enc(v)}`).join("&")}`); need(r?.success !== false, `${o.name} refused this question`); return r.result; };
const uuid = (id) => { need(/^[0-9a-f-]{36}$/i.test(id), `'${id}' is no file id of this portal; search first`); return id; };
const datastoreColumns = (r) => (r.fields ?? []).filter((f) => f.id !== "_id").map((f) => f.id);
const ilDate = (v, end) => { const d = fullDay(v, end); return `${d.slice(5, 7)}-${d.slice(0, 4)}`; };
const ilName = (s) => { const p = s.path ?? {}; return [p.level3?.name, p.level4?.name, p.level5?.name, p.name_id?.name].filter(Boolean).join(" · ") + (s.time?.name ? ` (${s.time.name}${s.data?.name && s.data.name !== "Original Data" ? `, ${s.data.name}` : ""})` : ""); };
const ilPath = (id) => { need(/^\d+(,\d+)*$/.test(id), `'${id}' is no subject of the Israel CBS (such as 2,1)`); return id; };
const bocName = (id) => { need(/^[A-Za-z0-9_.-]+$/.test(id), `'${id}' is no group of the Bank of Canada`); return id; };
const treasuryId = (id) => { need(/^v\d\/[a-z0-9_/]+$/.test(id), `'${id}' is no table of Fiscal Data (such as v2/accounting/od/debt_to_penny)`); return id; };
const treasuryTables = async (o, io) => (await io.once(`${o.base}/dtg/metadata/`)).flatMap((d) => (d.apis ?? []).filter((a) => a.endpoint_txt).map((a) => ({ id: String(a.endpoint_txt).replace(/^\/services\/api\/fiscal_service\//, ""), label: a.table_name && a.table_name !== d.title ? `${d.title}: ${a.table_name}` : d.title, about: d.short_description ?? "", firstPeriod: String(a.earliest_date ?? "").slice(0, 4), lastPeriod: String(a.latest_date ?? "").slice(0, 4), updated: a.last_updated, fields: a.fields ?? [], rows: a.row_count })));
const noaaTable = (id) => { const [set, station] = String(id).split("/"); listed(NOAA, set, "dataset"); need(/^[A-Z0-9]{11}$/.test(station ?? ""), `give a dataset and a station, such as global-summary-of-the-month/NLM00006260; search with a latitude and longitude to find stations`); return { set, station }; };
const nasaPlace = (ref) => { const lat = number(ref, "latitude", -90, 90), lon = number(ref, "longitude", -180, 180); need(lat !== undefined && lon !== undefined, "give the latitude and the longitude of the place"); return [lat, lon]; };

const KINDS = {
  pxweb1: {
    async search(o, words, io) {
      const r = await io.json(`${o.base}?${words ? `query=${enc(words)}&filter=title` : "query=*&filter=*"}`); // * and *: every table
      return (Array.isArray(r) ? r : []).map((x) => ({ id: `${x.path}/${x.id}`.replace(/^\/+/, ""), label: x.title, ...(x.published ? { updated: x.published } : {}) }));
    },
    async table(o, id, io) {
      const t = await io.json(`${o.base}/${pxPath(id)}`);
      need(Array.isArray(t?.variables), `${o.name} has no table '${id}'`);
      return { title: t.title, vars: t.variables.map((v) => ({ id: v.code, title: v.text ?? v.code, codes: v.values.map((c, i) => code(c, v.valueTexts?.[i])) })) };
    },
    async rows(o, ref, io) {
      const t = await this.table(o, ref.table, io);
      for (const k of Object.keys(ref.filter ?? {})) need(t.vars.some((v) => v.id === k), `this table has no variable '${k}'; it has ${t.vars.map((v) => v.id).join(", ")}`);
      const chosen = t.vars.map((v) => { const all = v.codes.map((c) => c.id), want = ref.filter?.[v.id] ?? all, no = want.filter((c) => !all.includes(c)); need(!no.length, `${v.id} has no code ${no.join(", ")}`); return want; });
      const cells = chosen.reduce((a, c) => a * c.length, 1);
      tooMany(cells);
      // The longest variable is cut in parts when the choice is larger than one question may be.
      const cut = chosen.reduce((m, c, i) => (c.length > chosen[m].length ? i : m), 0), size = Math.max(1, Math.floor(PX_CELLS / (cells / chosen[cut].length))), out = [];
      let columns;
      for (let i = 0; i < chosen[cut].length; i += size) {
        const query = t.vars.map((v, k) => ({ code: v.id, selection: { filter: "item", values: k === cut ? chosen[k].slice(i, i + size) : chosen[k] } }));
        const got = statRows(await io.json(`${o.base}/${pxPath(ref.table)}`, { method: "POST", body: JSON.stringify({ query, response: { format: o.format } }) }));
        columns ??= got.columns;
        for (const r of got.rows) out.push(r);
      }
      return { columns, rows: out, version: await this.version(o, ref, io).catch(() => null), titles: dimensionTitles(t.vars) };
    },
    async version(o, ref, io) {
      const at = ref.table.split("/"), file = at.pop();
      const list = await io.json(`${o.base}${at.length ? `/${pxPath(at.join("/"))}` : ""}`);
      return (Array.isArray(list) ? list : []).find((x) => x.id === file)?.updated ?? null;
    },
  },
  statcan: {
    async table(o, id, io) {
      const c = await statcanMeta(o, id, io);
      return { title: c.cubeTitleEn, updated: c.releaseTime, rows: c.nbDatapointsCube, vars: [...c.dims.map((d) => ({ id: d.dimensionNameEn, title: d.dimensionNameEn, codes: d.member.map((m) => code(m.memberId, m.memberNameEn)) })), free("start", "From (year)", { hint: String(c.cubeStartDate ?? "").slice(0, 4) }), free("end", "Up to (year)")] };
    },
    async rows(o, ref, io) {
      const c = await statcanMeta(o, ref.table, io), names = c.dims.map((d) => d.dimensionNameEn);
      for (const k of Object.keys(ref.filter ?? {})) need([...names, "start", "end"].includes(k), `this table has no variable '${k}'; it has ${names.join(", ")}, start, end`);
      const titles = c.dims.map((d) => new Map(d.member.map((m) => [String(m.memberId), m.memberNameEn])));
      const key = c.dims.map((d, i) => { const w = ref.filter?.[names[i]] ?? [], no = w.filter((x) => !titles[i].has(x)); need(!no.length, `${names[i]} has no code ${no.join(", ")}`); return w.join("+"); }).join(".");
      const part = c.dims.reduce((a, d, i) => a * ((ref.filter?.[names[i]]?.length ?? d.member.length) / d.member.length), 1);
      if (!date(ref, "start")) tooMany(Math.round((c.nbDatapointsCube ?? 0) * part));
      if (c.dims.length === 1) return { ...(await statcanSeries(o, ref, c, io)), version: c.releaseTime };
      const q = [["startPeriod", date(ref, "start")], ["endPeriod", date(ref, "end")]].filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("&");
      const xml = await io.text(`${o.base}/sdmx/statcan/rest/data/DF_${ref.table}/${key}${q ? `?${q}` : ""}`, { headers: { Accept: "*/*" } });
      const rows = [];
      for (const [, s] of xml.matchAll(/<generic:Series>([\s\S]*?)<\/generic:Series>/g)) {
        const codes = [...(/<generic:SeriesKey>([\s\S]*?)<\/generic:SeriesKey>/.exec(s)?.[1] ?? "").matchAll(/<generic:Value\b[^>]*>/g)].map((m) => xmlAttr(m[0], "value"));
        const scale = xmlAttr(/<generic:Value id="SCALAR_FACTOR"[^>]*>/.exec(s)?.[0] ?? "", "value");
        const head = codes.flatMap((x, i) => [x, titles[i]?.get(x) ?? x]);
        for (const [, b] of s.matchAll(/<generic:Obs>([\s\S]*?)<\/generic:Obs>/g)) rows.push([...head, xmlAttr(/<generic:ObsDimension[^>]*>/.exec(b)?.[0] ?? "", "value"), xmlAttr(/<generic:ObsValue[^>]*>/.exec(b)?.[0] ?? "", "value").replace(/^NaN$/, ""), scale]);
        tooMany(rows.length);
      }
      return { columns: [...names.flatMap((n) => [n, `${n}_title`]), "period", "value", "scalar_factor"], rows, version: c.releaseTime };
    },
    version: async (o, ref, io) => (await statcanMeta(o, ref.table, io)).releaseTime ?? null,
  },
  boc: {
    search: async (o, words, io) => pick(Object.entries((await io.once(`${o.base}/lists/groups/json`)).groups ?? {}).map(([id, g]) => ({ id, label: g.label || id, about: String(g.description ?? "").slice(0, 300) })), words).map(show),
    async table(o, id, io) {
      const g = await io.json(`${o.base}/groups/${bocName(id)}/json`).then((r) => r.groupDetails ?? r.groupDetail ?? {});
      return { title: g.label ?? id, about: g.description, vars: [{ id: "series", title: "Series", codes: Object.entries(g.groupSeries ?? {}).map(([k, s]) => code(k, s.label || k)) }, free("start", "From (date)"), free("end", "Up to (date)")] };
    },
    async rows(o, ref, io) {
      const q = [["start_date", fullDay(date(ref, "start"))], ["end_date", fullDay(date(ref, "end"), true)]].filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("&");
      const r = await io.json(`${o.base}/observations/${this.what(ref)}/json${q ? `?${q}` : ""}`), series = r.seriesDetail ?? {}, rows = [];
      for (const x of r.observations ?? []) for (const [k, s] of Object.entries(series)) if (x[k]?.v !== undefined && x[k].v !== "") rows.push([x.d ?? Object.values(x).find((v) => typeof v === "string") ?? "", k, s.label ?? k, x[k].v]);
      return { columns: ["date", "series", "series_title", "value"], rows, version: await this.version(o, ref, io).catch(() => null) };
    },
    what: (ref) => (ref.filter?.series ? ref.filter.series.map(bocName).join(",") : `group/${bocName(ref.table)}`),
    async version(o, ref, io) { return (await io.json(`${o.base}/observations/${this.what(ref)}/json?recent=1`)).observations?.map((x) => x.d ?? "").sort().at(-1) ?? null; },
  },
  malaysia: {
    async table(o, id, io) {
      need(/^[a-z0-9_]+$/.test(id), `'${id}' is no dataset of data.gov.my (such as cpi_headline)`);
      const r = await io.json(`${o.base}?id=${id}&limit=1&meta=true`);
      need(r?.data?.length, `data.gov.my has no dataset '${id}'`);
      return { title: (await titleInIndex("MALAYSIA", id, io)) ?? id, updated: r.meta?.last_updated, vars: Object.keys(r.data[0]).map((c) => ({ id: c, title: c, codes: [] })) };
    },
    async rows(o, ref, io) { const r = await io.json(`${o.base}?id=${enc(ref.table)}&meta=true`); need(Array.isArray(r?.data), `data.gov.my has no dataset '${ref.table}'`); return { ...fromRecords(r.data), version: r.meta?.last_updated ?? null }; },
    version: async (o, ref, io) => (await io.json(`${o.base}?id=${enc(ref.table)}&limit=1&meta=true`)).meta?.last_updated ?? null,
  },
  singapore: {
    meta: async (id, io) => { need(/^d_[0-9a-f]{32}$/.test(id), `'${id}' is no dataset of data.gov.sg; search first`); return (await io.json(`https://api-production.data.gov.sg/v2/public/api/datasets/${id}/metadata`)).data; },
    async table(o, id, io) {
      const m = await this.meta(id, io), names = m?.columnMetadata?.map ?? {};
      need(m && m.format === "CSV", `'${m?.name ?? id}' is no table`);
      return { title: m.name, about: String(m.description ?? "").slice(0, 400), updated: m.lastUpdatedAt, vars: columnVars((m.columnMetadata?.order ?? Object.keys(names)).map((k) => ({ id: names[k] }))), attribution: `${m.managedBy ? `${m.managedBy}. ` : ""}${o.attribution}` };
    },
    async rows(o, ref, io) {
      let columns;
      const got = await pages(10000, async (offset) => { const r = (await io.json(`${o.base}?resource_id=${enc(ref.table)}&limit=10000&offset=${offset}${ref.filter ? `&filters=${enc(JSON.stringify(ref.filter))}` : ""}`)).result; need(r, "data.gov.sg gave no table"); columns ??= datastoreColumns(r); return { items: r.records ?? [], total: r.total }; });
      return { ...fromRecords(got, columns), version: await this.version(o, ref, io).catch(() => null) };
    },
    async version(o, ref, io) { return (await this.meta(ref.table, io))?.lastUpdatedAt ?? null; },
  },
  ilcbs: {
    ask: async (o, what, io) => { const out = []; for (let p = 1, last = 1; p <= last; p++) { const d = (await io.json(`${o.base}/data/${what}&format=json&download=false&lang=en&pagesize=1000&page=${p}`)).DataSet; for (const s of d?.Series ?? []) out.push(s); last = d?.paging?.last_page ?? 1; } return out; },
    async table(o, id, io) {
      const s = await this.ask(o, `path?id=${ilPath(id)}&last=1`, io);
      need(s.length, `the Israel CBS has no series under '${id}'`);
      const p = s[0].path;
      return { title: [p?.level1?.name, id.includes(",") ? p?.level2?.name : ""].filter(Boolean).join(": "), updated: s.map((x) => x.update ?? "").sort().at(-1), vars: [{ id: "series", title: "Series", codes: s.map((x) => code(x.id, ilName(x))) }, free("start", "From (year or month)"), free("end", "Up to (year or month)")] };
    },
    async rows(o, ref, io) {
      const ids = ref.filter?.series, when = `${date(ref, "start") ? `&startPeriod=${ilDate(one(ref, "start"))}` : ""}${date(ref, "end") ? `&endPeriod=${ilDate(one(ref, "end"), true)}` : ""}`;
      if (ids) need(ids.every((x) => /^\d+$/.test(x)), "a series is a number");
      const s = await this.ask(o, `${ids ? `list?id=${ids.join(",")}` : `path?id=${ilPath(ref.table)}`}${when}`, io), by = new Map(), rows = [];
      for (const x of s) for (const b of x.obs ?? []) by.set(`${x.id} ${b.TimePeriod}`, [x.id, ilName(x), x.time?.name ?? "", x.unit?.name ?? "", b.TimePeriod, b.Value]);
      rows.push(...by.values());
      return { columns: ["series", "series_title", "frequency", "unit", "period", "value"], rows, version: await this.version(o, ref, io).catch(() => null) };
    },
    async version(o, ref, io) { return (await this.ask(o, `${ref.filter?.series ? `list?id=${ref.filter.series.join(",")}` : `path?id=${ilPath(ref.table)}`}&last=1`, io)).map((x) => x.update ?? "").sort().at(-1) ?? null; },
  },
  unhcr: {
    list: UNHCR,
    table: async (o, id) => ({ title: listed(UNHCR, id, "table"), vars: [free("start", "From (year)", { default: "2000" }), free("end", "Up to (year)", { default: String(year()) }), free("origin", "Country of origin", { hint: "ISO codes such as SYR, all for each country; empty adds them up" }), free("asylum", "Country of asylum", { hint: "ISO codes such as DEU, all for each country; empty adds them up" })] }),
    async rows(o, ref, io) {
      listed(UNHCR, ref.table, "table");
      const side = (k, p) => { const v = ref.filter?.[k] ?? []; for (const c of v) need(/^([A-Z]{3}|all)$/i.test(c), `${k} '${c}' is no ISO code of three letters, nor all`); return !v.length ? "" : /^all$/i.test(v[0]) ? `&${p}_all=true` : `&${p}=${v.map((c) => c.toUpperCase()).join(",")}`; };
      const q = `yearFrom=${date(ref, "start") ?? 2000}&yearTo=${date(ref, "end") ?? year()}${side("origin", "coo")}${side("asylum", "coa")}&cf_type=ISO&limit=10000`, out = [];
      for (let p = 1, last = 1; p <= last; p++) { const r = await io.json(`${o.base}/${ref.table}/?${q}&page=${p}`); for (const x of r.items ?? []) out.push(x); last = r.maxPages ?? 1; tooMany(out.length); }
      const t = fromRecords(out);
      return { columns: t.columns, rows: t.rows.map((r) => r.map((v) => (v === "-" ? "" : v))), version: null };
    },
  },
  nasa: {
    list: NASA,
    table: async (o, id) => ({ title: listed(NASA, id, "table"), vars: [free("latitude", "Latitude", { required: true, hint: "52.1" }), free("longitude", "Longitude", { required: true, hint: "5.2" }), { id: "parameter", title: "Measure", codes: NASA_PARAMS.map(([a, b]) => code(a, b)) }, free("start", id === "daily" ? "From (date)" : "From (year)", { default: id === "daily" ? `${year() - 1}-01-01` : "1981" }), free("end", id === "daily" ? "Up to (date)" : "Up to (year)", { default: id === "daily" ? `${year() - 1}-12-31` : String(year() - 1) })] }),
    async rows(o, ref, io) {
      listed(NASA, ref.table, "table");
      const [lat, lon] = nasaPlace(ref), daily = ref.table === "daily", want = ref.filter?.parameter ?? NASA_PARAMS.slice(0, 5).map(([a]) => a);
      for (const p of want) need(/^[A-Z0-9_]+$/.test(p), `'${p}' is no measure`);
      const from = date(ref, "start") ?? (daily ? `${year() - 1}` : "1981"), to = date(ref, "end") ?? String(year() - 1), at = (v, end) => (daily ? fullDay(v, end).replace(/-/g, "") : v.slice(0, 4));
      const r = await io.json(`${o.base}/${daily ? "daily" : "monthly"}/point?parameters=${want.join(",")}&community=RE&longitude=${lon}&latitude=${lat}&start=${at(from)}&end=${at(to, true)}&format=JSON`);
      const p = r.properties?.parameter ?? {}, fill = r.header?.fill_value ?? -999, names = Object.keys(p);
      need(names.length, "NASA POWER gave no figures for this place and period");
      // By month, NASA adds the year as month 13.
      const keys = Object.keys(p[names[0]]).filter((k) => daily || (k.slice(4) === "13") === (ref.table === "yearly"));
      const when = (k) => (daily ? `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6)}` : ref.table === "yearly" ? k.slice(0, 4) : `${k.slice(0, 4)}-${k.slice(4)}`);
      return { columns: ["latitude", "longitude", daily ? "date" : ref.table === "yearly" ? "year" : "month", ...names], rows: keys.map((k) => [lat, lon, when(k), ...names.map((n) => (p[n][k] === fill ? "" : p[n][k]))]), version: null,
        titles: Object.fromEntries(names.map((n) => [n, withUnit(r.parameters?.[n]?.longname, r.parameters?.[n]?.units)])) };
    },
  },
  noaa: {
    async search(o, words, io) {
      const m = /(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/.exec(String(words ?? ""));
      need(m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180, "search weather stations with the latitude and longitude of a place, such as 52.1, 5.2 (for days or years, add the word daily or yearly)");
      const [lat, lon] = [Number(m[1]), Number(m[2])], set = /da(y|il)/i.test(words) ? "daily-summaries" : /year|annual/i.test(words) ? "global-summary-of-the-year" : "global-summary-of-the-month";
      const r = await io.json(`${o.base}/search/v1/data?dataset=${set}&bbox=${Math.min(90, lat + 0.5)},${Math.max(-180, lon - 0.7)},${Math.max(-90, lat - 0.5)},${Math.min(180, lon + 0.7)}&limit=100`);
      const far = (x) => { const c = x.boundingPoints?.[0]?.coordinates ?? x.centroid?.point ?? [999, 999]; return (c[1] - lat) ** 2 + ((c[0] - lon) * Math.cos((lat * Math.PI) / 180)) ** 2; };
      return (r.results ?? []).filter((x) => x.stations?.[0]?.id).sort((a, b) => far(a) - far(b)).slice(0, 25).map((x) => ({ id: `${set}/${x.stations[0].id}`, label: `${x.stations[0].name ?? x.stations[0].id}: ${NOAA[set].toLowerCase()}`, firstPeriod: String(x.startDate ?? "").slice(0, 4), lastPeriod: String(x.endDate ?? "").slice(0, 4) }));
    },
    async table(o, id) { const { set, station } = noaaTable(id); return { title: `${NOAA[set]}, weather station ${station}`, vars: [{ id: "measure", title: "Measure", codes: NOAA_TYPES.map(([a, b]) => code(a, b)) }, free("start", "From (date)", { default: set === "daily-summaries" ? `${year() - 5}-01-01` : "1900-01-01" }), free("end", "Up to (date)")] }; },
    async rows(o, ref, io) {
      const { set, station } = noaaTable(ref.table), want = ref.filter?.measure ?? NOAA_TYPES.map(([a]) => a);
      for (const x of want) need(/^[A-Z0-9]+$/.test(x), `'${x}' is no measure`);
      const r = await io.json(`${o.base}/data/v1?dataset=${set}&stations=${station}&dataTypes=${want.join(",")}&startDate=${fullDay(date(ref, "start")) ?? "1900-01-01"}&endDate=${fullDay(date(ref, "end"), true) ?? day()}&format=json&units=metric&includeStationName=true`);
      need(Array.isArray(r) && r.length, `station ${station} has no figures for this choice`);
      const has = want.filter((c) => r.some((x) => x[c] !== undefined));
      return { columns: ["station", "name", "date", ...has], rows: r.map((x) => [x.STATION, x.NAME ?? "", x.DATE, ...has.map((c) => String(x[c] ?? "").trim())]), version: null };
    },
  },
  usgs: {
    list: { earthquakes: "Earthquakes: time, place, depth and magnitude" },
    table: async (o, id) => ({ title: listed(KINDS.usgs.list, id, "table"), vars: [free("start", "From (date)", { default: `${year() - 1}-01-01` }), free("end", "Up to (date)"), free("min_magnitude", "Smallest magnitude", { default: "5" }), free("min_latitude", "South edge (latitude)"), free("max_latitude", "North edge (latitude)"), free("min_longitude", "West edge (longitude)"), free("max_longitude", "East edge (longitude)")] }),
    async rows(o, ref, io) {
      const q = Object.entries({ starttime: fullDay(date(ref, "start")) ?? `${year() - 1}-01-01`, endtime: one(ref, "end") ? `${fullDay(date(ref, "end"), true)}T23:59:59` : undefined, minmagnitude: number(ref, "min_magnitude", -2, 10) ?? 5, minlatitude: number(ref, "min_latitude", -90, 90), maxlatitude: number(ref, "max_latitude", -90, 90), minlongitude: number(ref, "min_longitude", -360, 360), maxlongitude: number(ref, "max_longitude", -360, 360) }).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`).join("&");
      const n = Number(await io.text(`${o.base}/count?${q}`));
      need(!(n > 20000), `this choice has ${n.toLocaleString("en")} earthquakes; the USGS gives at most 20,000. Choose a shorter period, a smaller area or a higher magnitude`);
      return { ...records(await io.text(`${o.base}/query?format=csv&orderby=time-asc&${q}`)), version: null };
    },
  },
  treasury: {
    search: async (o, words, io) => pick(await treasuryTables(o, io), words).map(({ about, fields, rows, ...x }) => x),
    async table(o, id, io) {
      const t = (await treasuryTables(o, io)).find((x) => x.id === treasuryId(id));
      need(t, `Fiscal Data has no table '${id}'`);
      return { title: t.label, about: t.about, updated: t.updated, rows: t.rows, columns: t.fields.map((f) => ({ id: f.column_name, title: f.pretty_name })), vars: [free("start", "From (date)"), free("end", "Up to (date)")] };
    },
    async rows(o, ref, io) {
      const f = [["gte", fullDay(date(ref, "start"))], ["lte", fullDay(date(ref, "end"), true)]].filter(([, v]) => v).map(([k, v]) => `record_date:${k}:${v}`).join(",");
      let titles;
      const got = await pages(10000, async (at) => { const r = await io.json(`${o.base}/api/fiscal_service/${treasuryId(ref.table)}?sort=record_date&page[size]=10000&page[number]=${at / 10000 + 1}${f ? `&filter=${f}` : ""}`); titles ??= r.meta?.labels; return { items: r.data ?? [], total: r.meta?.["total-count"] }; });
      const t = fromRecords(got);
      return { columns: t.columns, rows: t.rows.map((r) => r.map((v) => (v === "null" ? "" : v))), version: await this.version(o, ref, io).catch(() => null), titles };
    },
    version: async (o, ref, io) => (await io.json(`${o.base}/api/fiscal_service/${treasuryId(ref.table)}?sort=-record_date&page[size]=1`)).data?.[0]?.record_date ?? null,
  },
  nyfed: {
    list: NYFED,
    table: async (o, id) => ({ title: listed(NYFED, id, "rate"), vars: [free("start", "From (date)", { default: "2018-04-02" }), free("end", "Up to (date)")] }),
    ask: async (o, id, from, to, io) => { listed(NYFED, id, "rate"); return (await io.json(`${o.base}/${NYFED[id][0]}/${id}/search.json?startDate=${from}&endDate=${to}`)).refRates ?? []; },
    async rows(o, ref, io) {
      const r = await this.ask(o, ref.table, fullDay(date(ref, "start")) ?? "2018-04-02", fullDay(date(ref, "end"), true) ?? day(), io);
      return { ...fromRecords([...r].reverse()), version: await this.version(o, ref, io).catch(() => null) };
    },
    async version(o, ref, io) { return (await io.json(`${o.base}/${NYFED[ref.table][0]}/${ref.table}/last/1.json`)).refRates?.[0]?.effectiveDate ?? null; },
  },
  // Version 2 of its interface, without a key: version 1 leaves out the years that are asked and gives the last three.
  bls: {
    list: BLS,
    table: async (o, id) => { need(/^[A-Z0-9_#-]{8,30}$/.test(id), `'${id}' is no series of the BLS (such as LNS14000000)`); return { title: BLS[id] ?? `BLS series ${id}`, vars: [free("start", "From (year)", { default: String(year() - 9) }), free("end", "Up to (year)", { default: String(year()) })] }; },
    async rows(o, ref, io) {
      await this.table(o, ref.table);
      const a = Number((date(ref, "start") ?? String(year() - 9)).slice(0, 4)), b = Number((date(ref, "end") ?? String(year())).slice(0, 4)), rows = [];
      need(a <= b, `start ${a} is after end ${b}`);
      for (let y = a; y <= b; y += 10) {
        const r = await io.json(`${o.base}/${ref.table}?startyear=${y}&endyear=${Math.min(b, y + 9)}`);
        need(r.status === "REQUEST_SUCCEEDED", `the BLS answered: ${[].concat(r.message ?? "nothing").join(" ")}`);
        const got = r.Results?.series?.[0]?.data ?? [];
        need(got.length || !/invalid series|does not exist/i.test(String(r.message)), `the BLS has no series ${ref.table}`);
        for (const x of [...got].reverse()) rows.push([ref.table, BLS[ref.table] ?? "", x.year, x.period, /^M(0\d|1[0-2])$/.test(x.period) ? `${x.year}-${x.period.slice(1)}-01` : /^Q0[1-4]$/.test(x.period) ? `${x.year}-${String(Number(x.period.slice(2)) * 3 - 2).padStart(2, "0")}-01` : "", x.value === "-" ? "" : x.value]);
      }
      return { columns: ["series", "series_title", "year", "period", "date", "value"], rows, version: null };
    },
  },
  socrata: {
    async search(o, words, io) {
      const all = await allPages(1000, async (at) => { const r = await io.json(`https://api.us.socrata.com/api/catalog/v1?domains=${new URL(o.base).hostname}&q=${enc(words ?? "")}&limit=1000${at ? `&offset=${at}` : ""}&only=datasets`); return { items: r.results ?? [], total: r.resultSetSize }; });
      return all.filter((x) => openLicence(x.metadata?.license)).map((x) => ({ id: x.resource.id, label: x.resource.name, updated: x.resource.data_updated_at }));
    },
    view: (o, id, io) => io.json(`${o.base}/api/views/${socrataId(id)}.json`),
    async table(o, id, io) {
      const v = await this.view(o, id, io);
      return { title: v.name, about: String(v.description ?? "").slice(0, 400), updated: v.rowsUpdatedAt ? new Date(v.rowsUpdatedAt * 1000).toISOString() : undefined, licence: needOpen(v.license?.name, v.name), vars: columnVars(this.columns(v).map((c) => ({ id: c.fieldName, title: c.name }))), ...(v.attribution ? { attribution: `Source: ${v.attribution}` } : {}) };
    },
    columns: (v) => (v.columns ?? []).filter((c) => !c.fieldName.startsWith(":") && !/point|location|polygon|line/i.test(c.dataTypeName ?? "")),
    async rows(o, ref, io) {
      const v = await this.view(o, ref.table, io), cols = this.columns(v).map((c) => c.fieldName);
      needOpen(v.license?.name, v.name);
      for (const k of Object.keys(ref.filter ?? {})) need(cols.includes(k), `this dataset has no column '${k}'; it has ${cols.join(", ")}`);
      const where = Object.entries(ref.filter ?? {}).map(([k, x]) => `\`${k}\` in(${x.map(q$).join(",")})`).join(" AND "); // quoted: a column may be named group
      const got = await pages(50000, async (at) => ({ items: await io.json(`${o.base}/resource/${ref.table}.json?$limit=50000&$offset=${at}&$order=:id${where ? `&$where=${enc(where)}` : ""}`) }));
      return { ...fromRecords(got, cols), version: v.rowsUpdatedAt ? String(v.rowsUpdatedAt) : null, titles: Object.fromEntries(this.columns(v).map((c) => [c.fieldName, c.name])) };
    },
    async version(o, ref, io) { const v = await this.view(o, ref.table, io); return v.rowsUpdatedAt ? String(v.rowsUpdatedAt) : null; },
  },
  ods: {
    async search(o, words, io) {
      const all = await allPages(100, async (at) => { const r = await io.json(`${o.base}?limit=100${at ? `&offset=${at}` : ""}${words ? `&where=${enc(`search("${String(words).replace(/["\\]/g, " ")}")`)}` : ""}`); return { items: r.results ?? [], total: r.total_count }; });
      return all.map((x) => [x, x.metas?.default ?? {}]).filter(([, m]) => openLicence(m.license)).map(([x, m]) => ({ id: x.dataset_id, label: m.title ?? x.dataset_id, updated: m.data_processed ?? m.modified }));
    },
    meta: async (o, id, io) => { need(/^[a-z0-9_-]+$/i.test(id), `'${id}' is no dataset id`); const d = await io.json(`${o.base}/${id}`); return { ...(d.metas?.default ?? {}), fields: (d.fields ?? []).filter((f) => !/^geo/.test(f.type ?? "")) }; },
    async table(o, id, io) { const m = await this.meta(o, id, io); return { title: m.title ?? id, about: String(m.description ?? "").replace(/<[^>]*>/g, " ").slice(0, 400), updated: m.data_processed ?? m.modified, rows: m.records_count, licence: needOpen(m.license, m.title ?? id), vars: columnVars(m.fields.map((f) => ({ id: f.name, title: f.label }))), ...(m.publisher ? { attribution: `Source: ${m.publisher}, Qatar Open Data Portal` } : {}) }; },
    async rows(o, ref, io) {
      const m = await this.meta(o, ref.table, io);
      needOpen(m.license, m.title ?? ref.table);
      for (const k of Object.keys(ref.filter ?? {})) need(m.fields.some((f) => f.name === k), `this dataset has no column '${k}'; it has ${m.fields.map((f) => f.name).join(", ")}`);
      const where = Object.entries(ref.filter ?? {}).map(([k, v]) => `\`${k}\` in (${v.map((x) => JSON.stringify(x)).join(",")})`).join(" and ");
      const t = records(await io.text(`${o.base}/${ref.table}/exports/csv?delimiter=%2C&use_labels=false${where ? `&where=${enc(where)}` : ""}`));
      tooMany(t.rows.length);
      return { ...t, version: m.data_processed ?? m.modified ?? null, titles: Object.fromEntries(m.fields.map((f) => [f.name, f.label])) };
    },
    async version(o, ref, io) { const m = await this.meta(o, ref.table, io); return m.data_processed ?? m.modified ?? null; },
  },
  ckan: {
    async search(o, words, io) {
      const all = await allPages(1000, async (at) => { const r = await ckan(o, "package_search", { q: words ?? "", rows: 1000, ...(at ? { start: at } : {}), fq: `license_id:(${Object.keys(OPEN_ID).map((x) => `"${x}"`).join(" OR ")})` }, io); return { items: r.results ?? [], total: r.count }; });
      return all.filter((p) => openLicence(p.license_id)).flatMap((p) => (p.resources ?? []).filter((x) => x.datastore_active).map((x) => ({ id: x.id, label: p.resources.length > 1 && x.name && x.name !== p.title ? `${p.title}: ${x.name}` : p.title, updated: x.last_modified ?? p.metadata_modified })));
    },
    // A file and the dataset it belongs to, which states the licence.
    file: async (o, id, io) => { const x = await ckan(o, "resource_show", { id: uuid(id) }, io), p = await ckan(o, "package_show", { id: x.package_id }, io), title = p.resources?.length > 1 && x.name && x.name !== p.title ? `${p.title}: ${x.name}` : p.title; return { title, licence: needOpen(p.license_id, title), org: p.organization?.title, updated: x.last_modified ?? p.metadata_modified, notes: p.notes }; },
    async table(o, id, io) {
      const [f, d] = await Promise.all([this.file(o, id, io), ckan(o, "datastore_search", { resource_id: uuid(id), limit: 0 }, io)]);
      need(d.total !== 0, `the portal holds no rows of “${f.title}”: it could not read the file itself`);
      return { title: f.title, about: String(f.notes ?? "").slice(0, 400), updated: f.updated, licence: f.licence, rows: d.total, vars: columnVars(datastoreColumns(d).map((c) => ({ id: c }))), ...(f.org ? { attribution: `Source: ${f.org}, ${o.attribution.replace("Source: ", "")}` } : {}) };
    },
    async rows(o, ref, io) {
      const f = await this.file(o, ref.table, io);
      let columns;
      const got = await pages(32000, async (offset) => { const r = await ckan(o, "datastore_search", { resource_id: ref.table, limit: 32000, offset, ...(ref.filter ? { filters: JSON.stringify(ref.filter) } : {}) }, io); columns ??= datastoreColumns(r); return { items: r.records ?? [], total: r.total }; });
      return { ...fromRecords(got, columns), version: f.updated ?? null };
    },
    async version(o, ref, io) { return (await this.file(o, ref.table, io)).updated ?? null; },
  },
};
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
