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
import { rx, words, language } from "../locales/index.js";
import { OLD_KINDS, OLD_LABELS } from "./legacy-0.1.js";
//
// Quopt Studio MVP step 3: everything around the language model that is plain
// logic, without WebGPU or a model, so it can be tested in Node:
//
//   systemPrompt(modules, dataset)   the instructions and context for the model
//   workflowSchema(modules, dataset) JSON Schema for constrained decoding: the
//                                    model can only produce JSON of this shape
//   parseModelOutput(text)           text -> object, with a readable error
//   complete(workflow, dataset)      fill in source settings from the catalog,
//                                    add columns later steps need (each change
//                                    is reported as a note)
//   lint(workflow, dataset)          checks that need the data's meaning, not
//                                    only its schema (warnings)
//
// The model only writes JSON (ADR-0012). The structural check of a workflow is
// always the Python validation in the compute Worker (SPEC-002 §3), the same
// code that runs it; nothing here replaces that.
//
// `modules` is the module catalogue the compute Worker reports (SPEC-001
// definitions). `dataset` is one entry of data/catalog.json.

const NUMBER = "number";
const STRING = "string";
const MAX_VALUES_IN_PROMPT = 30;
// Larger value lists (e.g. 421 region names) make the grammar slow to apply at
// every token; those values are checked afterwards by lint() instead.
const MAX_VALUES_IN_SCHEMA = 60;

// ------------------------------------------------------------------ columns
export function promptColumns(ds) {
  const hide = new Set(ds.hide_columns_in_prompt ?? []);
  const only = ds.prompt_columns ? new Set(ds.prompt_columns) : null;
  return ds.columns.filter((c) => (only ? only.has(c.name) : !hide.has(c.name)));
}

const column = (ds, name) => ds.columns.find((c) => c.name === name);

// ------------------------------------------------------------------ prompt
function describeColumn(c) {
  // Kept short: every token is processed again for each question. Number
  // ranges are left out except for small sets such as years.
  const parts = [`${c.name}: ${c.type === NUMBER ? "number" : "text"}`];
  if (c.description) parts.push(c.description);
  if (c.type === STRING && c.values && c.values.length <= MAX_VALUES_IN_PROMPT) {
    parts.push(`values: ${c.values.map((v) => JSON.stringify(v)).join(", ")}`);
  } else if (c.type === STRING) {
    parts.push(`${c.distinct} values`);
  } else if (c.values && c.values.length <= 20 && c.min !== undefined) {
    parts.push(`${c.min} to ${c.max}`);
  }
  return `- ${parts.join("; ")}`;
}

function describeModule(m) {
  // Short on purpose: every token here is processed again for each question.
  // The JSON Schema already fixes the exact parameter shapes.
  const props = Object.keys(m.params?.properties ?? {})
    .filter((k) => !(m.kind === "source" && ["delimiter", "missing_values", "batch_bytes"].includes(k)));
  const ins = m.inputs.length ? `input ${m.inputs.map((i) => i.name).join(", ")}` : "no input";
  const outs = m.outputs.map((o) => o.name).join(", ");
  const first = (m.description ?? "").split(/(?<=\.)\s/)[0];
  const where = m.params?.properties?.where?.items?.properties?.op?.enum;
  const extra = where ? ` where = list of {column, op, value}, op one of ${where.join(" ")}; all must hold.` : "";
  return `- ${m.id} (${ins}; output ${outs}; params ${props.join(", ")}): ${first}${extra}`;
}

export function compactJSON(value) {
  // One step per line: short enough for the prompt, still readable.
  const steps = value.steps.map((s) => `  ${JSON.stringify(s)}`).join(",\n");
  const top = { ...value };
  delete top.steps;
  const head = JSON.stringify(top).slice(0, -1);
  return `${head},"steps":[\n${steps}\n]}`;
}

const KIND_ORDER = { source: 0, transform: 1, streaming: 2 };
// The model only sees io.csv_source as a source: the datasets in data/catalog.json
// are CSV files. io.parquet_source (step 4) is left out until the catalogue
// offers Parquet datasets, so step 3's prompt and schema stay as they were.
const LLM_SOURCES = new Set(["io.csv_source"]);
// Simulations (sim.world3, step 5) are not offered to the model either: its
// questions are about datasets.
// The steps added in ROADMAP A5 (Compute column, Select and rename columns) are
// not offered yet either: the small model was benchmarked on filter, describe
// and head (app/llm/benchmark.json); they join when that benchmark covers them (A15).
// Not offered to the small language model: steps its questions do not need, which would only lengthen the prompt.
const LLM_HIDDEN = new Set(["data.compute", "data.select", "stats.correlation_large"]);
const sortModules = (modules) => modules
  .filter((m) => m.kind in KIND_ORDER && (m.kind !== "source" || LLM_SOURCES.has(m.id)) && !LLM_HIDDEN.has(m.id))
  .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9));

export function systemPrompt(modules, ds) {
  const cols = promptColumns(ds);
  const lines = [
    "You write Quopt Studio workflows: you turn a question about one dataset into a JSON object with an ordered list of steps. You never compute or write result numbers yourself; the modules compute. Output only the JSON, on one line.",
    "Rules:",
    "1. Step 1 reads the dataset with io.csv_source; \"columns\" lists every column later steps use.",
    "2. A later step names its input \"<earlier step id>.<output>\", e.g. \"source.data\", \"stats.table\".",
    "3. data.filter keeps the rows the question is about. Copy text values exactly from the listed values.",
    "4. stats.describe gives count, mean, min, max, sum. For \"per X\" set group_by to column X.",
    "5. Use only the listed column names. Step ids are short lowercase words.",
    "Modules:",
    ...sortModules(modules).map(describeModule),
    `Dataset: ${ds.title}. ${ds.rows.toLocaleString("en")} rows.`,
    ...(ds.notes ?? []).map((n) => `- ${n}`),
    "Columns:",
    ...cols.map(describeColumn),
  ];
  for (const ex of ds.examples ?? []) {
    lines.push(`Example question: ${ex.question}`, `Example answer: ${JSON.stringify(lean(ex.workflow))}`);
  }
  return lines.join("\n");
}

// A workflow without the fields the model does not write (see stepSchema).
export function lean(wf) {
  const out = { id: wf.id, title: wf.title, steps: [] };
  for (const st of wf.steps) {
    const { version, ...rest } = st; // eslint-disable-line no-unused-vars
    if ((rest.module === "io.csv_source" || rest.module === "io.parquet_source") && rest.params) {
      const { path, delimiter, missing_values, batch_bytes, where, ...p } = rest.params; // eslint-disable-line no-unused-vars
      rest.module = "io.csv_source"; // the model only knows this one; complete() switches back for Parquet
      rest.params = p;
    }
    out.steps.push(rest);
  }
  return out;
}

// history: earlier turns of this conversation (user and assistant messages,
// exactly as sent and received). Reusing them lets WebLLM keep the system
// prompt in its KV cache, so a new question only costs its own tokens.
export function messages(modules, ds, question, history = []) {
  return [
    { role: "system", content: systemPrompt(modules, ds) },
    ...history,
    { role: "user", content: question.trim() },
  ];
}

// One repair round: the model sees its own workflow and the problems found by
// the Python validation and lint(), and writes the whole workflow again.
// Pass the model's own answer text unchanged (not a re-serialised object): then
// WebLLM sees the same conversation it just produced and only processes the new
// message, instead of the whole prompt again.
export function repairMessages(modules, ds, question, answerText, problems, history = []) {
  return [
    ...messages(modules, ds, question, history),
    { role: "assistant", content: typeof answerText === "string" ? answerText : JSON.stringify(answerText) },
    {
      role: "user",
      content: `This workflow has problems:\n${problems.map((p) => `- ${p}`).join("\n")}\nWrite the whole corrected workflow for the same question: ${question.trim()}`,
    },
  ];
}

// ------------------------------------------------------------------ JSON Schema for constrained output
// Built from the module definitions, then narrowed with what is known about
// the dataset: column names become enums, the path becomes a constant. Only
// keywords that WebLLM's grammar engine (XGrammar) supports are used.

function plain(schema) {
  // Deep copy without annotations; type lists become anyOf.
  if (Array.isArray(schema)) return schema.map(plain);
  if (!schema || typeof schema !== "object") return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (["description", "default", "title"].includes(k)) continue;
    out[k] = plain(v);
  }
  if (Array.isArray(out.type)) {
    const types = out.type;
    delete out.type;
    const alts = types.map((t) => (t === "array" ? { type: "array", items: { anyOf: [{ type: "number" }, { type: "string" }] } } : { type: t }));
    return { ...out, anyOf: alts };
  }
  if (out.type === "array" && !out.items) out.items = { anyOf: [{ type: "number" }, { type: "string" }] };
  return out;
}

function narrow(schema, ctx, key = null) {
  if (!schema || typeof schema !== "object") return schema;
  if (key === "column") return { enum: ctx.all };
  if (key === "columns" && schema.type === "array") {
    return { type: "array", items: { enum: ctx.numericOnly ? ctx.numeric : ctx.all }, minItems: ctx.numericOnly ? 1 : 0 };
  }
  if (key === "group_by") return { anyOf: [{ enum: ctx.text }, { type: "null" }] };
  if (key === "path" && ctx.source) return { const: ctx.path };
  const out = { ...schema };
  if (out.properties) {
    out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, narrow(v, ctx, k)]));
  }
  if (out.items) out.items = narrow(out.items, ctx);
  return out;
}

const SOURCE_FIXED = ["delimiter", "missing_values", "batch_bytes"]; // filled in by complete()

// Filter conditions tied to their column: a text column can only be compared
// with one of its own values, a number column only with a number. This removes
// typos and "2024" as text before they happen. Ops come from the module.
function conditionSchema(itemSchema, cols) {
  const ops = itemSchema.properties?.op?.enum ?? [];
  const pick = (list) => list.filter((o) => ops.includes(o));
  const alts = [];
  for (const c of cols) {
    let one = null;
    if (c.type === NUMBER) one = { type: "number" };
    else if (c.values && c.values.length <= MAX_VALUES_IN_SCHEMA) one = { enum: c.values };
    else one = { type: "string" };
    const cmp = c.type === NUMBER ? pick(["==", "!=", "<", "<=", ">", ">="]) : pick(["==", "!="]);
    alts.push({ type: "object", properties: { column: { const: c.name }, op: { enum: cmp }, value: one }, required: ["column", "op", "value"], additionalProperties: false });
    const many = pick(["in", "not_in"]);
    if (many.length) alts.push({ type: "object", properties: { column: { const: c.name }, op: { enum: many }, value: { type: "array", items: one, minItems: 1 } }, required: ["column", "op", "value"], additionalProperties: false });
  }
  const miss = pick(["is_missing", "not_missing"]);
  if (miss.length) alts.push({ type: "object", properties: { column: { enum: cols.map((c) => c.name) }, op: { enum: miss } }, required: ["column", "op"], additionalProperties: false });
  return { anyOf: alts };
}

function stepSchema(m, ds) {
  const cols = promptColumns(ds);
  const ctx = {
    all: cols.map((c) => c.name),
    numeric: cols.filter((c) => c.type === NUMBER).map((c) => c.name),
    text: cols.filter((c) => c.type === STRING).map((c) => c.name),
    path: ds.path,
    source: m.kind === "source",
    numericOnly: m.inputs.some((i) => i.columns?.select === "numeric"),
  };
  let params = narrow(plain(m.params), ctx);
  const where = params.properties?.where;
  if (where?.type === "array" && m.params.properties.where.items?.properties?.column) {
    params.properties.where = { type: "array", items: conditionSchema(m.params.properties.where.items, cols) };
  }
  if (m.kind === "source") {
    for (const k of [...SOURCE_FIXED, "path"]) delete params.properties[k];
    params.properties.columns.minItems = 1;
    params.required = ["columns"];
  } else {
    params.required = Object.keys(params.properties); // explicit is easier to check
  }
  params.additionalProperties = false;
  // Fixed values (module version, source path, schema_version) are not written
  // by the model: every token costs time, and complete() fills them in.
  const props = {
    id: { type: "string", pattern: "^[a-z][a-z0-9_]{0,23}$" },
    module: { const: m.id },
  };
  if (m.inputs.length) {
    props.inputs = {
      type: "object",
      properties: Object.fromEntries(m.inputs.map((i) => [i.name, { type: "string", pattern: "^[a-z][a-z0-9_]{0,23}\\.[a-z_]+$" }])),
      required: m.inputs.map((i) => i.name),
      additionalProperties: false,
    };
  }
  props.params = params;
  return { type: "object", properties: props, required: Object.keys(props), additionalProperties: false };
}

export function workflowSchema(modules, ds) {
  return {
    type: "object",
    properties: {
      id: { type: "string", pattern: "^[a-z][a-z0-9-]{0,47}$" },
      title: { type: "string", maxLength: 160 },
      steps: { type: "array", items: { anyOf: sortModules(modules).map((m) => stepSchema(m, ds)) }, minItems: 2, maxItems: 6 },
    },
    required: ["id", "title", "steps"],
    additionalProperties: false,
  };
}

// ------------------------------------------------------------------ parsing
export function parseModelOutput(text) {
  const t = text.trim();
  try {
    return { workflow: JSON.parse(t) };
  } catch (e) {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) {
      try {
        return { workflow: JSON.parse(t.slice(a, b + 1)), note: "Text around the JSON was removed." };
      } catch { /* fall through */ }
    }
    return { error: `The model's answer is not valid JSON (${e.message}). It may have hit the length limit.` };
  }
}

// ------------------------------------------------------------------ completion
function usedColumns(step) {
  const p = step.params ?? {};
  const out = [];
  for (const w of Array.isArray(p.where) ? p.where : []) if (w && typeof w.column === "string") out.push(w.column);
  if (Array.isArray(p.columns)) out.push(...p.columns.filter((c) => typeof c === "string"));
  if (typeof p.group_by === "string") out.push(p.group_by);
  return out;
}

export function complete(workflow, ds, modules = []) {
  const parsed = structuredClone(workflow);
  const notes = [];
  // Fixed fields the model does not write: schema_version first, module versions.
  const wf = { schema_version: "1.0", ...parsed };
  const versions = Object.fromEntries(modules.map((m) => [m.id, m.version]));
  const steps = Array.isArray(wf.steps) ? wf.steps : [];
  wf.steps = steps.map((st) => {
    if (!st || typeof st !== "object" || st.version !== undefined || !versions[st.module]) return st;
    const { id, module, ...rest } = st;
    return { id, module, version: versions[module], ...rest };
  });
  steps.splice(0, steps.length, ...wf.steps);
  // Step 4: a Parquet dataset is read by io.parquet_source (DuckDB). The model
  // and the forms always write io.csv_source (the storage format is not their
  // business); here the step is switched, with only the settings Parquet needs.
  if (ds.format === "parquet") {
    const i = steps.findIndex((s) => s?.module === "io.csv_source" || s?.module === "io.parquet_source");
    if (i >= 0) {
      const { id, inputs, title, params = {} } = steps[i];
      const p = { path: ds.path, ...(Array.isArray(params.columns) ? { columns: params.columns } : {}) };
      steps[i] = { id, module: "io.parquet_source", version: versions["io.parquet_source"] ?? "1.0.0", ...(title ? { title } : {}), ...(inputs ? { inputs } : {}), params: p };
      wf.steps = steps;
    }
  }
  const src = steps.find((s) => s?.module === "io.csv_source" || s?.module === "io.parquet_source");
  if (!src) return { workflow: wf, notes };
  const csv = src.module === "io.csv_source";
  src.params ??= {};
  if (src.params.path === undefined) src.params = { path: ds.path, ...src.params };
  const p = src.params;
  if (p.path !== ds.path) {
    notes.push(`Source path set to ${ds.path} (was ${JSON.stringify(p.path)}).`);
    p.path = ds.path;
  }
  if (csv && ds.delimiter !== ",") p.delimiter = ds.delimiter;
  if (csv && ds.missing_values?.length && JSON.stringify(p.missing_values ?? []) !== JSON.stringify(ds.missing_values)) {
    p.missing_values = [...ds.missing_values];
    notes.push(`Missing-value codes ${JSON.stringify(ds.missing_values)} added to the source, from the dataset catalogue.`);
  }
  for (const st of steps) { // a column named twice would stop the run ("duplicate column names")
    const cols = st?.params?.columns;
    if (Array.isArray(cols) && new Set(cols).size !== cols.length) {
      st.params.columns = [...new Set(cols)];
      notes.push(`Step ${st.id}: columns named twice were listed once.`);
    }
  }
  if (Array.isArray(p.columns) && p.columns.length) {
    const known = new Set(ds.columns.map((c) => c.name));
    const need = [];
    for (const s of steps) if (s !== src) for (const c of usedColumns(s)) if (known.has(c) && !p.columns.includes(c) && !need.includes(c)) need.push(c);
    if (need.length) {
      p.columns = [...p.columns, ...need];
      notes.push(`Added to the columns the source reads, because later steps use them: ${need.join(", ")}.`);
    }
  }
  return { workflow: wf, notes };
}

// ------------------------------------------------------------------ meaning checks
function closest(value, options) {
  const v = String(value).toLowerCase();
  const hit = options.find((o) => String(o).toLowerCase() === v)
    ?? options.find((o) => String(o).toLowerCase().includes(v) || v.includes(String(o).toLowerCase()));
  return hit;
}

// Follows each step back to its source, collecting the filters on the way.
function upstreamFilters(steps, step) {
  const byId = Object.fromEntries(steps.filter((s) => s && s.id).map((s) => [s.id, s]));
  const filters = [];
  let cur = step;
  const seen = new Set();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.module === "data.filter") filters.push(...(Array.isArray(cur.params?.where) ? cur.params.where : []));
    const ref = Object.values(cur.inputs ?? {})[0];
    cur = typeof ref === "string" ? byId[ref.split(".")[0]] : null;
  }
  return filters;
}

export function lint(workflow, ds) {
  const warnings = [];
  const steps = Array.isArray(workflow?.steps) ? workflow.steps : [];
  for (const s of steps) {
    if (s?.module !== "data.filter") continue;
    for (const w of Array.isArray(s.params?.where) ? s.params.where : []) {
      const c = column(ds, w?.column);
      if (!c || !c.values) continue;
      const vals = ["in", "not_in"].includes(w.op) ? (Array.isArray(w.value) ? w.value : [w.value]) : ["==", "!="].includes(w.op) ? [w.value] : [];
      for (const v of vals) {
        if (c.type === NUMBER && typeof v === "string") {
          warnings.push(`Step '${s.id}': ${w.column} is a number column, but the value ${JSON.stringify(v)} is text, so no row matches.`);
        } else if (!c.values.includes(v)) {
          const hint = closest(v, c.values);
          warnings.push(`Step '${s.id}': ${JSON.stringify(v)} does not occur in column ${w.column}${hint !== undefined ? `; did you mean ${JSON.stringify(hint)}?` : "."}`);
        }
      }
    }
  }
  for (const s of steps) {
    if (s?.module !== "data.filter") continue;
    const eq = {};
    for (const w of Array.isArray(s.params?.where) ? s.params.where : []) {
      if (w?.op !== "==") continue;
      if (w.column in eq && eq[w.column] !== w.value) {
        warnings.push(`Step '${s.id}': ${w.column} == ${JSON.stringify(eq[w.column])} and ${w.column} == ${JSON.stringify(w.value)} cannot both hold (conditions are combined with AND), so no row passes. Use one value, or "in" with a list.`);
      }
      eq[w.column] = w.value;
    }
  }
  for (const s of steps) {
    if (s?.module !== "stats.describe") continue;
    const filters = upstreamFilters(steps, s);
    for (const d of ds.dimensions ?? []) {
      const fixed = filters.some((w) => w?.column === d && (w.op === "==" || (w.op === "in" && Array.isArray(w.value) && w.value.length === 1)));
      if (fixed || s.params?.group_by === d) continue;
      const n = column(ds, d)?.values?.length;
      warnings.push(`Step '${s.id}': column ${d} is neither fixed with an == filter nor the group_by column, so each result mixes ${n ?? "several"} different values of ${d} (an average of figures that are already averages, not a CBS figure).`);
    }
  }
  return warnings;
}

// ------------------------------------------------------------------ benchmark check
// Does a workflow answer a benchmark question (app/llm/benchmark.json)?
// Returns a list of differences; empty = correct.
export function checkExpectation(workflow, expected, ds) {
  const steps = Array.isArray(workflow?.steps) ? workflow.steps : [];
  const desc = steps.filter((s) => s?.module === "stats.describe");
  if (desc.length !== 1) return [`expected one stats.describe step, found ${desc.length}`];
  const d = desc[0];
  const problems = [];
  const eq = {};
  for (const w of upstreamFilters(steps, d)) {
    if (w?.op === "==") (eq[w.column] ??= []).push(w.value);
    else if (w?.op === "in" && Array.isArray(w.value) && w.value.length === 1) (eq[w.column] ??= []).push(w.value[0]);
  }
  const want = { ...expected.filters };
  if (expected.any_of) {
    const hit = expected.any_of.find((alt) => Object.entries(alt).every(([c, v]) => (eq[c] ?? []).includes(v)));
    Object.assign(want, hit ?? expected.any_of[0]);
  }
  for (const [c, v] of Object.entries(want)) {
    const got = eq[c] ?? [];
    if (!got.includes(v)) problems.push(`${c} should be ${JSON.stringify(v)}${got.length ? `, got ${got.map((x) => JSON.stringify(x)).join(" and ")}` : ", not filtered"}`);
    else if (got.length > 1) problems.push(`${c} has conflicting filters ${got.map((x) => JSON.stringify(x)).join(" and ")}`);
  }
  for (const c of [...(ds?.dimensions ?? []), ...Object.keys(eq)]) {
    if (c in want || c === expected.group_by || !(c in eq)) continue;
    const alt = (expected.any_of ?? []).some((a) => c in a);
    if (!alt) problems.push(`unexpected filter ${c} == ${eq[c].map((x) => JSON.stringify(x)).join(", ")}`);
  }
  if ((d.params?.group_by ?? null) !== expected.group_by) problems.push(`group_by should be ${JSON.stringify(expected.group_by)}, got ${JSON.stringify(d.params?.group_by ?? null)}`);
  const cols = d.params?.columns ?? [];
  for (const want of expected.columns ?? [expected.column]) {
    if (!cols.includes(want)) problems.push(`should describe ${want}, got ${cols.join(", ") || "all numeric columns"}`);
  }
  return problems;
}

// ------------------------------------------------------------------ question form (experiment)
// A shorter answer format for small models on slow GPUs. The model fills in a
// small JSON "question form" (what to measure, how to group, which filters);
// formToWorkflow() turns it into an ordinary SPEC-002 workflow, deterministically,
// and that workflow is what the user sees, checks and runs. It covers the
// pattern read -> filter -> describe, which is what step 3 needs. Dimensions
// the model leaves open get the dataset's defaults (data/datasets.json), each
// listed as an adjustment.
//
//   {"title": "...", "measures": ["<measure column>"],
//    "group_by": "<region column>", "filters": {"<level column>": "<level>", "<year column>": 2024}}

function filterColumns(ds) {
  return promptColumns(ds).filter((c) => (c.type === STRING ? (c.values?.length ?? 0) > 0 : c.values?.length));
}

export function formSchema(ds) {
  const cols = promptColumns(ds);
  const order = ds.form?.measure_order ?? [];
  const rank = (n) => (order.includes(n) ? order.indexOf(n) : order.length);
  // Preferred measures first: a small model leans toward the first enum value.
  // In a small table every number column can have its values listed (12 provinces, 12 incomes):
  // then those are the measures. An empty enum stops WebLLM ("GrammarMatcherInitError ... Aborted()").
  const numbers = cols.filter((c) => c.type === NUMBER), free = numbers.filter((c) => !c.values);
  const numeric = (free.length ? free : numbers).map((c) => c.name).sort((a, b) => rank(a) - rank(b));
  const groupable = cols.filter((c) => c.type === STRING || c.values).map((c) => c.name);
  const filters = {};
  for (const c of filterColumns(ds)) {
    filters[c.name] = c.type === NUMBER ? { enum: c.values }
      : c.values.length <= MAX_VALUES_IN_SCHEMA ? { enum: c.values } : { type: "string" };
  }
  return {
    type: "object",
    properties: {
      measures: { type: "array", items: numeric.length ? { enum: numeric } : { type: "string" }, minItems: 1, maxItems: 3 },
      group_by: { anyOf: [{ enum: [...new Set([...Object.keys(ds.form?.group_aliases ?? {}), ...groupable])] }, { type: "null" }] },
      filters: { type: "object", properties: filters, additionalProperties: false },
    },
    required: ["measures", "group_by", "filters"],
    additionalProperties: false,
  };
}

export function workflowToForm(wf) {
  const d = wf.steps.find((s) => s.module === "stats.describe");
  const f = wf.steps.find((s) => s.module === "data.filter");
  const filters = {};
  for (const w of f?.params?.where ?? []) if (w.op === "==") filters[w.column] = w.value;
  return { title: wf.title, measures: d.params.columns, group_by: d.params.group_by ?? null, filters };
}

export function formPrompt(ds) {
  const cols = promptColumns(ds);
  const lines = [
    "You turn a question about one dataset into a short JSON form. You never compute or write result numbers. Output only the JSON, on one line.",
    "Form: measures (number columns to describe: count, mean, min, max, sum), group_by (column for \"per X\", or null), filters (column: value, all must hold).",
    "Copy filter values exactly from the listed values.",
    `Dataset: ${ds.title}.`,
    ...(ds.form?.notes ?? ds.notes ?? []).map((n) => `- ${n}`),
    "Columns:",
    ...cols.map(describeColumn),
  ];
  const examples = ds.form?.examples ?? (ds.examples ?? []).map((ex) => ({ question: ex.question, form: workflowToForm(ex.workflow) }));
  for (const ex of examples) {
    const { title: _title, ...answer } = ex.form; // the app writes the title itself
    lines.push(`Example question: ${ex.question}`, `Example answer: ${JSON.stringify(answer)}`);
  }
  return lines.join("\n");
}

export function formMessages(ds, question, history = []) {
  return [{ role: "system", content: formPrompt(ds) }, ...history, { role: "user", content: question.trim() }];
}

export function formRepairMessages(ds, question, answerText, problems, history = []) {
  return [
    ...formMessages(ds, question, history),
    { role: "assistant", content: answerText },
    { role: "user", content: `This form has problems:\n${problems.map((p) => `- ${p}`).join("\n")}\nWrite the whole corrected form for the same question: ${question.trim()}` },
  ];
}

// question (optional) is the user's own text. ds.form.phrase_filters are fixed
// phrases in it ("zonder studenten") that set a filter deterministically; each
// one is reported as a note, so the user sees why the filter is there.
export function formToWorkflow(form, ds, question = "") {
  const notes = [];
  const cfg = ds.form ?? {};
  const filters = { ...(form.filters ?? {}) };
  let groupBy = form.group_by ?? null;
  // "per gemeente" etc. in the question decides the grouping (ds.form.phrase_group_by).
  for (const pg of cfg.phrase_group_by ?? []) {
    const m = question && question.match(new RegExp(pg.match, "i"));
    if (!m) continue;
    const want = pg.group_by_fixed ?? pg.group_by[m[1].toLowerCase()];
    if (want && want !== groupBy) {
      notes.push(`Grouping "${want}" set because the question says "${m[0]}"${groupBy ? ` (the model wrote ${JSON.stringify(groupBy)})` : ""}.`);
      groupBy = want;
    }
    break;
  }
  form = { ...form, group_by: groupBy };
  const groupLabel = groupBy; // "gemeente", before the alias turns it into regio_naam
  const alias = groupBy && cfg.group_aliases?.[groupBy];
  if (alias) {
    groupBy = alias.group_by;
    for (const [c, v] of Object.entries(alias.filters ?? {})) {
      if (filters[c] !== undefined && filters[c] !== v) notes.push(`${c} == ${JSON.stringify(filters[c])} replaced by ${JSON.stringify(v)} for "per ${form.group_by}".`);
      filters[c] = v;
    }
  }
  // A filter on the grouping column leaves one group ("met en zonder studenten"
  // grouped by populatie but filtered on "incl. studenten"): drop the filter.
  if (groupBy && filters[groupBy] !== undefined) {
    notes.push(`${groupBy} == ${JSON.stringify(filters[groupBy])} removed: the result is split by ${groupBy}.`);
    delete filters[groupBy];
  }
  // "per regio_naam" without a level would mix the Netherlands, provinces and municipalities.
  for (const [c, v] of Object.entries(cfg.group_level_defaults?.[groupBy] ?? {})) {
    if (!(c in filters)) {
      filters[c] = v;
      notes.push(`${c} == ${JSON.stringify(v)} added: grouping by ${groupBy} needs one level (dataset default).`);
    }
  }
  for (const pf of cfg.phrase_filters ?? []) {
    if (!question || !new RegExp(pf.match, "i").test(question)) continue;
    for (const [c, v] of Object.entries(pf.filters)) {
      if (filters[c] === v || groupBy === c) continue; // "met en zonder studenten" groups by it instead
      notes.push(`${c} == ${JSON.stringify(v)} set because the question says "${question.match(new RegExp(pf.match, "i"))[0]}"${filters[c] !== undefined ? ` (the model wrote ${JSON.stringify(filters[c])})` : ""}.`);
      filters[c] = v;
    }
  }
  // A "parent" filter (provincie == X) without grouping over the regions inside
  // it would mix every region level of X; it means region X itself.
  for (const [c, rule] of Object.entries(cfg.parent_region_columns ?? {})) {
    if (filters[c] === undefined || groupBy === rule.region_column || filters[rule.region_column] !== undefined) continue;
    notes.push(`${c} == ${JSON.stringify(filters[c])} read as the region itself: ${rule.region_column} == ${JSON.stringify(filters[c])}, ${Object.entries(rule.filters).map(([k, v]) => `${k} == ${JSON.stringify(v)}`).join(", ")}.`);
    filters[rule.region_column] = filters[c];
    delete filters[c];
    for (const [k, v] of Object.entries(rule.filters)) filters[k] = v;
  }
  // Things the question asks for that this dataset does not have: shown as points to check.
  const checks = (cfg.phrase_notes ?? []).filter((pn) => question && new RegExp(pn.match, "i").test(question)).map((pn) => pn.note);
  // One year named in the question ("in 2015") is taken from the question itself.
  const yearCol = cfg.year_column && (ds.columns ?? []).find((c) => c.name === cfg.year_column);
  if (yearCol && question && groupBy !== yearCol.name) {
    const years = [...new Set((question.match(/\b\d{4}\b/g) ?? []).map(Number).filter((y) => yearCol.values?.includes(y)))];
    if (years.length === 1 && filters[yearCol.name] !== years[0]) {
      notes.push(`${yearCol.name} == ${years[0]} set because the question names that year${filters[yearCol.name] !== undefined ? ` (the model wrote ${JSON.stringify(filters[yearCol.name])})` : ""}.`);
      filters[yearCol.name] = years[0];
    }
  }
  // Region names as the dataset spells them: "Den Haag" -> "'s-Gravenhage (gemeente)",
  // and "gemeente Utrecht" in the question -> "Utrecht (gemeente)" (ds.form.name_aliases).
  const idx = cfg.region_index;
  if (idx && ds.region_levels) {
    const inQuestion = findRegion(ds, question)?.name;
    for (const col of [idx.name_column, idx.parent_column]) {
      const v = filters[col];
      if (typeof v !== "string") continue;
      let r = ds.region_levels[v] ? null : findRegion(ds, v)?.name;
      if (col === idx.name_column && inQuestion && inQuestion !== v && fold(inQuestion.replace(/\s*\(.*\)\s*$/, "")) === fold(v)) r = inQuestion;
      if (!r || r === v) continue;
      const levels = ds.region_levels[r] ?? [];
      if (col === idx.parent_column && !levels.includes(idx.parent_level)) continue;
      notes.push(`${col} == ${JSON.stringify(r)} instead of ${JSON.stringify(v)} (the dataset's name for it).`);
      filters[col] = r;
      if (col === idx.name_column && filters[idx.level_column] !== undefined && !levels.includes(filters[idx.level_column])) {
        filters[idx.level_column] = idx.level_preference.find((l) => levels.includes(l)) ?? levels[0];
        notes.push(`${idx.level_column} == ${JSON.stringify(filters[idx.level_column])} to match ${r}.`);
      }
    }
  }
  // A place the question does not name is the model's invention ("summarise this
  // dataset" became "... Rotterdam"): drop it, so the default region applies.
  if (idx && ds.region_levels && question && !findRegion(ds, question)) {
    for (const col of [idx.name_column, idx.parent_column]) {
      if (filters[col] === undefined) continue;
      notes.push(`${col} == ${JSON.stringify(filters[col])} left out: the question names no place.`);
      delete filters[col];
      if (col === idx.name_column && groupBy !== idx.name_column) delete filters[idx.level_column];
    }
  }
  const regionNamed = (cfg.region_columns ?? []).some((c) => c in filters) || (groupBy && (cfg.region_columns ?? []).includes(groupBy));
  if (cfg.default_region && !regionNamed) {
    Object.assign(filters, cfg.default_region);
    notes.push(`No region in the question: ${Object.entries(cfg.default_region).map(([c, v]) => `${c} == ${JSON.stringify(v)}`).join(", ")} added (dataset default).`);
  }
  for (const [c, v] of Object.entries(cfg.default_filters ?? ds.defaults ?? {})) {
    if (!(c in filters) && groupBy !== c) {
      filters[c] = v;
      notes.push(`${c} == ${JSON.stringify(v)} added (dataset default; the question did not say).`);
    }
  }
  form = { ...form, group_by: groupBy };
  const where = Object.entries(filters).map(([column, value]) => ({ column, op: "==", value }));
  // Words that name a whole group of columns ("leeftijd": every age group) add
  // them all (ds.phrase_measures); the model sees only some of them.
  const measures = [...(form.measures ?? [])];
  for (const pm of ds.phrase_measures ?? []) {
    const m = question && question.match(new RegExp(pm.match, "i"));
    if (!m) continue;
    const add = pm.columns.filter((c) => !measures.includes(c) && (ds.columns ?? []).some((x) => x.name === c));
    if (add.length) notes.push(`Columns ${add.join(", ")} added because the question says "${m[0]}".`);
    measures.push(...add);
  }
  form.measures = measures;
  const used = [...new Set([...Object.keys(filters), ...(form.group_by ? [form.group_by] : []), ...measures])];
  // The model no longer writes a title (fewer tokens, nothing to invent); it is
  // built from the form. An older form with a title keeps it.
  form.title ||= [`${measures.join(", ")}${groupLabel ? ` per ${groupLabel}` : ""}`, ...Object.entries(filters).map(([c, v]) => `${c} ${v}`)].join(", ").slice(0, 160);
  const slug = String(form.title ?? "question").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "question";
  const workflow = {
    id: /^[a-z]/.test(slug) ? slug : `q-${slug}`.slice(0, 48),
    title: form.title,
    steps: [
      { id: "source", module: "io.csv_source", params: { columns: used } },
      { id: "selection", module: "data.filter", inputs: { data: "source.data" }, params: { where, columns: [] } },
      { id: "stats", module: "stats.describe", inputs: { data: "selection.data" }, params: { columns: measures, group_by: form.group_by ?? null } },
    ],
  };
  return { workflow, notes, checks };
}

// ------------------------------------------------------------------ simple question form
// For small models (ds.form.simple). The model picks four things: a measure
// label, what to split by ("per"), the place as written, and a household
// group. simpleToForm() turns that into the question form above, using fixed
// rules: measure words in the question, the place looked up in the region
// names (ds.region_levels, from build_catalog.py) and ds.form.name_aliases.
// formToWorkflow() then applies the shared rules and defaults.

export function simpleFormSchema(ds) {
  const sf = ds.form.simple;
  const groups = ds.columns.find((c) => c.name === sf.group_column).values;
  return {
    type: "object",
    properties: {
      measure: { enum: Object.keys(sf.measures) },
      per: { enum: sf.per },
      place: { type: "string", maxLength: 40 },
      group: { enum: groups },
    },
    required: ["measure", "per", "place", "group"],
    additionalProperties: false,
  };
}

export function simpleFormPrompt(ds) {
  const sf = ds.form.simple;
  const lines = [
    "You read a question about Dutch household income statistics and fill in a JSON form with four fields. Output only the JSON, on one line.",
    `Fields: measure (${Object.keys(sf.measures).map((m) => JSON.stringify(m)).join(", ")}), per (${sf.per.map((m) => JSON.stringify(m)).join(", ")}), place, group.`,
    ...sf.notes.map((n) => `- ${n}`),
  ];
  for (const ex of sf.examples) lines.push(`Example question: ${ex.question}`, `Example answer: ${JSON.stringify(ex.simple)}`);
  return lines.join("\n");
}

export function simpleFormMessages(ds, question, history = []) {
  return [{ role: "system", content: simpleFormPrompt(ds) }, ...history, { role: "user", content: question.trim() }];
}

export function simpleFormRepairMessages(ds, question, answerText, problems, history = []) {
  return [
    ...simpleFormMessages(ds, question, history),
    { role: "assistant", content: answerText },
    { role: "user", content: `The workflow built from this form has problems:\n${problems.map((p) => `- ${p}`).join("\n")}\nWrite the whole corrected form for the same question: ${question.trim()}` },
  ];
}

const fold = (t) => String(t).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

// Map of folded name -> region name, from the aliases, the exact names, and
// names without a "(...)" suffix (only where that is unambiguous).
function regionNames(ds) {
  const names = new Map();
  const stripped = new Map();
  for (const n of Object.keys(ds.region_levels ?? {})) {
    names.set(fold(n), n);
    const s = fold(n.replace(/\s*\(.*\)\s*$/, ""));
    if (s !== fold(n)) stripped.set(s, stripped.has(s) ? null : n);
  }
  for (const [s, n] of stripped) if (n && !names.has(s)) names.set(s, n);
  for (const [a, n] of Object.entries(ds.form?.name_aliases ?? {})) names.set(fold(a), n);
  return names;
}

// The region named in the text, longest name first, on word boundaries.
export function findRegion(ds, text) {
  if (!text) return null;
  const t = ` ${fold(text).replace(/[^a-z0-9'\- ]/g, " ")} `;
  const names = regionNames(ds);
  let best = null;
  for (const [k, n] of names) {
    if (best && k.length <= best.key.length) continue;
    const i = t.indexOf(` ${k} `);
    if (i >= 0) best = { key: k, name: n };
  }
  return best;
}

export function simpleToForm(simple, ds, question = "") {
  const sf = ds.form.simple;
  const idx = ds.form.region_index;
  const notes = [];
  let measure = sf.measures[simple.measure];
  for (const mk of sf.measure_keywords ?? []) {
    const m = question.match(new RegExp(mk.match, "i"));
    if (!m) continue;
    if (mk.column !== measure) notes.push(`Measure ${mk.column} because the question says "${m[0]}"${measure ? ` (the model chose ${measure})` : ""}.`);
    measure = mk.column;
    break;
  }
  let per = simple.per === sf.none ? null : simple.per;
  for (const pg of ds.form.phrase_group_by ?? []) { // same rule as in formToWorkflow, needed here for the place
    const m = question.match(new RegExp(pg.match, "i"));
    if (m) { per = pg.group_by_fixed ?? pg.group_by[m[1].toLowerCase()] ?? per; break; }
  }
  per = sf.per_aliases?.[per] ?? per;
  const filters = {};
  if (simple.group && simple.group !== sf.total_group) {
    // The small model sometimes picks a household group the question never
    // mentions; keep it only when the question names a group (group_words).
    if (sf.group_words && !new RegExp(sf.group_words, "i").test(question)) {
      notes.push(`Household group "${simple.group}" left out: the question names no household group.`);
    } else {
      filters[sf.group_column] = simple.group;
    }
  }
  // The question text is searched first; the model's "place" only as a fallback.
  // Only a place named in the question counts; the model's "place" alone was
  // sometimes invented ("summarise this dataset" became Rotterdam).
  const hit = findRegion(ds, question);
  if (simple.place && !hit) notes.push(`Place "${simple.place}" left out: the question names no place in this dataset.`);
  if (hit && hit.name !== idx.whole) {
    const levels = ds.region_levels[hit.name] ?? [];
    const level = idx.level_preference.find((l) => levels.includes(l)) ?? levels[0];
    const splitsRegions = per && !rx("^{time_col}$").test(per) && per !== idx.parent_level;
    if (splitsRegions && levels.includes(idx.parent_level)) {
      filters[idx.parent_column] = hit.name; // "per gemeente in Groningen": municipalities inside the province
    } else if (splitsRegions) {
      notes.push(`Cannot select the ${per} regions inside ${hit.name}; showing all of them.`);
    } else {
      filters[idx.name_column] = hit.name;
      filters[idx.level_column] = level;
      if (levels.length > 1) notes.push(`"${hit.name}" exists at several levels (${levels.join(", ")}); ${level} is used.`);
    }
  }
  const title = [simple.measure, simple.group !== sf.total_group ? simple.group : null, per ? `per ${per}` : null, hit?.name].filter(Boolean).join(", ");
  return { form: { title, measures: measure ? [measure] : [], group_by: per, filters }, notes };
}

// ------------------------------------------------------------------ choosing the dataset (tier 3)
// With the largest model the user does not pick a dataset: the model first
// names the dataset(s) a question needs (one short JSON answer), then writes
// the form for that dataset as usual. Combining two datasets is not possible
// yet (no join module, and the datasets share no key), so a second dataset is
// reported, not silently used.

export function datasetChoiceSchema(datasets) {
  const ids = datasets.map((d) => d.id);
  return {
    type: "object",
    properties: {
      datasets: { type: "array", items: { enum: ids }, minItems: 1, maxItems: 2 },
      not_available: { type: "string", maxLength: 80 },
    },
    required: ["datasets", "not_available"],
    additionalProperties: false,
  };
}

export function datasetChoicePrompt(datasets) {
  const lines = [
    "You decide which dataset(s) can answer a question. Output only JSON on one line: {\"datasets\": [ids], \"not_available\": \"...\"}.",
    "Name the one dataset that answers the question. Name two only if the question really needs facts from both.",
    "In not_available, name what the question asks for that none of these datasets has (a region level such as postcode, a measure, a year), in the question's language; \"\" if everything is there.",
    "Datasets:",
  ];
  for (const d of datasets) {
    const cols = promptColumns(d).map((c) => c.name).join(", ");
    lines.push(`- ${d.id}: ${d.title}. ${(d.notes ?? [])[0] ?? ""} Columns: ${cols}`);
  }
  return lines.join("\n");
}

export function datasetChoiceMessages(datasets, question) {
  return [{ role: "system", content: datasetChoicePrompt(datasets) }, { role: "user", content: question.trim() }];
}

// Quick choice without the model: each dataset lists words (ds.keywords, in
// datasets.json) that only it can answer. Returns the datasets whose words occur
// in the question, best first, or [] when none do (then the model chooses).
export function datasetsByKeywords(datasets, question) {
  const q = ` ${String(question).toLowerCase()} `;
  return datasets
    .map((d) => ({ d, hits: (d.keywords ?? []).filter((k) => q.includes(k.toLowerCase())) }))
    .filter((x) => x.hits.length)
    .sort((a, b) => b.hits.length - a.hits.length)
    // datasets of one topic (the grid for one year or nine years) are alternatives: keep the best match
    .filter((x, i, all) => !x.d.topic || all.findIndex((y) => y.d.topic === x.d.topic) === i)
    .map((x) => ({ ds: x.d, hits: x.hits }));
}

// ------------------------------------------------------------------ questions answered without the model
// "Summarise this dataset" and "give the first 1000 records" are not questions
// the forms can express; the model then invented a measure and a place. These
// two are recognised here and answered with a fixed workflow, for every model.
export function detectIntent(question) {
  const t = fold(question);
  const rows = t.match(rx("\\b(\\d{1,7})\\s*{rows}\\b"));
  if (rows) return { kind: "head", n: Math.max(1, Math.min(1000, Number(rows[1]))), capped: Number(rows[1]) > 1000 };
  if (rx("\\b{first}\\b.*\\b{rows}\\b|\\b{preview}\\b|\\b{show}\\b.*\\b(?:{data}|{rows})\\b").test(t)) return { kind: "head", n: 20 };
  if (rx("{summary}").test(t)) return { kind: "summary" };
  return null;
}

// The fixed workflow for an intent; complete() adds versions, path and missing codes.
export function intentWorkflow(intent, ds) {
  const name = ds.id.replace(/_/g, "-");
  const last = intent.kind === "head"
    ? { id: "head", module: "data.head", inputs: { data: "source.data" }, params: { n: intent.n } }
    : { id: "summary", module: "stats.describe", inputs: { data: "source.data" }, params: {} };
  const title = intent.kind === "head" ? `First ${intent.n} rows of ${ds.title}` : `Summary of ${ds.title}: every numeric column`;
  const notes = [];
  if (intent.capped) notes.push("At most 1000 rows are shown; the run report counts all rows.");
  if (intent.kind === "summary") {
    const text = (ds.columns ?? []).filter((c) => c.type === "string");
    notes.push(`${ds.rows?.toLocaleString("en")} rows, ${(ds.columns ?? []).length} columns. The table shows count, missing, mean, standard deviation, min, max and sum for each numeric column.`);
    if (text.length) notes.push(`Text columns: ${text.map((c) => `${c.name} (${c.values ? `${c.values.length} values, e.g. ${c.values.slice(0, 3).join(", ")}` : `${c.distinct ?? "many"} values`})`).join("; ")}.`);
  }
  return { workflow: { id: `${intent.kind}-${name}`.slice(0, 48), title, steps: [{ id: "source", module: "io.csv_source", params: {} }, last] }, notes };
}

// Does the question touch this dataset at all? At least one word from its
// keywords, measures, household groups, column names, or a region name. If
// not, the app says what it can answer instead of letting the model guess.
const STOP = new Set(words("stopwords"));
export function questionFitsDataset(ds, question) {
  const t = ` ${fold(question).replace(/[^a-z0-9]+/g, " ")} `;
  const words = new Set([
    ...(ds.keywords ?? []),
    ...Object.keys(ds.form?.simple?.measures ?? {}).flatMap((k) => k.split(" ")),
    ...(ds.columns ?? []).flatMap((c) => c.name.split("_")),
    ...Object.keys(ds.form?.group_aliases ?? {}),
  ].map(fold).filter((w) => w.length >= 4 && !STOP.has(w)));
  for (const w of words) if (t.includes(` ${w}`)) return true;
  if (ds.form?.simple?.group_words && new RegExp(ds.form.simple.group_words, "i").test(question)) return true;
  for (const mk of ds.form?.simple?.measure_keywords ?? []) if (new RegExp(mk.match, "i").test(question)) return true;
  return !!(ds.region_levels && findRegion(ds, question));
}

// ------------------------------------------------------------------ explanation in words (Medium and Large)
// After a workflow has run, the model may explain the result table in a few
// Dutch sentences (owner's decision, ADR-0012 addendum 2). It sees only the
// question and the table; every number in its text is checked against the
// table by checkNumbers(), and numbers that are not there are shown as such.
export const EXPLAIN = rx("\\b{explain}");

// The model decides the shape of the answer (owner, 2026-12-16): with numbers
// (text before and after the table), without numbers (text only), or "cannot
// be answered with this data". Plain text in three labelled parts, parsed by
// parseAnswer(): no JSON Schema (see explain() in workflow.js).
export const ANSWER_KINDS = ["with_numbers", "in_words", "not_answerable"];
export { normAnswer } from "./legacy-0.1.js";
// "Why" questions ask for causes; a table of averages does not show causes.
// The words per language are in the phrase packs (app/locales).
export const WHY = rx("{why}");

// A small model may write one of those words alone, without the label ("not_answerable", S, 2026-12-26).
const BARE_KIND = new RegExp(`^[\\s"'\`*.]*(${[...ANSWER_KINDS, ...Object.keys(OLD_KINDS)].join("|").replace(/_/g, "[_ ]")})[\\s"'\`*.:]*(?:\\n|$)`, "i");
/** Is this text only the word for a kind of answer, and so no answer to show? */
export const onlyKind = (text) => { const m = BARE_KIND.exec(String(text ?? "")); return !!m && !String(text).slice(m[0].length).trim(); };
export function parseAnswer(text) {
  // Qwen3.5 may still write a thinking block in plain text (WebLLM issue 778).
  const t = String(text ?? "").replace(/\r/g, "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim().replace(BARE_KIND, "ANSWER: $1\n").trim();
  // The labels are ANSWER, BEFORE and AFTER; the labels of before A6c still parse.
  const K = `(?:ANSWER|${OLD_LABELS.answer})`, B = `(?:BEFORE|${OLD_LABELS.before})`, A = `(?:AFTER|${OLD_LABELS.after})`;
  const kindLine = t.match(new RegExp(`${K}\\s*:\\s*([a-z_ ]+)`, "i"))?.[1]?.trim().toLowerCase().replace(/\s+/g, "_") ?? "";
  const old = Object.keys(OLD_KINDS).find((k) => kindLine.startsWith(k.slice(0, 6)));
  const kind = ANSWER_KINDS.find((k) => kindLine.startsWith(k.slice(0, 6))) ?? (old ? OLD_KINDS[old] : "with_numbers");
  const part = (label, next) => {
    const m = t.match(new RegExp(`${label}\\s*:\\s*([\\s\\S]*?)${next ? `(?=\\n\\s*${next}\\s*:|$)` : "$"}`, "i"));
    return (m?.[1] ?? "").trim();
  };
  let before = part(B, A);
  const after = part(A, null);
  if (!before && !new RegExp(`${B}\\s*:`, "i").test(t)) before = t.replace(new RegExp(`${K}\\s*:.*\\n?`, "i"), "").trim(); // model ignored the labels
  // A small model may write it all on the ANSWER line, with the labels as words
  // ("ANSWER: in_words, before... After... the water rises because…", XS, 2026-12-19).
  if (!before && !after) {
    before = t.replace(new RegExp(`^[\\s\\S]*?${K}\\s*:\\s*[a-z_]+(?:\\s+[a-z_]+)?`, "i"), "")
      .replace(new RegExp(`(?:^|\\s|[,;])(?:${B}|${A})\\s*(?:\\.{2,}|…|:|-)?`, "gi"), " ").replace(/^[\s,.;:…-]+/, "").replace(/\s+/g, " ").trim();
  }
  return { kind, before, after };
}

// Numbers the workflow itself names (filter values such as the year 2024);
// they may appear in the answer although the result table does not show them.
export function workflowNumbers(wf) {
  const out = [];
  for (const st of wf?.steps ?? []) for (const w of st.params?.where ?? []) {
    for (const v of [].concat(w.value ?? [])) if (typeof v === "number") out.push(v);
  }
  return out;
}

const cellText = (v) => (v === null || v === undefined ? "–" : typeof v === "number" ? String(Number(v.toPrecision(6))) : String(v));

export function tableText(tables, maxRows = 40) {
  return Object.entries(tables).map(([key, t]) => {
    const rows = t.rows.slice(0, maxRows).map((r) => r.map(cellText).join(" | "));
    return [`Table ${key} (${t.num_rows} rows${t.num_rows > maxRows ? `, first ${maxRows} shown` : ""}):`, t.schema.map((f) => f.name).join(" | "), ...rows].join("\n");
  }).join("\n\n");
}

// The language of the answer follows the question (ADR-0030): Dutch when the
// question reads as Dutch, English otherwise.
export function answerLanguage(question) {
  return language(question).name;
}
// simulation: the tables and notes come from a simulation run (its processes or
// equations, its results and scenarios), so a why-question may be answered from
// them; for a table of a dataset a why-question is always not_answerable.
// basis: the app computed facts for this question, so it is answered from them:
// "source" (figures straight from a source: what they show, causes are not in them),
// "computed" (a why-analysis) or "made" (how the result came about).
export const ANSWER_FROM_FACTS = "The facts above do answer this. Say in plain words what the figures show, with the years and values from the facts, and if they hold no cause, end with one sentence that says so. Write the three lines again, with ANSWER: with_numbers.";
const BASIS_RULE = {
  source: '- "not_answerable": only when the question is about something that is not in the facts at all. The figures come straight from a source and the app computed what they show: the periods of rise and fall, the change after a year, the other series and the other groups. Any question about the chart, also a why-question, is answered from these facts with "with_numbers": say when the series rises and falls and by how much, whether the other series and groups move the same way, and how the sources differ. End with one plain sentence that the cause is not in this data. Never name or suggest a cause yourself (no crisis, policy or event).',
  computed: '- "not_answerable": only when the question is about something that is not in the facts at all. The app computed a why-analysis; its lines are in the notes. Explain a why-question from those lines, the largest contribution first, and add no cause of your own.',
  made: '- "not_answerable": only when the question is about something that is not in the facts at all. The notes say how the figures came about: from which data, by which steps. Explain a why-question from those, and say plainly what they do not show. Add no cause of your own.',
  message: '- "not_answerable": do not use it here. The question is about a message of the app; there is no table. Answer "in_words": say in plain words what the message means, whether something went wrong, and what the person can do now, if anything. Use only the message and the explanation of the app about it, and add no cause of your own.',
};
function explainInstruction(ds, lang = "English", { simulation = false, basis = null } = {}) {
  return [
      `You answer the question of someone without a background in statistics, in ${lang}, using only the table below. First choose the form of the answer (ANSWER):`,
      '- "with_numbers": the question asks for numbers and the table gives them. "BEFORE" introduces the table (what was computed, what the columns mean); the table is shown after it; "AFTER" says what stands out and what the table does not show.',
      '- "in_words": the question asks for an explanation or a judgement, not for numbers. Answer in words in "BEFORE", without numbers; "AFTER" may be empty. The table is then not shown with the answer.',
      BASIS_RULE[basis] ? BASIS_RULE[basis] : simulation
        ? '- "not_answerable": the data does not answer the question. The data comes from a simulation run: its structure (processes, resources or equations), its results and its scenarios are given, so explain a why-question from them, as a chain from cause to effect (for example: a resource is busy all the time, so its queue grows). Use not_answerable only when the data really does not show the cause.'
        : '- "not_answerable": the table does not answer the question (other data or another level needed). A why-question is always not_answerable: the table shows how things are, not what causes them. Say honestly in "BEFORE" why not and what the table does show; "AFTER" may be empty.',
      basis ? "At most seven short sentences in all. Use only numbers that appear literally in the facts or the tables, rounded if you like. Do not compute anything yourself." : "At most five short sentences in all. Use only numbers that appear literally in the table, rounded if you like. Do not compute anything yourself: no percentages, ratios, differences or totals that are not in the table.",
      "Columns: count = rows with a value, missing = rows without a value, mean = average, std = standard deviation, sum = sum.",
      ds.notes ? `About the dataset: ${[].concat(ds.notes).join(" ")}` : "",
      `Write exactly three lines, without formatting. Keep the labels ANSWER, BEFORE and AFTER as they are; write the text after BEFORE and AFTER in ${lang}:\nANSWER: with_numbers, in_words or not_answerable\nBEFORE: ...\nAFTER: ...`,
    ].filter(Boolean).join("\n");
}
const explainData = (question, ds, title, tables) => `Question: ${question.trim()}\nDataset: ${ds.title}\nComputation: ${title}\n\n${tableText(tables)}\n\nAnswer in ${answerLanguage(question)}.`;

export function explainMessages(question, ds, title, tables, opts = {}) {
  return [
    { role: "system", content: explainInstruction(ds, answerLanguage(question), opts) },
    { role: "user", content: explainData(question, ds, title, tables) },
  ];
}

// The same request as one more turn of the form conversation: the system
// prompt and earlier turns stay as they are, so WebLLM reuses what it already
// read and the next question does not read the form instruction again.
export function explainTurn(question, ds, title, tables) {
  return {
    role: "user",
    content: `New task, for this message only: do not fill in a form and do not write JSON. The computation for the previous question has been run.\n${explainInstruction(ds, answerLanguage(question))}\n\n${explainData(question, ds, title, tables)}`,
  };
}

// Numbers in the text ("1.234,5", "1,234.5", "57,5", "12%") that match no
// number in the tables, at the precision the text gives. Small counts (0-10)
// and years in the table are fine.
export function checkNumbers(text, tables, known = []) {
  const values = [...Object.values(tables).flatMap((t) => t.rows.flat()), ...known].filter((v) => typeof v === "number" && Number.isFinite(v));
  const readings = (tok) => {
    const out = new Set();
    const nl = tok.replace(/\./g, "").replace(",", ".");
    const en = tok.replace(/,/g, "");
    for (const s of [nl, en, tok.replace(",", ".")]) if (/^\d+(\.\d+)?$/.test(s)) out.add(s);
    return [...out];
  };
  const fits = (s) => {
    const x = Number(s);
    const dec = (s.split(".")[1] ?? "").length;
    const tol = 0.5 * 10 ** -dec + 1e-9;
    return values.some((v) => Math.abs(v - x) <= tol || Math.abs(Math.abs(v) - x) <= tol
      || (x >= 1000 && Math.abs(v - x) <= 0.005 * Math.abs(v))); // "ongeveer 17 miljoen" style rounding of big numbers
  };
  const bad = [];
  for (const m of text.matchAll(/\d[\d.,]*\d|\d/g)) {
    const tok = m[0];
    const r = readings(tok);
    if (!r.length) continue;
    if (r.some((s) => Number(s) <= 10 && !s.includes("."))) continue;
    if (!r.some(fits)) bad.push(tok);
  }
  return [...new Set(bad)];
}
