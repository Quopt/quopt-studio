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
// Step checks and the parameter form of a step (owner, 2026-12-18).
// Pure functions, tested in tests/step-check.test.mjs:
// - stepProblems: what is broken in a pipeline, per step, in plain words
//   (a removed dataset, an input that no longer exists, a missing or wrong
//   parameter). A pipeline with problems does not run.
// - paramFields: the form controls for a step, made from its module schema.
// - readParams: the values of that form back into parameters, with checks.
import { findDef } from "../editor/model.js";

const typeOf = (p) => (Array.isArray(p?.type) ? p.type.find((t) => t !== "null") ?? p.type[0] : p?.type);
const nullable = (p) => Array.isArray(p?.type) && p.type.includes("null");

// { stepId: [problem, ...] } for every step with a problem. defs.failed: the step types whose
// definition did not load at the start (step-types.js).
export function stepProblems(wf, defs, model) {
  const out = {};
  const add = (id, msg) => (out[id] ??= []).push(msg);
  const before = new Map(); // id -> def of the steps above
  for (const s of wf?.steps ?? []) {
    const def = findDef(defs, s.module, s.version);
    if (!def) {
      const other = defs.filter((d) => d.id === s.module).map((d) => d.version);
      add(s.id, defs.failed?.some((f) => f.id === s.module) ? `The step type ${s.module} could not be loaded, so this step cannot run. Choose Try again at the top of the page.` : other.length ? `Module ${s.module} has no version ${s.version} here (available: ${other.join(", ")}).` : `Unknown module ${s.module}: this step cannot run.`);
      before.set(s.id, null);
      continue;
    }
    const n = s.params?.data;
    if (n !== undefined && n !== null && n !== "" && !model?.data?.[n]) {
      add(s.id, `Dataset “${n}” is not in this model (removed or renamed?). Choose another dataset in the step's parameters, or add it again on the Data page.`);
    }
    for (const inp of def.inputs ?? []) {
      const ref = s.inputs?.[inp.name];
      if (!ref) { if (!inp.optional) add(s.id, `Input “${inp.name}” is not connected to a step above.`); continue; }
      const [from, outName] = String(ref).split(".");
      if (!before.has(from)) { add(s.id, `Input “${inp.name}” reads “${ref}”, but there is no step “${from}” above this one (deleted or renamed?).`); continue; }
      const fd = before.get(from);
      const o = fd?.outputs?.find((x) => x.name === outName);
      if (fd && !o) add(s.id, `Input “${inp.name}”: step “${from}” has no result “${outName}”.`);
      else if (o && inp.type && o.type !== inp.type) add(s.id, `Input “${inp.name}” needs a ${inp.type}; “${ref}” is a ${o.type}.`);
    }
    const props = def.params?.properties ?? {};
    for (const r of def.params?.required ?? []) {
      const v = s.params?.[r];
      if ((v === undefined || v === "" || v === null) && !(r === "path" && n !== undefined) && !(r === "table" && n !== undefined)) add(s.id, `Parameter “${r}” is required.`);
      else if (Array.isArray(v) && !v.length && typeOf(props[r]) === "array") add(s.id, `Parameter “${r}” needs at least one entry.`);
    }
    for (const [k, v] of Object.entries(s.params ?? {})) {
      const p = props[k];
      if (!p) continue;
      const msg = valueProblem(k, v, p);
      if (msg) add(s.id, msg);
    }
    before.set(s.id, def);
  }
  return out;
}

export function valueProblem(k, v, p) {
  if (v === null && nullable(p)) return null;
  const t = typeOf(p);
  if ((t === "number" || t === "integer") && v !== undefined) {
    if (typeof v !== "number" || !Number.isFinite(v)) return `Parameter “${k}” must be a number.`;
    if (t === "integer" && !Number.isInteger(v)) return `Parameter “${k}” must be a whole number.`;
    if (p.minimum !== undefined && v < p.minimum) return `Parameter “${k}” must be at least ${p.minimum}.`;
    if (p.exclusiveMinimum !== undefined && v <= p.exclusiveMinimum) return `Parameter “${k}” must be above ${p.exclusiveMinimum}.`;
    if (p.maximum !== undefined && v > p.maximum) return `Parameter “${k}” must be at most ${p.maximum}.`;
  }
  if (p.enum && v !== undefined && !p.enum.includes(v)) return `Parameter “${k}” must be one of ${p.enum.join(", ")}.`;
  return null;
}

// The form of a step: one field per parameter of its module.
// ctx: { datasets: [name], columns: [name] } — what can be chosen here.
// kinds: data (dataset choice), enum, bool, number, text, columns (list of
// names), rows (a list of small objects, one table row each: sort columns,
// aggregates, conditions), json (anything else that is structured).
export function paramFields(def, params = {}, ctx = {}) {
  const props = def?.params?.properties ?? {};
  const req = new Set(def?.params?.required ?? []);
  const fields = [];
  if ("data" in params || ctx.usesData) {
    const names = ctx.datasets ?? [];
    fields.push({ key: "data", kind: "data", label: "Dataset", value: params.data ?? "", options: names, missing: params.data && !names.includes(params.data),
      help: "Which dataset of this model the step reads (the Data page lists them)." });
  }
  for (const [k, p] of Object.entries(props)) {
    if ((k === "path" || k === "table") && "data" in params) continue; // filled in from the dataset
    if (p.readOnly) continue; // set by the page, never by a form (code.python's approval, A19)
    const t = typeOf(p), v = k in params ? params[k] : undefined;
    const base = { key: k, label: k.replace(/_/g, " "), help: p.description ?? "", required: req.has(k), nullable: nullable(p), default: p.default };
    if (p.enum) fields.push({ ...base, kind: "enum", value: v ?? p.default ?? "", options: p.default === undefined && !base.required ? ["", ...p.enum] : p.enum });
    else if (t === "boolean") fields.push({ ...base, kind: "bool", value: v ?? p.default ?? false });
    else if (t === "number" || t === "integer") fields.push({ ...base, kind: "number", integer: t === "integer", value: v ?? null, min: p.minimum ?? (p.exclusiveMinimum !== undefined ? p.exclusiveMinimum : undefined), max: p.maximum });
    else if (t === "array" && (typeOf(p.items) === "string" || !p.items)) fields.push({ ...base, kind: "columns", value: Array.isArray(v) ? v : [], options: ctx.columns ?? [], ...(p.items?.enum ? { itemOptions: p.items.enum } : {}) });
    else if (t === "array" && rowSubs(p.items, ctx)) fields.push({ ...base, kind: "rows", subs: rowSubs(p.items, ctx), value: Array.isArray(v) ? v : [] });
    else if (t === "string") fields.push({ ...base, kind: "text", expr: p.format === "expression" || p.format === "code", code: p.format === "code", value: v ?? "", options: COLUMN_KEYS.test(k) || p.format === "column" ? ctx.columns ?? [] : [] });
    else fields.push({ ...base, kind: "json", value: v });
  }
  return fields;
}

// A text parameter is a column name when its key says so, or its JSON says "format": "column" (A17).
const COLUMN_KEYS = /^(x|column|group_by|target|value|on|left_on|right_on|loop|weight|key|values|rows|columns)$/;

// The columns of a rows field, or null when an item is not a flat object of
// simple values (then the parameter is edited as JSON).
function rowSubs(items, ctx) {
  if (typeOf(items) !== "object" || !items.properties) return null;
  const req = new Set(items.required ?? []), subs = [];
  for (const [k, p] of Object.entries(items.properties)) {
    const t = typeOf(p), base = { key: k, label: k.replace(/_/g, " "), help: p.description ?? "", required: req.has(k), default: p.default };
    const mixed = Array.isArray(p.type) && p.type.filter((x) => x !== "null").length > 1;
    if (p.enum) subs.push({ ...base, kind: "enum", options: p.enum });
    else if (mixed || !t) subs.push({ ...base, kind: "value" }); // number, text or a list, like data.filter's value
    else if (t === "boolean") subs.push({ ...base, kind: "bool" });
    else if (t === "number" || t === "integer") subs.push({ ...base, kind: "number", integer: t === "integer" });
    else if (t === "string") subs.push({ ...base, kind: "text", options: COLUMN_KEYS.test(k) || p.format === "column" ? ctx.columns ?? [] : [] });
    else return null;
  }
  return subs;
}

// One row of a rows field back into an object. Returns { obj, error }; obj is
// null for a row left empty.
function readRow(subs, raw) {
  const obj = {};
  let filled = false;
  for (const f of subs) {
    const r = raw?.[f.key];
    if (f.kind === "bool") { const b = !!r; if (b !== (f.default ?? false)) obj[f.key] = b; continue; }
    const txt = r === undefined || r === null ? "" : String(r).trim();
    if (txt === "") continue;
    if (f.kind === "enum" && f.default !== undefined && txt === String(f.default) && !f.required) { obj[f.key] = f.options.find((o) => String(o) === txt); continue; }
    filled = true;
    if (f.kind === "number") {
      const x = Number(txt.replace(",", "."));
      if (!Number.isFinite(x)) return { error: `${f.label}: not a number.` };
      obj[f.key] = x;
    } else if (f.kind === "value") {
      if (txt.startsWith("[")) { try { obj[f.key] = JSON.parse(txt); } catch { return { error: `${f.label}: a list is written like ["a", "b"].` }; } }
      else obj[f.key] = /^-?\d+([.,]\d+)?$/.test(txt) ? Number(txt.replace(",", ".")) : txt;
    } else if (f.kind === "enum") {
      const opt = f.options.find((o) => String(o) === txt);
      if (opt === undefined) return { error: `${f.label}: choose one of ${f.options.join(", ")}.` };
      obj[f.key] = opt;
    } else obj[f.key] = txt;
  }
  if (!filled) return { obj: null };
  const miss = subs.find((f) => f.required && obj[f.key] === undefined);
  if (miss) return { error: `Each row needs a ${miss.label}.` };
  return { obj };
}

// Form values back into parameters. raw: { key: string | boolean | string[] }.
// Returns { params, errors: { key: message } }. Fields left empty that are not
// required are left out, so the module's default applies.
export function readParams(fields, raw) {
  const params = {}, errors = {};
  for (const f of fields) {
    const r = raw[f.key];
    if (f.kind === "bool") { if (r !== undefined) params[f.key] = !!r; continue; }
    if (f.kind === "rows") {
      const list = [];
      for (const [i, row] of (Array.isArray(r) ? r : []).entries()) {
        const { obj, error } = readRow(f.subs, row);
        if (error) { errors[f.key] = `Row ${i + 1}: ${error}`; break; }
        if (obj) list.push(obj);
      }
      if (errors[f.key]) continue;
      if (!list.length && f.required) errors[f.key] = "Add at least one row.";
      else if (list.length || f.required || (f.value ?? []).length) params[f.key] = list;
      continue;
    }
    if (f.kind === "columns") {
      const list = Array.isArray(r) ? r : String(r ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      if (list.length || f.required) params[f.key] = list;
      continue;
    }
    const txt = r === undefined || r === null ? "" : String(r).trim();
    if (txt === "") {
      if (f.required && f.default === undefined) errors[f.key] = "Required.";
      else if (f.nullable && f.value === null) params[f.key] = null;
      else if (f.required && f.default !== undefined) params[f.key] = f.default;
      continue;
    }
    if (f.kind === "number") {
      const x = Number(txt.replace(",", "."));
      if (!Number.isFinite(x)) { errors[f.key] = "Not a number."; continue; }
      if (f.integer && !Number.isInteger(x)) { errors[f.key] = "Must be a whole number."; continue; }
      if (f.min !== undefined && x < f.min) { errors[f.key] = `At least ${f.min}.`; continue; }
      if (f.max !== undefined && x > f.max) { errors[f.key] = `At most ${f.max}.`; continue; }
      params[f.key] = x;
    } else if (f.kind === "json") {
      try { params[f.key] = JSON.parse(txt); } catch (e) { errors[f.key] = `Not valid JSON: ${e.message}`; }
    } else if (f.kind === "enum") {
      const opt = f.options.find((o) => String(o) === txt);
      if (opt === undefined) errors[f.key] = `Choose one of ${f.options.join(", ")}.`; else params[f.key] = opt;
    } else params[f.key] = txt;
  }
  return { params, errors };
}
