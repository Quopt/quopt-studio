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
// Quopt Studio model file (.qs), SPEC-004 / ADR-0019. Pure functions, no DOM.
// Tested in Node: tests/model-file.test.mjs.
import { PROFILES, dataUrl, SDMX_HINT } from "./sdmx.js";
import { dataUrl as cbsDataUrl } from "./cbs.js";
import { dataUrl as worldBankDataUrl } from "./worldbank.js";
import { dataUrl as owidDataUrl } from "./owid.js";
import { dataUrl as openDataUrl } from "./open-data.js";
import { dataUrl as jsonstatDataUrl } from "./jsonstat.js";
import { sourceFor, isMap, overviewProblem } from "./map-service.js";
import { termsOf, termsText } from "./data-terms.js";
import { PARKED_SOURCES, parkedSource } from "./data-sources.js";
import { mappingProblems } from "./compare.js";
import { checkStory } from "./story.js";
import { checkSliders } from "./sliders.js";
import { checkTime } from "./time.js";
import { checkRefresh } from "./refresh.js";
import { checkColumnNames } from "./column-names.js";

// Format 1.0 (ROADMAP A29, owner 2026-12-18): the key is `qs_model`. Files of
// format 0.1 (key `statsnow_model`, from the old product name) are migrated
// when they are opened; a file of a newer format gives a clear message.
export const FORMAT = "1.0";
export const PIPELINE_VERSION = "1.0"; // a pipeline's schema_version (SPEC-002)
export const SIZES = ["XS", "S", "M"];
const TOP = ["_copyright", "qs_model", "id", "title", "version", "assistant", "data", "catalogues", "variants", "scenarios", "mappings", "pipeline", "analyses", "recipe", "notebook", "provenance"];

export function newModel(pipeline, { id, title } = {}) {
  return {
    qs_model: FORMAT,
    id: id || pipeline?.id || "model",
    title: title || pipeline?.title || "Model",
    version: 1,
    data: {},
    pipeline,
    analyses: [],
  };
}

// Parse a .qs text. Throws with a readable message if it is not a model at all,
// or if it was made by a newer Quopt Studio. Older formats are migrated: the
// note says so.
export function parseModel(text) {
  let m;
  try { m = JSON.parse(text); } catch (e) { throw new Error(`not valid JSON: ${e.message}`); }
  if (!m || typeof m !== "object" || Array.isArray(m)) throw new Error("a model file must be a JSON object");
  if (m.qs_model === undefined && m.statsnow_model === undefined && Array.isArray(m.steps)) {
    // A plain SPEC-002 workflow: wrap it, so old files open as models.
    return { model: newModel(upgradePipeline(m)), note: "This was a plain workflow; it is opened as a model without named data." };
  }
  // A model no longer sets the assistant size (owner, 2026-12-20): an older file's
  // assistant.preferred_size is dropped, so saving it again leaves it out.
  if (m.assistant && typeof m.assistant === "object") { delete m.assistant.preferred_size; if (!Object.keys(m.assistant).length) delete m.assistant; }
  return migrateModel(m);
}

// "1.0" -> [1, 0]; anything else -> null.
const parseVersion = (v) => (typeof v === "string" && /^\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null);

// Bring a parsed model object to the current format. Returns { model, note }.
// Format 0.1 -> 1.0: the key `statsnow_model` becomes `qs_model`, and the
// schema_version of the pipeline and every analysis becomes 1.0; nothing else
// changed between the two.
export function migrateModel(m) {
  if (m.qs_model === undefined && m.statsnow_model === "0.1") {
    const { statsnow_model: _old, _copyright, ...rest } = m;
    const out = { ...(_copyright !== undefined ? { _copyright } : {}), qs_model: FORMAT, ...rest };
    if (out.pipeline) out.pipeline = upgradePipeline(out.pipeline);
    if (Array.isArray(out.analyses)) out.analyses = out.analyses.map((a) => (a?.pipeline ? { ...a, pipeline: upgradePipeline(a.pipeline) } : a));
    return { model: out, note: "This model was saved in format 0.1 and is upgraded to format 1.0; saving it writes 1.0." };
  }
  if (m.qs_model === undefined) {
    if (m.statsnow_model !== undefined) throw new Error(`unknown model format ${JSON.stringify(m.statsnow_model)} (format 0.1 and 1.0 can be read)`);
    throw new Error("this is not a Quopt Studio model: the key \"qs_model\" is missing");
  }
  const v = parseVersion(m.qs_model), want = parseVersion(FORMAT);
  if (!v) throw new Error(`unknown model format ${JSON.stringify(m.qs_model)} (expected "${FORMAT}")`);
  if (v[0] > want[0] || (v[0] === want[0] && v[1] > want[1])) {
    throw new Error(`this model was saved by a newer Quopt Studio (format ${m.qs_model}); this version reads format ${FORMAT} and older. Open it in the newer version, or update Quopt Studio.`);
  }
  if (v[0] < want[0]) throw new Error(`unknown model format ${JSON.stringify(m.qs_model)} (format 0.1 and 1.0 can be read)`);
  return { model: m, note: "" };
}

// A pipeline (SPEC-002) of schema_version 0.1 is the same as 1.0.
export function upgradePipeline(p) {
  return p && typeof p === "object" && (p.schema_version === "0.1" || p.schema_version === undefined) ? { ...p, schema_version: PIPELINE_VERSION } : p;
}

// SPEC-004 §3. Returns a list of problems (empty when valid).
export function checkModel(m) {
  const errs = [];
  for (const k of ["id", "title"]) if (typeof m[k] !== "string" || !m[k]) errs.push(`'${k}' must be a non-empty string`);
  if (!Number.isInteger(m.version) || m.version < 1) errs.push("'version' must be a whole number ≥ 1");
  const data = m.data ?? {};
  if (typeof data !== "object" || Array.isArray(data)) errs.push("'data' must be an object of named sources");
  for (const [name, d] of Object.entries(data)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) errs.push(`data '${name}': names are letters, digits and _`);
    const has = ["source", "embedded"].filter((k) => d?.[k] !== undefined);
    if (has.length !== 1) { errs.push(`data '${name}': give exactly one of 'source' or 'embedded'`); continue; }
    if (d.bytes !== undefined && !(Number.isInteger(d.bytes) && d.bytes >= 0)) errs.push(`data '${name}': bytes must be a whole number ≥ 0`);
    if (d.fingerprint !== undefined && typeof d.fingerprint !== "string") errs.push(`data '${name}': fingerprint must be a string`);
    if (d.source !== undefined) {
      const s = String(d.source);
      const url = /^https:\/\//.test(s);
      if (!url && !isUpload(s) && (/^[a-z]+:/i.test(s) || s.startsWith("/") || s.split(/[\\/]/).includes(".."))) errs.push(`data '${name}': source must be a relative path without '..' or an https:// URL`);
      const parked = parkedSource(s); // a source that is parked has no address to compare with (data-sources.js)
      if (d.sdmx !== undefined && !parked) { // a typed SDMX reference (SPEC-004 §2e): the source follows from it
        let want = null;
        try { want = dataUrl(d.sdmx); } catch (e) { errs.push(`data '${name}': ${e.message}`); }
        if (want && want !== s) errs.push(`data '${name}': source does not match its sdmx reference (expected ${want})`);
      }
      if (d.jsonstat !== undefined && !parked) { // a typed JSON-stat reference (A10): the source follows from it
        let want = null;
        try { want = jsonstatDataUrl(d.jsonstat); } catch (e) { errs.push(`data '${name}': ${e.message}`); }
        if (want && want !== s) errs.push(`data '${name}': source does not match its jsonstat reference (expected ${want})`);
      }
      if (d.cbs !== undefined) { // a typed CBS reference (A9c): the source follows from it
        let want = null;
        try { want = cbsDataUrl(d.cbs); } catch (e) { errs.push(`data '${name}': ${e.message}`); }
        if (want && want !== s) errs.push(`data '${name}': source does not match its cbs reference (expected ${want})`);
      }
      if (d.worldbank !== undefined) { // a typed World Bank reference (worldbank.js): the source follows from it
        let want = null;
        try { want = worldBankDataUrl(d.worldbank); } catch (e) { errs.push(`data '${name}': ${e.message}`); }
        if (want && want !== s) errs.push(`data '${name}': source does not match its worldbank reference (expected ${want})`);
      }
      if (d.owid !== undefined) { // a typed reference to a chart of Our World in Data (owid.js): the source follows from it
        let want = null;
        try { want = owidDataUrl(d.owid); } catch (e) { errs.push(`data '${name}': ${e.message}`); }
        if (want && want !== s) errs.push(`data '${name}': source does not match its owid reference (expected ${want})`);
      }
      if (d.opendata !== undefined && !parked) { // a typed reference to another public source (open-data.js): the source follows from it
        let want = null;
        try { want = openDataUrl(d.opendata); } catch (e) { errs.push(`data '${name}': ${e.message}`); }
        if (want && want !== s) errs.push(`data '${name}': source does not match its opendata reference (expected ${want})`);
      }
      if (d.map_service !== undefined) { // a map service (map-service.js): the source follows from it and from the area of the notebook
        let want = null;
        try { want = sourceFor(d.map_service, m.notebook?.area); } catch (e) { errs.push(`data '${name}': ${e.message}`); }
        if (want && want !== s) errs.push(`data '${name}': source does not match its map_service and notebook.area`);
        if (d.overview !== undefined && overviewProblem(d.overview)) errs.push(`data '${name}': overview ${overviewProblem(d.overview)}`);
      }
    } else {
      const e = d.embedded;
      if (!Array.isArray(e?.columns) || !Array.isArray(e?.rows) || e.rows.some((r) => !Array.isArray(r) || r.length !== e.columns.length)) errs.push(`data '${name}': embedded needs columns and rows of equal length`);
    }
  }
  if (!m.pipeline || !Array.isArray(m.pipeline.steps)) errs.push("'pipeline' must be a workflow with steps");
  else for (const s of m.pipeline.steps) {
    const n = s.params?.data;
    if (n !== undefined && !(n in data)) errs.push(`step '${s.id}': data '${n}' is not in the model's data`);
  }
  for (const [cn, c] of Object.entries(m.catalogues ?? {})) {
    if (!PROFILES[String(c?.sdmx?.provider ?? "").toUpperCase()] && !PARKED_SOURCES.some((s) => s.code === String(c?.sdmx?.provider ?? "").toUpperCase())) errs.push(`catalogue '${cn}': sdmx.provider must be one of ${Object.keys(PROFILES).join(", ")}`);
  }
  // Variants and scenarios (ADR-0023, SPEC-004 §2d).
  for (const [vn, v] of Object.entries(m.variants ?? {})) {
    const e = data[v?.of]?.embedded;
    if (!(v?.of in data)) { errs.push(`variant '${vn}': data '${v?.of}' is not in the model's data`); continue; }
    if (!e) { errs.push(`variant '${vn}': only data stored in the model file (embedded) can have variants so far`); continue; }
    const cols = e.columns.map(colName);
    for (const c of v.changes ?? []) {
      if (!cols.includes(c.column)) errs.push(`variant '${vn}': column '${c.column}' is not in '${v.of}'`);
      if (findRow(e, c) < 0) errs.push(`variant '${vn}': no row ${c.match ? JSON.stringify(c.match) : c.row} in '${v.of}'`);
    }
  }
  for (const [sn, sc] of Object.entries(m.scenarios ?? {})) {
    const of = new Set();
    for (const vn of sc?.variants ?? []) {
      if (!m.variants?.[vn]) errs.push(`scenario '${sn}': variant '${vn}' does not exist`);
      else if (of.has(m.variants[vn].of)) errs.push(`scenario '${sn}': two variants of '${m.variants[vn].of}'`);
      else of.add(m.variants[vn].of);
    }
  }
  errs.push(...checkColumnNames(data)); // readable names of columns (A49)
  errs.push(...mappingProblems(m)); // concepts and relations (A10b, ADR-0036)
  // A guided tour in the saved notebook (A12): steps with a title, text and an optional action.
  const tour = m.notebook?.tour;
  if (tour != null) {
    if (!Array.isArray(tour.steps) || !tour.steps.length) errs.push("notebook.tour needs a list of steps");
    else tour.steps.forEach((s, i) => {
      if (!s?.title || typeof s.title !== "string") errs.push(`tour step ${i + 1}: needs a title`);
      if (s?.action != null && !["ask", "run", "goto"].includes(s.action)) errs.push(`tour step ${i + 1}: action is ask, run or goto`);
      if (s?.action === "ask" && !s.ask) errs.push(`tour step ${i + 1}: an ask step needs its question (ask)`);
      if (s?.action === "goto" && !/^#[a-z]+$/.test(s.goto ?? "")) errs.push(`tour step ${i + 1}: goto is a page such as #pipeline`);
      if (s?.object?.type === "step" && !m.pipeline?.steps?.some((x) => x.id === s.object.id)) errs.push(`tour step ${i + 1}: step '${s.object.id}' is not in the pipeline`);
    });
  }
  errs.push(...checkStory(m), ...checkSliders(m), ...checkTime(m), ...checkRefresh(m)); // the notebook as a story and what a reader sees (ADR-0039)
  for (const a of m.analyses ?? []) {
    if (!a.pipeline || !Array.isArray(a.pipeline.steps)) errs.push(`analysis '${a.id}': needs a pipeline`);
    if (a.origin !== undefined && !["question", "hand"].includes(a.origin)) errs.push(`analysis '${a.id}': origin is question or hand`);
  }
  return errs;
}

// SPEC-004 §4: fixed key order, two-space indentation, newline at the end.
// Private fields (starting with "__") are dropped; unknown fields are kept.
export function serializeModel(m) {
  const clean = (v) => {
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === "object") {
      const o = {};
      for (const k of Object.keys(v)) if (!k.startsWith("__")) o[k] = clean(v[k]);
      return o;
    }
    return v;
  };
  const c = clean(m);
  const out = {};
  for (const k of TOP) if (c[k] !== undefined) out[k] = c[k];
  for (const k of Object.keys(c)) if (!TOP.includes(k)) out[k] = c[k];
  return JSON.stringify(out, null, 2) + "\n";
}

// Resolve a data source to an address the compute Worker can read: relative
// paths are relative to the model file; the Worker reads relative to the
// workspace root. baseDir is the model file's folder relative to the root
// ("" for a model at the root, "models/woz/" for one in a folder).
export function resolveSource(src, baseDir = "") {
  if (/^https:\/\//.test(src)) return src;
  const parts = (baseDir + src).split("/");
  const out = [];
  for (const p of parts) { if (p === "" || p === ".") continue; if (p === "..") out.pop(); else out.push(p); }
  return out.join("/");
}

export const isRemote = (src) => /^https:\/\//.test(String(src ?? ""));
// A file the person added from their own computer (A9c): kept in this browser
// (the data cache); on another computer it is dropped again on the Data page.
export const isUpload = (src) => /^upload:[^/\\:*?"<>|]{1,160}\.(csv|txt|xlsx|parquet|sav|zsav|dta)$/i.test(String(src ?? ""));

// The path a referenced (https) dataset gets inside the Worker (ADR-0022):
// remote/<name><extension of the URL>, so modules still see .csv or .parquet.
export function refPath(name, url) {
  if (String(url).endsWith(SDMX_HINT)) return `remote/${name}.csv`; // an SDMX answer is SDMX-CSV (ADR-0032)
  if (isMap(url)) return `remote/${name}.csv`; // a map service: its answers become one CSV in the page
  let ext = "";
  try { ext = (/\.[A-Za-z0-9]{1,8}$/.exec(new URL(url).pathname) ?? [""])[0].toLowerCase(); } catch { /* keep "" */ }
  return `remote/${name}${ext}`;
}

// The dataset fingerprint of a reference: the address plus the version and
// size the model recorded (updated by the page when the source changes).
export const refFingerprint = (d) => `remote:${d.source}#${d.fingerprint ?? ""}:${d.bytes ?? ""}`;

// Where a data source is read from: {path} for the Worker, plus {url} for an
// https reference.
export function sourceOf(name, d, baseDir = "") {
  if (isRemote(d.source)) return { path: refPath(name, d.source), url: d.source };
  if (isUpload(d.source)) return { path: `remote/upload/${name}/${String(d.source).slice(7)}`, url: d.source };
  return { path: resolveSource(d.source, baseDir) };
}

// The pipeline as the Worker runs it: every `data: <name>` with a source becomes
// a `path`; embedded data becomes the table itself (`table`, io.embedded_source).
// An https source becomes a path under remote/ plus an entry in wf.refs
// (SPEC-002 §11), which tells the Worker where the bytes are and fixes the
// dataset fingerprint.
// The data sources a step's result comes from: every model data set read by a
// step upstream of it, with licence and attribution (A28: CC BY sources are named
// on charts and in exports).
export function sourcesFor(pipeline, model, stepId) {
  const steps = pipeline?.steps ?? [], seen = new Set(), names = new Set();
  const walk = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const s = steps.find((x) => x.id === id);
    if (!s) return;
    if (s.params?.data !== undefined) names.add(s.params.data);
    for (const ref of Object.values(s.inputs ?? {}).flat()) if (typeof ref === "string") walk(ref.split(".")[0]);
  };
  walk(stepId);
  return [...names].map((n) => [n, model?.data?.[n]]).filter(([, d]) => d).map(([n, d]) => ({
    title: d.title || n, licence: d.licence ?? "", attribution: d.attribution ?? "", ...(d.licence ? { terms: termsText(termsOf(d)) } : {}),
    source: typeof d.source === "string" ? d.source : d.url ?? (d.embedded ? "embedded in the model" : ""),
  }));
}

// Code of code.python steps that the person approved on this computer
// (ADR-0013, A19); the page fills it from its stored hashes. A model file
// cannot approve its own code: runnable() drops any `approved` it carries.
export const codeApprovals = new Set();
// The steps that run code a person wrote or an assistant generated (A19, A21).
export const CODE_MODULES = new Set(["code.python", "code.generated"]);

export function runnable(pipeline, model, baseDir = "") {
  const wf = JSON.parse(JSON.stringify(pipeline));
  for (const s of wf.steps) {
    if (!CODE_MODULES.has(s.module)) continue;
    const p = { ...(s.params ?? {}) };
    delete p.approved;
    if (codeApprovals.has(p.code ?? "")) p.approved = true;
    s.params = p;
  }
  for (const s of wf.steps) { // an export names its sources unless the person did (A28)
    if (s.module === "out.export" && !(s.params?.sources?.length)) {
      const src = sourcesFor(pipeline, model, s.id).filter((x) => x.licence || x.attribution);
      if (src.length) s.params = { ...(s.params ?? {}), sources: src };
    }
  }
  for (const s of wf.steps) {
    const n = s.params?.data;
    if (n === undefined) continue;
    const d = model.data?.[n];
    if (d?.source !== undefined) {
      const src = sourceOf(n, d, baseDir);
      s.params.path = src.path;
      delete s.params.data;
      if (src.url) (wf.refs ??= {})[src.path] = { url: src.url, fingerprint: refFingerprint(d) };
    } else if (d?.embedded) { s.params.table = d.embedded; delete s.params.data; } // io.embedded_source (7b)
  }
  return wf;
}

// The model's data sources as dataset records for the page (catalogue shape,
// ADR-0010): statistics at rest come from the model file itself.
export function modelDatasets(model, baseDir = "") {
  const out = [];
  for (const [name, d] of Object.entries(model?.data ?? {})) {
    if (d?.source === undefined) continue;
    const src = sourceOf(name, d, baseDir);
    out.push({ id: name, name, title: d.title || name, description: d.description, path: src.path, url: src.url,
      source: d.source, format: d.format, rows: d.rows ?? null, bytes: d.bytes ?? null, fingerprint: d.fingerprint,
      columns: d.columns ?? [], notes: d.notes ?? [], delimiter: d.delimiter, missing_values: d.missing_values, sheet: d.sheet, header_row: d.header_row,
      ...(d.sdmx ? { sdmx: d.sdmx, definition: d.definition, licence: d.licence, attribution: d.attribution } : {}),
      ...(d.cbs ? { cbs: d.cbs, definition: d.definition, licence: d.licence, attribution: d.attribution } : {}),
      ...(d.jsonstat ? { jsonstat: d.jsonstat, definition: d.definition, licence: d.licence, attribution: d.attribution } : {}),
      ...(d.worldbank ? { worldbank: d.worldbank, definition: d.definition, licence: d.licence, attribution: d.attribution } : {}),
      ...(d.owid ? { owid: d.owid, definition: d.definition, licence: d.licence, attribution: d.attribution } : {}),
      ...(d.opendata ? { opendata: d.opendata, definition: d.definition, licence: d.licence, attribution: d.attribution } : {}),
      ...(d.map_service ? { map_service: d.map_service, definition: d.definition, licence: d.licence, attribution: d.attribution } : {}) });
  }
  return out;
}


// ------------------------------------------------------------ variants and scenarios (ADR-0023, ADR-0032)
// A variant changes cells of one embedded table: only the differences are
// stored. A change names its row by key values ({"match": {"name": "nri"}})
// when the variant has a key, else by position ({"row": 12}). A scenario is a
// set of variants, at most one per table; the base is the model itself.
const colName = (c) => (typeof c === "string" ? c : c.name);
export function findRow(embedded, change) {
  const cols = embedded.columns.map(colName);
  if (change.match) return embedded.rows.findIndex((r) => Object.entries(change.match).every(([k, v]) => r[cols.indexOf(k)] === v));
  return Number.isInteger(change.row) && change.row >= 0 && change.row < embedded.rows.length ? change.row : -1;
}
export function applyVariant(embedded, variant) {
  const cols = embedded.columns.map(colName);
  const rows = embedded.rows.map((r) => r.slice());
  for (const c of variant?.changes ?? []) {
    const i = findRow(embedded, c), k = cols.indexOf(c.column);
    if (i >= 0 && k >= 0) rows[i][k] = c.value;
  }
  return { ...embedded, rows };
}
// The model as a scenario sees it: its embedded tables with the scenario's variants applied.
export function scenarioModel(model, name) {
  const sc = model.scenarios?.[name];
  if (!sc) throw new Error(`no scenario '${name}'`);
  const data = { ...model.data };
  for (const vn of sc.variants ?? []) {
    const v = model.variants?.[vn];
    if (!v || !data[v.of]?.embedded) throw new Error(`scenario '${name}': variant '${vn}' cannot be applied`);
    data[v.of] = { ...data[v.of], embedded: applyVariant(data[v.of].embedded, v) };
  }
  return { ...model, data };
}
// Record one edited cell in a variant (returns the new variant). The key, when
// the variant has one, names the row; a value back to the original removes the change.
export function setCell(variant, embedded, rowIndex, column, value) {
  const cols = embedded.columns.map(colName);
  const key = variant.key ?? [];
  const match = key.length ? Object.fromEntries(key.map((k) => [k, embedded.rows[rowIndex][cols.indexOf(k)]])) : null;
  const same = (c) => c.column === column && (match ? JSON.stringify(c.match) === JSON.stringify(match) : c.row === rowIndex);
  const changes = (variant.changes ?? []).filter((c) => !same(c));
  const was = embedded.rows[rowIndex][cols.indexOf(column)];
  if (value !== was) changes.push({ ...(match ? { match } : { row: rowIndex }), column, value, was });
  return { ...variant, changes };
}
// A good key for a table: the first text column whose values are all different.
export function suggestKey(embedded) {
  const cols = embedded.columns.map(colName);
  for (let k = 0; k < cols.length; k++) {
    const vals = embedded.rows.map((r) => r[k]);
    if (vals.every((v) => typeof v === "string") && new Set(vals).size === vals.length) return [cols[k]];
  }
  return [];
}
