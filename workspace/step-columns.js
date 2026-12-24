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
// The columns a step can choose from, with their type and an example, also before the model
// has run and after a step was changed (owner, 2026-12-23: the columns are known once the
// input is chosen, so nobody has to type a name). In this order:
//   1. the last run of the same steps: nothing above the step was changed since then;
//   2. worked out from the settings, for the steps whose result follows from them;
//   3. an earlier run in which something above the step was different: a good guess.
// Pure, no DOM; tested in Node: tests/step-columns.test.mjs.
import { dayOf } from "./charts.js";

const LOOKS = new Set(["title", "chart_size", "names", "colours", "legend", "axis_start"]);
// What a result depends on: the step, its settings and everything above it. Every step above is
// written once, on a line of its own, and named by its line number where it is used: the text grows
// with the pipeline. Steps with the same settings and inputs share a line; their own names do not count.
export function signature(wf, id) {
  const steps = new Map((wf?.steps ?? []).map((x) => [x.id, x])), lines = new Map(), at = new Map();
  const sorted = (o) => Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
  const lineOf = (x) => {
    const s = steps.get(x);
    if (!s) return null;
    if (at.has(x)) return at.get(x);
    at.set(x, null); // steps in a circle: no line yet
    const params = Object.fromEntries(sorted(s.params).filter(([k]) => !(s.module.startsWith("viz.") && LOOKS.has(k))));
    const line = JSON.stringify([s.module, params, sorted(s.inputs).map(([k, ref]) => [k, String(ref).slice(String(ref).indexOf(".") + 1), lineOf(String(ref).split(".")[0])])]);
    if (!lines.has(line)) lines.set(line, lines.size);
    at.set(x, lines.get(line));
    return at.get(x);
  };
  return lineOf(id) === null ? null : [...lines.keys()].join("\n");
}

const isDate = (v) => typeof v === "string" && (dayOf(v) !== null || /^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}$/.test(v) || /^\d{4}(JJ|KW|MM)\d{2}$/.test(v)) && !/^\d{4}$/.test(v);
export function columnType(type, values = []) {
  const seen = values.filter((v) => v !== null && v !== undefined && v !== "");
  if (type === "number" || (!type && seen.length && seen.every((v) => typeof v === "number"))) return "number";
  if (seen.length && seen.every(isDate)) return "date";
  return type || seen.length ? "text" : null;
}
// A run's tables and samples as columns, kept per result: {"read.data": {sig, columns, rows, num_rows}}.
export function rememberColumns(mem, wf, reply, defs = []) {
  const keep = (ref, names, types, rows, n) => {
    const sig = signature(wf, ref.split(".")[0]);
    if (!sig) return;
    mem[ref] = { sig, num_rows: n ?? rows.length, rows: rows.slice(0, 20), columns: names.map((name, i) => { const vals = rows.slice(0, 20).map((r) => r[i]); return { name, type: columnType(types?.[i], vals), ex: vals.find((v) => v !== null && v !== undefined && v !== "") ?? null }; }) };
  };
  for (const [ref, t] of Object.entries(reply?.tables ?? {})) keep(ref, t.schema.map((f) => f.name), t.schema.map((f) => (f.type === "string" ? "text" : f.type)), t.rows ?? [], t.num_rows);
  for (const [id, sm] of Object.entries(reply?.samples ?? {})) {
    const s = wf.steps.find((x) => x.id === id), outs = defs.find((d) => d.id === s?.module && d.version === s?.version)?.outputs ?? [{ name: "data" }];
    const ref = `${id}.${outs[0]?.name ?? "data"}`;
    if (outs.length === 1 && !reply.tables?.[ref] && sm.columns?.length) keep(ref, sm.columns, (sm.types ?? []).map((t) => (t === "string" ? "text" : t)), sm.rows ?? [], sm.num_rows);
  }
  return mem;
}

const own = (name, type = "number") => ({ name, type, ex: null });
const plus = (cols, ...more) => [...cols.filter((c) => !more.some((m) => m.name === c.name)), ...more];
const SAME = new Set(["data.distinct", "data.sort", "data.missing", "data.head", "data.sample", "data.validate", "viz.table"]);
// The columns that follow from the settings, or null when only a run can tell.
function derive(s, cols, model) {
  const p = s.params ?? {}, data = () => cols(s.inputs?.data ?? Object.values(s.inputs ?? {})[0]);
  if (s.module.startsWith("io.")) {
    const d = model?.data?.[p.data], c = d?.embedded?.columns ?? d?.columns ?? p.table?.columns, rows = d?.embedded?.rows ?? p.table?.rows ?? [];
    if (!c?.length) return null;
    return c.map((x, i) => { const name = typeof x === "string" ? x : x.name, vals = rows.slice(0, 20).map((r) => (Array.isArray(r) ? r[i] : r?.[name])); return { name, type: columnType(x?.type === "string" ? "text" : x?.type, vals), ex: vals.find((v) => v !== null && v !== undefined && v !== "") ?? null }; });
  }
  if (s.module === "stats.aggregate") {
    const c = data() ?? [];
    return [...(p.group_by ?? []).map((g) => c.find((x) => x.name === g) ?? own(g, null)), ...(p.aggregates?.length ? p.aggregates : [{ fn: "count" }]).map((a) => own(a.name || (a.column ? `${a.fn}_${a.column}` : a.fn)))];
  }
  if (s.module === "data.join") {
    const L = cols(s.inputs?.left), R = cols(s.inputs?.right);
    if (!L || !R) return null;
    if (["semi", "anti"].includes(p.how)) return L;
    const on = p.on ?? [], same = new Set(on.length ? on : (p.left_on ?? []).filter((x, i) => x === p.right_on?.[i])), out = [...L];
    for (const c of R) if (!same.has(c.name) || p.how === "cross") out.push({ ...c, name: out.some((x) => x.name === c.name) ? `${c.name}${p.suffix ?? "_right"}` : c.name });
    return out;
  }
  const c = data();
  if (!c) return null;
  const find = (n) => c.find((x) => x.name === n);
  if (SAME.has(s.module)) return c;
  switch (s.module) {
    case "data.filter": return p.columns?.length ? p.columns.map((n) => find(n) ?? own(n, null)) : c;
    case "data.compute": return p.name ? plus(c, own(p.name, p.type === "text" ? "text" : p.type === "number" ? "number" : null)) : null;
    case "data.cast": return c.map((x) => ((p.columns ?? []).includes(x.name) ? { ...x, type: p.to ?? "number" } : x));
    case "data.dates": return p.column ? [...c, ...(p.parts ?? ["year", "month"]).map((x) => own(`${p.prefix || `${p.column}_`}${x}`, x === "date" ? "date" : x === "period_type" ? "text" : "number")), ...(p.difference_to ? [own(`days_${p.column}_to_${p.difference_to}`)] : [])] : null;
    case "data.recode": return p.into ? plus(c, own(p.into, null)) : c;
    case "data.text": return p.operation === "split" || (p.operation === "length" && !p.into) ? null : p.into ? plus(c, own(p.into, p.operation === "length" ? "number" : "text")) : c;
    case "data.rank": return p.column ? plus(c, own(p.into || `${p.method ?? "rank"}_${p.column}`)) : null;
    case "data.window": return p.function || p.column ? plus(c, own(p.into || (p.column ? `${p.function ?? "moving_average"}_${p.column}` : p.function))) : null;
    case "data.bin": return p.column ? plus(c, own(p.into || `${p.column}_class`, "text")) : null;
    case "data.top_n": return [...c, own("place")];
    case "data.split": return plus(c, p.method === "kfold" ? own(p.into || "fold") : own(p.into || "split", "text"));
    case "data.weight": return plus(c, own("case_weight"));
    default: return null;
  }
}

// {columns, how: "run" | "settings" | "earlier"} for one result ("read.data"), or null.
// seen: the results already worked out for this question, so an input that several steps share is done once.
export function columnsOfRef(ref, ctx, seen = new Map()) {
  const text = String(ref ?? "");
  if (!seen.has(text)) { seen.set(text, null); seen.set(text, workOut(text, ctx, seen)); } // null meanwhile: steps in a circle
  return seen.get(text);
}
function workOut(text, { wf, model, mem = {}, defs = [] }, seen) {
  const id = text.split(".")[0], s = wf?.steps?.find((x) => x.id === id);
  if (!s) return null;
  const kept = mem[text];
  if (kept && kept.sig === signature(wf, id)) return { columns: kept.columns, how: "run" };
  const def = defs.find((d) => d.id === s.module && d.version === s.version), first = def?.outputs?.[0]?.name;
  if (!first || text.slice(id.length + 1) === first) {
    let sure = true;
    const cols = derive(s, (r) => { const c = r ? columnsOfRef(r, { wf, model, mem, defs }, seen) : null; if (c?.how === "earlier") sure = false; return c?.columns ?? null; }, model);
    if (cols) {
      const was = new Map((kept?.columns ?? []).map((c) => [c.name, c])); // the type and example of an earlier run, where the settings do not tell
      return { columns: cols.map((c) => ({ ...c, type: c.type ?? was.get(c.name)?.type ?? null, ex: c.ex ?? was.get(c.name)?.ex ?? null })), how: sure ? "settings" : "earlier" };
    }
  }
  return kept ? { columns: kept.columns, how: "earlier" } : null;
}

// What a step reads: [{input, ref, columns, how, rows, num_rows}], columns null when unknown.
export function inputsOf(s, ctx) {
  return Object.entries(s?.inputs ?? {}).map(([input, ref]) => { const c = columnsOfRef(ref, ctx), m = ctx.mem?.[ref]; return { input, ref: String(ref), columns: c?.columns ?? null, how: c?.how ?? null, rows: m?.rows ?? null, num_rows: m?.num_rows ?? null }; });
}
// Every column the step can choose from: of all its inputs, or of its own dataset for a step that reads data.
export function choicesFor(s, ctx) {
  const out = new Map(), ins = inputsOf(s, ctx);
  // The columns of the main table are not known yet: only those of a second table (titles, a code list) would mislead.
  const main = ins.find((i) => i.input === "data") ?? ins[0];
  if (!main || main.columns) for (const i of ins) for (const c of i.columns ?? []) if (!out.has(c.name)) out.set(c.name, { ...c, from: i.input });
  if (!ins.length) for (const c of derive(s, () => null, ctx.model) ?? []) out.set(c.name, c);
  return { columns: [...out.values()], known: ins.every((i) => i.columns) , how: ins.some((i) => i.how === "earlier") ? "earlier" : ins[0]?.how ?? null };
}
// The steps above a step, itself left out: what must run to know its columns.
export function upstream(wf, id) {
  const keep = new Set(), walk = (x) => { const s = wf.steps.find((q) => q.id === x); for (const ref of Object.values(s?.inputs ?? {})) { const f = String(ref).split(".")[0]; if (!keep.has(f)) { keep.add(f); walk(f); } } };
  walk(id);
  return wf.steps.filter((s) => keep.has(s.id));
}
