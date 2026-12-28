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
// Quopt Studio MVP step 6: the workflow model behind the visual editor.
//
// Pure functions, no DOM, so they run in Node tests too. The editor holds one
// SPEC-002 workflow as a plain object and changes it only through these
// functions; what it saves is exactly toJSON(workflow). The compute Worker
// stays the judge of validity (pipeline.validate); checkLocal() only gives
// quick hints while editing.
//
// Parallel runs: splitWorkflow() turns one workflow plus a split
// ({step, column, values}) into one plain SPEC-002 workflow per value, each
// limited to rows where column == value. Every part is an ordinary workflow, so the
// pool runs them as independent tasks and the pipeline needs no new concept
// (ADR-0011: base plus overrides). mergeResults() puts the parts back together
// with the split column in front.

export const SCHEMA_VERSION = "1.0"; // pipelines (SPEC-002); scenario sets stay 0.1 (SPEC-003)
const STEP_FIELDS = ["id", "module", "version", "title", "inputs", "params"];
const TOP_FIELDS = ["schema_version", "id", "title", "description", "steps"];
export const SOURCE_MODULES = ["io.csv_source", "io.parquet_source"];

// ------------------------------------------------------------ module catalogue
// defs: SPEC-001 definitions (python/modules/*.json). Newest version per id.
export function latestDefs(defs) {
  const by = new Map();
  for (const d of defs) {
    const cur = by.get(d.id);
    if (!cur || cmpVersion(d.version, cur.version) > 0) by.set(d.id, d);
  }
  return [...by.values()].sort((a, b) => kindRank(a) - kindRank(b) || a.id.localeCompare(b.id));
}
const KIND_ORDER = ["source", "transform", "streaming", "combine", "in_memory"];
const kindRank = (d) => (KIND_ORDER.indexOf(d.kind === "blocks" ? "combine" : d.kind) + KIND_ORDER.length + 1) % (KIND_ORDER.length + 1);
export function cmpVersion(a, b) {
  const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
export const findDef = (defs, id, version) =>
  defs.find((d) => d.id === id && d.version === version) ?? null;
const anyDef = (defs, id) => latestDefs(defs.filter((d) => d.id === id))[0] ?? null;

// Default value of every parameter that has one, in schema order.
export function defaultParams(def) {
  const out = {};
  for (const [k, p] of Object.entries(def?.params?.properties ?? {})) {
    if ((def.params.required ?? []).includes(k)) out[k] = "default" in p ? structuredClone(p.default) : emptyOf(p);
  }
  return out;
}
function emptyOf(p) {
  const t = Array.isArray(p.type) ? p.type[0] : p.type;
  return t === "array" ? [] : t === "number" || t === "integer" ? 0 : t === "object" ? {} : "";
}

// ------------------------------------------------------------ workflow edits
export function newWorkflow(title = "New workflow") {
  return { schema_version: SCHEMA_VERSION, id: slug(title), title, steps: [] };
}

export function slug(s) {
  return String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "workflow";
}

// A step id that is not used yet: base, base_2, base_3, ...
export function uniqueId(steps, base) {
  const b = String(base).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "step";
  const used = new Set(steps.map((s) => s.id));
  if (!used.has(b)) return b;
  for (let i = 2; ; i++) if (!used.has(`${b}_${i}`)) return `${b}_${i}`;
}

const SHORT = { "io.csv_source": "source", "io.parquet_source": "source", "data.filter": "filter", "stats.describe": "describe", "data.head": "head", "data.join": "join" };

// Insert a step for module def at position `at` (default: the end). Its
// inputs are wired to the nearest earlier output of the same type.
export function addStep(wf, def, at = wf.steps.length) {
  const steps = wf.steps;
  const step = { id: uniqueId(steps, SHORT[def.id] ?? def.id.split(".").pop()), module: def.id, version: def.version };
  if (def.inputs.length) {
    step.inputs = {};
    const used = new Set(); // two inputs of one type (data.join: left, right) read two different steps
    for (const inp of def.inputs) {
      // A chart's table of titles (columns name and title) is for the person to connect: any other table makes the run fail.
      if (inp.optional && inp.name === "labels") continue;
      const src = nearestOutput(steps.slice(0, at), inp.type, wf.__defs, used) ?? nearestOutput(steps.slice(0, at), inp.type, wf.__defs);
      if (src) { step.inputs[inp.name] = src; used.add(src.split(".")[0]); }
    }
  }
  step.params = defaultParams(def);
  steps.splice(at, 0, step);
  return step;
}

// "<step>.<output>" of the last earlier step with an output of this type.
function nearestOutput(earlier, type, defs, skip = new Set()) {
  for (let i = earlier.length - 1; i >= 0; i--) {
    const s = earlier[i];
    if (skip.has(s.id)) continue;
    const d = defs ? findDef(defs, s.module, s.version) : null;
    const out = d ? d.outputs.find((o) => o.type === type) : { name: "data" };
    if (out) return `${s.id}.${out.name}`;
  }
  return null;
}

// Rename a step and every reference to it.
// Everything that names a step by its id follows: the inputs of other steps, what a dashboard,
// report or publication shows, and, with `model` (wf is then its pipeline), the main result, the
// guided tour and the list of steps its build recipe made.
export function renameStep(wf, oldId, newId, model = null) {
  if (oldId === newId) return true;
  if (!newId || /[.\s]/.test(newId) || wf.steps.some((s) => s.id === newId)) return false;
  for (const s of wf.steps) {
    if (s.id === oldId) s.id = newId;
    for (const [k, v] of Object.entries(s.inputs ?? {})) {
      if (typeof v === "string" && v.startsWith(`${oldId}.`)) s.inputs[k] = `${newId}${v.slice(oldId.length)}`;
    }
    if (Array.isArray(s.params?.items)) for (const it of s.params.items) if (it?.step === oldId) it.step = newId;
  }
  const a = model?.assistant, r = model?.recipe;
  if (a?.main_result === oldId || a?.main_result?.startsWith?.(`${oldId}.`)) a.main_result = `${newId}${a.main_result.slice(oldId.length)}`;
  for (const t of model?.notebook?.tour?.steps ?? []) if (t.object?.type === "step" && t.object.id === oldId) t.object.id = newId;
  if (Array.isArray(r?.steps)) r.steps = r.steps.map((id) => (id === oldId ? newId : id));
  return true;
}

// Remove a step. Later steps that used it are rewired to the removed step's
// own input when the types allow (filter removed: describe reads the source).
export function removeStep(wf, id) {
  const i = wf.steps.findIndex((s) => s.id === id);
  if (i < 0) return;
  const [gone] = wf.steps.splice(i, 1);
  const upstream = Object.values(gone.inputs ?? {})[0] ?? null;
  for (const s of wf.steps) {
    for (const [k, v] of Object.entries(s.inputs ?? {})) {
      if (typeof v === "string" && v.startsWith(`${id}.`)) {
        if (upstream) s.inputs[k] = upstream;
        else delete s.inputs[k];
      }
    }
  }
}

// Move a step up (-1) or down (+1). Refused when it would put a step before
// one of its inputs, because inputs may only refer to earlier steps.
export function moveStep(wf, id, delta) {
  const i = wf.steps.findIndex((s) => s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= wf.steps.length) return false;
  const [a, b] = delta < 0 ? [wf.steps[j], wf.steps[i]] : [wf.steps[i], wf.steps[j]];
  if (Object.values(b.inputs ?? {}).some((v) => String(v).startsWith(`${a.id}.`))) return false;
  [wf.steps[i], wf.steps[j]] = [wf.steps[j], wf.steps[i]];
  return true;
}

// Outputs of earlier steps an input may connect to: [{ref, label}].
export function inputChoices(wf, index, inputType, defs) {
  const out = [];
  for (const s of wf.steps.slice(0, index)) {
    const d = findDef(defs, s.module, s.version) ?? anyDef(defs, s.module);
    for (const o of d?.outputs ?? []) if (!inputType || o.type === inputType) out.push({ ref: `${s.id}.${o.name}`, label: `${s.id} → ${o.name}` });
  }
  return out;
}

// ------------------------------------------------------------ columns
// The dataset (data/catalog.json entry) a source step reads, by path.
export const datasetFor = (catalog, path) => catalog?.datasets?.find((d) => d.path === path) ?? null;

// Columns (with catalogue info when known) flowing into step `index`'s input:
// a source yields its listed columns (or all of the dataset's), data.filter
// passes on its listed columns, aggregating steps produce new tables whose
// columns are only known after a run (null).
export function columnsAt(wf, index, catalog) {
  const step = wf.steps[index];
  const ref = Object.values(step?.inputs ?? {})[0];
  if (!ref) return null;
  return columnsOut(wf, ref.split(".")[0], catalog);
}

export function columnsOut(wf, stepId, catalog, depth = 0) {
  const i = wf.steps.findIndex((s) => s.id === stepId);
  const s = wf.steps[i];
  if (!s || depth > 50) return null;
  const pick = (cols, names) => (names?.length ? names.map((n) => cols?.find((c) => c.name === n) ?? { name: n }) : cols);
  if (SOURCE_MODULES.includes(s.module)) {
    const ds = datasetFor(catalog, s.params?.path);
    return pick(ds?.columns ?? null, s.params?.columns);
  }
  if (s.module === "data.filter") {
    const up = Object.values(s.inputs ?? {})[0];
    return pick(up ? columnsOut(wf, up.split(".")[0], catalog, depth + 1) : null, s.params?.columns);
  }
  return null;
}

// All columns of the dataset behind step `index` (for where-conditions on a
// source, which may use columns that are not read).
export function datasetColumnsAt(wf, index, catalog) {
  for (let i = index, guard = 0; i >= 0 && guard < 50; guard++) {
    const s = wf.steps[i];
    if (SOURCE_MODULES.includes(s.module)) return datasetFor(catalog, s.params?.path)?.columns ?? null;
    const ref = Object.values(s.inputs ?? {})[0];
    if (!ref) return null;
    i = wf.steps.findIndex((x) => x.id === ref.split(".")[0]);
  }
  return null;
}

// ------------------------------------------------------------ JSON in / out
// The saved form: fields in SPEC-002 order, empty inputs left out.
export function toJSON(wf) {
  const out = {};
  for (const k of TOP_FIELDS) if (wf[k] !== undefined && wf[k] !== "") out[k] = k === "steps" ? wf.steps.map(stepJSON) : wf[k];
  for (const k of Object.keys(wf)) if (!TOP_FIELDS.includes(k) && !k.startsWith("__")) out[k] = wf[k]; // keep, so validation reports it
  return JSON.stringify(out, null, 2) + "\n";
}
function stepJSON(s) {
  const out = {};
  for (const k of STEP_FIELDS) {
    if (s[k] === undefined) continue;
    if (k === "inputs" && !Object.keys(s.inputs).length) continue;
    if (k === "title" && !s.title) continue;
    out[k] = s[k];
  }
  for (const k of Object.keys(s)) if (!STEP_FIELDS.includes(k)) out[k] = s[k];
  return out;
}

// Parse a workflow from text: a file, a paste, or the question page. Throws
// with a readable message when it is not a workflow at all; everything else
// (unknown modules, bad params) is left for the checks to report.
export function fromJSON(text) {
  let wf;
  try {
    wf = JSON.parse(text);
  } catch (err) {
    throw new Error(`not valid JSON: ${err.message}`);
  }
  if (wf && typeof wf === "object" && wf.workflow && typeof wf.workflow === "object") wf = wf.workflow; // {workflow: …} wrapper
  if (!wf || typeof wf !== "object" || Array.isArray(wf) || !Array.isArray(wf.steps)) throw new Error("not a workflow: there is no list 'steps'");
  wf.schema_version ??= SCHEMA_VERSION;
  wf.steps = wf.steps.map((s) => (s && typeof s === "object" ? s : { id: "?", module: "?" }));
  return wf;
}

// ------------------------------------------------------------ quick checks
// SPEC-002 §3 checks 1-4, in short, for hints next to each step. Returns
// {stepId|"": [messages]}. The Worker's validation stays authoritative.
export function checkLocal(wf, defs, catalog = null) {
  const out = {};
  const add = (id, msg) => (out[id] ??= []).push(msg);
  if (!wf.steps.length) add("", "The workflow has no steps yet. Add a source first.");
  const seen = new Map(); // id -> def
  wf.steps.forEach((s, i) => {
    const id = s.id;
    if (!id || /[.\s]/.test(id)) add(id ?? "", "The step name may not be empty or contain dots or spaces.");
    if (seen.has(id)) add(id, `The name '${id}' is used twice.`);
    const def = findDef(defs, s.module, s.version);
    if (!def) {
      const other = anyDef(defs, s.module);
      add(id, other ? `Module ${s.module} has no version ${s.version}; available: ${other.version}.` : `Unknown module ${s.module}.`);
      seen.set(id, null);
      return;
    }
    for (const inp of def.inputs) {
      const ref = s.inputs?.[inp.name];
      if (!ref) { if (!inp.optional) add(id, `Input '${inp.name}' is not connected.`); continue; }
      const [from, outName] = String(ref).split(".");
      if (!seen.has(from)) { add(id, `Input '${inp.name}' must come from an earlier step ('${from}' is not before this step).`); continue; }
      const fd = seen.get(from);
      const o = fd?.outputs.find((x) => x.name === outName);
      if (fd && !o) add(id, `Step '${from}' has no output '${outName}'.`);
      else if (o && o.type !== inp.type) add(id, `Input '${inp.name}' needs ${inp.type}, '${ref}' gives ${o.type}.`);
    }
    const props = def.params?.properties ?? {};
    for (const r of def.params?.required ?? []) {
      const v = s.params?.[r];
      if (v === undefined || v === "") add(id, `Parameter '${r}' is required.`);
    }
    for (const k of Object.keys(s.params ?? {})) if (!(k in props)) add(id, `Unknown parameter '${k}'.`);
    // Column names against the catalogue, when it knows them.
    const known = SOURCE_MODULES.includes(s.module) ? datasetFor(catalog, s.params?.path)?.columns : columnsAt(wf, i, catalog);
    if (SOURCE_MODULES.includes(s.module) && s.params?.path && catalog && !datasetFor(catalog, s.params.path)) {
      add(id, `The file ${s.params.path} is not in the dataset catalogue; column names cannot be checked here.`);
    }
    if (known) {
      const names = new Set(known.map((c) => c.name));
      const all = SOURCE_MODULES.includes(s.module) ? names : new Set((datasetColumnsAt(wf, i, catalog) ?? known).map((c) => c.name));
      const used = [...(s.params?.columns ?? []), ...(typeof s.params?.group_by === "string" ? [s.params.group_by] : [])];
      for (const c of used) if (!names.has(c)) add(id, `Column '${c}' is not available here.`);
      for (const w of s.params?.where ?? []) {
        const pool = s.module === "io.parquet_source" ? all : names;
        if (w?.column && !pool.has(w.column)) add(id, `Condition on '${w.column}': column not available here.`);
      }
    }
    seen.set(id, def);
  });
  return out;
}

// ------------------------------------------------------------ parallel split
// Columns a workflow can be split on: columns of its (first) source with a
// short list of values in the catalogue, e.g. a year column 2017-2025.
export function splitCandidates(wf, catalog, maxValues = 64) {
  const src = wf.steps.find((s) => SOURCE_MODULES.includes(s.module));
  const ds = src ? datasetFor(catalog, src.params?.path) : null;
  return (ds?.columns ?? []).filter((c) => Array.isArray(c.values) && c.values.length > 1 && c.values.length <= maxValues);
}

// Where a split on `column` goes: the step whose `where` gets column == value.
// io.parquet_source if the source is Parquet (DuckDB then skips the row groups
// of other values); otherwise the first data.filter that reads the source
// directly. Returns {step, changes} or {error}. `changes` lists what had to be
// adjusted in the base workflow (the column added to the source's column
// list), already applied to wf.
export function prepareSplit(wf, column) {
  const srcs = wf.steps.filter((s) => SOURCE_MODULES.includes(s.module));
  if (srcs.length !== 1) return { error: srcs.length ? "Splitting works on workflows with one source." : "The workflow has no source step." };
  const src = srcs[0];
  const changes = [];
  if (src.module === "io.parquet_source") return { step: src.id, changes };
  const f = wf.steps.find((s) => s.module === "data.filter" && Object.values(s.inputs ?? {}).includes(`${src.id}.data`));
  if (!f) return { error: "A CSV source cannot filter while reading. Add a 'Filter rows and columns' step right after the source; the split goes there." };
  if (src.params?.columns?.length && !src.params.columns.includes(column)) {
    src.params.columns = [...src.params.columns, column];
    changes.push(`Column '${column}' added to the columns read by '${src.id}'.`);
  }
  return { step: f.id, changes };
}

// One plain SPEC-002 workflow per value: {column, op: "==", value} appended to
// the `where` of split.step. Same result as expandScenarioSet() of step 5 for
// a scenario set with "partition" (SPEC-003). Returns [{value, label, workflow}].
export function splitWorkflow(wf, split) {
  const { step, column, values } = split;
  const i = wf.steps.findIndex((s) => s.id === step);
  if (i < 0) throw new Error(`split step '${step}' is not in the workflow`);
  return values.map((value) => {
    const part = structuredClone(stripPrivate(wf));
    part.id = `${wf.id || "workflow"}--${slug(column)}-${slug(String(value))}`;
    if (wf.title) part.title = `${wf.title} (${column} = ${value})`;
    const s = part.steps[i];
    s.params = { ...s.params, where: [...(s.params?.where ?? []), { column, op: "==", value }] };
    return { value, label: `${column} = ${value}`, workflow: part };
  });
}

// Scenario set (SPEC-003, step 5) for a workflow with a split: what the editor
// saves when "run per value" is on. A plain workflow is saved as it is.
export function toScenarioSet(wf, split) {
  const base = JSON.parse(toJSON(wf));
  return JSON.stringify({
    schema_version: "0.1", type: "scenario_set", id: `${base.id || "workflow"}-per-${slug(split.column)}`,
    title: `${base.title || base.id || "Workflow"}, per ${split.column}`,
    base, partition: { step: split.step, column: split.column, values: split.values },
  }, null, 2) + "\n";
}

// Opened file: a workflow, or a scenario set with a partition. Returns
// {workflow, split|null, note}. Other scenario sets (list, Monte Carlo) open
// their base workflow, with a note.
export function openDocument(text) {
  let doc;
  try { doc = JSON.parse(text); } catch (err) { throw new Error(`not valid JSON: ${err.message}`); }
  if (doc?.type === "scenario_set") {
    if (!doc.base) throw new Error("scenario set without 'base' workflow");
    const workflow = fromJSON(JSON.stringify(doc.base));
    if (doc.partition) return { workflow, split: { ...doc.partition }, note: "" };
    return { workflow, split: null, note: "This scenario set has scenarios or Monte Carlo draws; the editor shows and runs its base workflow only." };
  }
  return { workflow: fromJSON(text), split: null, note: "" };
}

function stripPrivate(wf) {
  const out = {};
  for (const [k, v] of Object.entries(wf)) if (!k.startsWith("__")) out[k] = v;
  return out;
}

// Results of the parts as one result: per table key, rows of every part with
// the split value as the first column, in the order of the values. A part
// that failed is listed in `failed`.
export function mergeResults(parts, column) {
  const tables = {};
  const failed = [];
  for (const { value, result } of parts) {
    if (!result || result.errors) { failed.push({ value, errors: result?.errors ?? ["no result"] }); continue; }
    for (const [key, t] of Object.entries({ ...result.tables })) {
      const m = (tables[key] ??= { schema: [{ name: column, type: typeof value === "number" ? "number" : "string" }, ...t.schema], rows: [], num_rows: 0 });
      for (const r of t.rows) m.rows.push([value, ...r]);
      m.num_rows += t.num_rows;
    }
  }
  return { tables, failed };
}

// Timeline of a parallel run: per worker the tasks it ran, start/end in
// seconds from the run's start. tasks: [{label, worker, start, end, state}].
export function timelineStats(tasks) {
  const done = tasks.filter((t) => t.end != null && t.start != null);
  if (!done.length) return { wall: 0, busy: 0, speedup: 0, workers: 0 };
  const t0 = Math.min(...done.map((t) => t.start));
  const wall = Math.max(...done.map((t) => t.end)) - t0;
  const busy = done.reduce((a, t) => a + (t.end - t.start), 0);
  return { wall, busy, speedup: wall > 0 ? busy / wall : 0, workers: new Set(done.map((t) => t.worker)).size };
}

// Workers to offer: 1 to cores - 1 (owner's rule), at least 1.
export function workerRange(cores) {
  const max = Math.max(1, (Number(cores) || 2) - 1);
  return { min: 1, max, initial: Math.min(max, 4) };
}
