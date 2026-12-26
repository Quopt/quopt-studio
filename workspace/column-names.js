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
// Readable names for difficult columns (ROADMAP A49): ALLSKY_SFC_SW_DWN shows as the name its
// source gives it, or as the name a person gave it. Display only: steps, code and data keep the
// name of the column itself.
//
// A name is kept per dataset in the model file (SPEC-004):
//   data.<dataset>.column_names = { "<column>": { "name": "...", "from": "source" | "user" | "model" } }
// An empty name from "user": the person removed the name of the source.
// from "model" is a proposal of the language model that a person accepted.
//
// Other modules ask readableNames(ref, columns, ctx) for the names in the result of a step. A column
// is followed back through the steps to its dataset; a column that a step calculated, changed or
// renamed has no readable name here, for the name would no longer be true.
// Pure, no DOM; tested in Node: tests/column-names.test.mjs.
import { columnsOfRef } from "./step-columns.js";

export const MAX_NAME = 120;
const FROM = ["source", "user", "model"];
export const cleanName = (text) => String(text ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME).trim();
// "Life expectancy" and "years" -> "Life expectancy (years)"; a unit that is already in the title is not said twice.
export function withUnit(title, unit) {
  const t = cleanName(title), u = cleanName(unit);
  return !t || !u || t.toLowerCase().includes(u.toLowerCase()) ? t : `${t} (${u})`;
}
// The titles of a long table that has a code column and a title column per dimension ("Sex", "Sex_title"):
// dims: [{id, title}] as the source gives them. One that says no more than its id is left out.
export function dimensionTitles(dims) {
  const out = {};
  for (const { id, title } of dims) if (cleanName(title) && bare(title) !== bare(id)) Object.assign(out, { [id]: `${cleanName(title)}, code`, [`${id}_title`]: cleanName(title) });
  return out;
}
const bare = (s) => String(s ?? "").toLowerCase().replace(/[\s_.-]+/g, "");

// ---- the names in a data entry of the model
const entryNames = (entry) => (entry?.column_names && typeof entry.column_names === "object" ? entry.column_names : {});
export const nameIn = (entry, column) => (Object.hasOwn(entryNames(entry), column) ? cleanName(entryNames(entry)[column]?.name) : "") || null;
// An empty name removes it. For data with a source that is written down (name ""), so that reading
// the source again does not bring its name back.
export function setName(entry, column, name, from = "user") {
  const text = cleanName(name), all = { ...entryNames(entry) };
  if (text || (from === "user" && entry.source !== undefined)) Object.defineProperty(all, column, { value: { name: text, from }, enumerable: true, configurable: true, writable: true });
  else delete all[column];
  if (Object.keys(all).length) entry.column_names = all; else delete entry.column_names;
  return text || null;
}
// What a source says about its columns: {column: title}. Kept as names, except where the title says
// no more than the column itself; a name that a person typed is never replaced, one they removed or
// a proposal they accepted only when they ask for the names of the source (again). True when something changed.
export function keepSourceNames(entry, titles, { again = false } = {}) {
  if (!entry) return false;
  const was = JSON.stringify(entry.column_names ?? null);
  for (const [column, title] of Object.entries(titles ?? {})) {
    const text = cleanName(title), old = Object.hasOwn(entryNames(entry), column) ? entryNames(entry)[column] : null;
    if (old && old.from !== "source" && !(again && (!old.name || old.from === "model"))) continue;
    if (text && bare(text) !== bare(column)) setName(entry, column, text, "source");
  }
  return JSON.stringify(entry.column_names ?? null) !== was;
}
export function checkColumnNames(data) {
  const errs = [];
  for (const [ds, d] of Object.entries(data ?? {})) {
    const all = d?.column_names;
    if (all === undefined) continue;
    if (!all || typeof all !== "object" || Array.isArray(all)) { errs.push(`data '${ds}': column_names must be an object of columns`); continue; }
    for (const [c, x] of Object.entries(all)) {
      if (typeof x?.name !== "string" || (!x.name.trim() && x.from !== "user") || x.name.length > MAX_NAME) errs.push(`data '${ds}': column_names '${c}' needs a name of 1 to ${MAX_NAME} characters`);
      if (!FROM.includes(x?.from)) errs.push(`data '${ds}': column_names '${c}': from is ${FROM.join(", ")}`);
    }
  }
  return errs;
}

// ---- from a step's result back to the dataset
const CALC = { mean: "average", sum: "total", min: "lowest", max: "highest", median: "median" };
// Steps that hand on every column as it is, apart from the columns they make or change (own).
const PASS = {
  "data.distinct": () => [], "data.sort": () => [], "data.missing": () => [], "data.head": () => [], "data.sample": () => [], "data.validate": () => [],
  "data.filter": () => [], "data.cast": () => [], "data.dedupe": () => [], "viz.table": () => [],
  "data.compute": (p) => [p.name], "data.recode": (p) => [p.into || p.column], "data.text": (p) => [p.into || p.column],
  "data.rank": (p) => [p.into || `${p.method ?? "rank"}_${p.column}`],
  "data.window": (p) => [p.into || (p.column ? `${p.function ?? "moving_average"}_${p.column}` : p.function)],
  "data.bin": (p) => [p.into || `${p.column}_class`], "data.top_n": () => ["place"],
  "data.split": (p) => [p.into || (p.method === "kfold" ? "fold" : "split")], "data.weight": () => ["case_weight"],
  "harm.unit": (p) => (p.replace ? p.columns ?? [] : []),
};
// The columns of datasets that a column of a result comes from: [{data, column, calc?, veto?}], or
// null when it was made on the way. More than one: tables put together. veto: it counts only when it
// has another name. ctx: as for columnsOfRef, {wf, model, mem, defs}. memo: kept over calls for one question.
export function originsOf(ref, column, ctx, memo = { at: new Map(), cols: new Map() }) {
  const key = `${ref}\n${column}`;
  if (!memo.at.has(key)) { memo.at.set(key, null); memo.at.set(key, trace(String(ref ?? ""), column, ctx, memo)); } // null meanwhile: steps in a circle
  return memo.at.get(key);
}
function trace(ref, column, ctx, memo) {
  const id = ref.split(".")[0], out = ref.slice(id.length + 1), s = ctx.wf?.steps?.find((x) => x.id === id);
  if (!s) return null;
  const p = s.params ?? {}, back = (r, c = column) => (r ? originsOf(r, c, ctx, memo) : null);
  const has = (r, c) => { const k = columnsOfRef(r, ctx, memo.cols)?.columns; return k ? k.some((x) => x.name === c) : null; };
  if (s.module === "viz.chart") { // its series: the columns of the table, also when several rows make one point
    if (out !== "series") return null;
    if (p.per && p.calc === "count" && column !== p.x) return null;
    const from = back(s.inputs?.data);
    if (from || !p.per) return from;
    const m = /^(.+)_(min|max)$/.exec(column);
    return m ? back(s.inputs?.data, m[1])?.map((o) => (o.calc ? null : { ...o, calc: m[2] })).filter(Boolean) ?? null : null;
  }
  const first = ctx.defs?.find((d) => d.id === s.module && d.version === s.version)?.outputs?.[0]?.name ?? "data";
  if (out !== first) return null;
  if (s.module.startsWith("io.")) {
    const e = ctx.model?.data?.[p.data];
    if (!e || p.read === "dictionary") return null;
    const known = e.embedded?.columns ?? e.columns;
    return nameIn(e, column) || !known?.length || known.some((c) => (c?.name ?? c) === column) ? [{ data: p.data, column }] : null;
  }
  const input = s.inputs?.data ?? Object.values(s.inputs ?? {})[0];
  if (Object.hasOwn(PASS, s.module)) return PASS[s.module](p).includes(column) ? null : back(input);
  switch (s.module) {
    case "data.select": {
      const e = (p.columns ?? []).find((x) => x.keep !== false && (String(x.rename ?? "").trim() || x.column) === column);
      return e ? (e.column === column ? back(input) : null) : (p.columns ?? []).some((x) => x.column === column) ? null : back(input);
    }
    case "data.dates": return (p.parts ?? ["year", "month"]).some((x) => `${p.prefix || `${p.column}_`}${x}` === column) ? null : back(input);
    case "data.unpivot": return (p.keep ?? []).includes(column) ? back(input) : null;
    case "data.pivot": return (p.rows ?? []).includes(column) ? back(input) : null;
    case "stats.aggregate": {
      if ((p.group_by ?? []).includes(column)) return back(input);
      const a = (p.aggregates ?? []).find((x) => !x.name && x.column && `${x.fn}_${x.column}` === column);
      if (!a || !CALC[a.fn]) return null;
      const from = back(input, a.column);
      return from?.some((o) => o.calc) ? null : from?.map((o) => ({ ...o, calc: a.fn })) ?? null;
    }
    case "data.join": {
      const L = s.inputs?.left, R = s.inputs?.right;
      if (["semi", "anti"].includes(p.how)) return back(L);
      const on = p.on?.length ? p.on : (p.left_on ?? []).filter((x, i) => x === p.right_on?.[i]);
      if (on.includes(column)) { const l = back(L); return l ? [...l, ...(back(R) ?? []).map((o) => ({ ...o, veto: true }))] : null; }
      if (has(L, column) !== false) return back(L);
      if (has(R, column)) return back(R);
      const sfx = p.suffix ?? "_right", base = sfx && column.endsWith(sfx) ? column.slice(0, -sfx.length) : null;
      return base && has(L, base) && has(R, base) ? back(R, base) : null;
    }
    case "data.stack": { // one column under one name: every table that has it must mean the same
      if (p.match === "position" || column === p.source_column) return null;
      const from = Object.values(s.inputs ?? {}).filter((r) => has(r, column) !== false).map((r) => back(r));
      return from.length && from.every(Boolean) ? from.flat() : null;
    }
    default: return null;
  }
}
// The readable name that goes with origins, or null: none, or tables that do not agree.
export function nameOfOrigins(model, origins) {
  let name = null;
  for (const o of origins ?? []) {
    const n = nameIn(model?.data?.[o.data], o.column);
    if (!n && o.veto) continue;
    const full = n && (o.calc ? `${n}, ${CALC[o.calc]}` : n);
    if (!full || (name && name !== full)) return null;
    name = full;
  }
  return name;
}

// ---- what is shown
// Names next to each other must differ: a name that two columns share, or that is another column's
// own name, gets the original name with it. names: {column: readable name}; gives {column: text}.
export function tellApart(names, columns) {
  const n = Object.create(null), out = {}, low = (x) => String(x).toLowerCase();
  for (const c of columns) if (Object.hasOwn(names, c) && names[c]) n[low(names[c])] = (n[low(names[c])] ?? 0) + 1;
  const own = new Set(columns.map(low));
  for (const c of columns) if (Object.hasOwn(names, c) && names[c]) out[c] = n[low(names[c])] > 1 || (own.has(low(names[c])) && low(names[c]) !== low(c)) ? `${names[c]} (${c})` : names[c];
  return out;
}
// THE LOOKUP. The readable names in the result of a step: {column: text}, only for columns that have one.
//   ref: "step.output"; columns: names, or objects with a name; ctx: {wf, model, mem, defs}, as in step-columns.js.
export function readableNames(ref, columns, ctx) {
  const list = columns.map((c) => c?.name ?? c), memo = { at: new Map(), cols: new Map() }, names = {};
  if (!Object.values(ctx.model?.data ?? {}).some((d) => d?.column_names)) return names; // nothing to look for
  for (const c of list) { const x = nameOfOrigins(ctx.model, originsOf(ref, c, ctx, memo)); if (x) names[c] = x; }
  return tellApart(names, list);
}
// The names of the columns of one dataset: {column: text}.
export function datasetNames(entry, columns) {
  const list = columns.map((c) => c?.name ?? c);
  return tellApart(Object.fromEntries(list.map((c) => [c, nameIn(entry, c)]).filter(([, x]) => x)), list);
}
// The column a person means by its readable or its own name; null when none or more than one fits.
export function columnNamed(word, columns, names) {
  const list = columns.map((c) => c?.name ?? c), w = String(word ?? "").trim().toLowerCase(), one = (x) => (x.length === 1 ? x[0] : null);
  if (list.includes(String(word))) return String(word);
  return one(list.filter((c) => c.toLowerCase() === w)) ?? one(list.filter((c) => String(names[c] ?? "").toLowerCase() === w));
}

// ---- a proposal by the language model: never a name before a person accepts it
// A name that says little by itself: a code, an abbreviation or a word that fits any figure.
export function isDifficult(column) {
  const c = String(column);
  if (/^(value|val|obs_value|obs|measure|figure|amount|data|x|y|z|series|status|flag)$/i.test(c)) return true;
  if (/^[A-Za-z]{1,3}\d+[A-Za-z0-9_]*$/.test(c) || /^[A-Z][A-Z0-9_.]{2,}$/.test(c)) return true;
  const parts = c.split(/[\s_.-]+/).filter(Boolean);
  return parts.length > 1 && parts.some((x) => /^[a-z]{2,}$/i.test(x) && !/[aeiouy]/i.test(x)); // unempl_rt
}
// The columns to propose a name for: difficult ones without a name, and those with a name from the source,
// which can be as technical as the column (the language model leaves plain ones alone). Never one that a person typed, accepted or removed.
export const mayPropose = (entry, column) => !Object.hasOwn(entryNames(entry), column) || entryNames(entry)[column].from === "source";
export const toPropose = (entry, columns) => columns.filter((c) => mayPropose(entry, c) && (nameIn(entry, c) || isDifficult(c)));
// What stands in brackets at the end of a source's name, mostly the unit: a simpler name keeps it.
const tail = (name) => /\s*(\([^()]*\))$/.exec(cleanName(name))?.[1] ?? "";
const untailed = (name) => cleanName(name).replace(/\s*\([^()]*\)$/, "");
export const PROPOSAL_SCHEMA = { type: "object", properties: { names: { type: "array", maxItems: 8, items: { type: "object", properties: { column: { type: "string" }, name: { type: "string" } }, required: ["column", "name"] } } }, required: ["names"] };
// facts: {title, about}; columns: [{name, type?, examples?, source?}], at most 8 per question; source: the source's own name for it.
export function proposalMessages(facts, columns) {
  return [{ role: "system", content: "You give table columns a short readable name in plain English, two to six words. Use only what the title, the description, the column name and the example values tell. Do not guess a unit. When you cannot tell what a column means, leave its name empty. Where the source describes a column, give a simpler name with the same meaning in everyday words, and leave out nothing that makes it a different figure; leave the name empty when the description is plain already. Answer with JSON." },
    { role: "user", content: `Table: ${cleanName(facts.title)}${facts.about ? `\nAbout: ${String(facts.about).replace(/\s+/g, " ").slice(0, 400)}` : ""}\nColumns:\n${columns.map((c) => `- ${c.name}${c.type ? ` (${c.type})` : ""}${c.examples?.length ? `: ${c.examples.map(String).join(", ").slice(0, 80)}` : ""}${c.source ? `; the source describes it as: ${cleanName(c.source)}` : ""}`).join("\n")}\n\nGive {"names": [{"column", "name"}]} with the column names exactly as written above.` }];
}
// The usable proposals of an answer: {column: name}; a column that was not asked, an empty name, the name
// itself or the source's name again is left out. What stands in brackets in the source's name (the unit) comes along.
export function readProposals(answer, columns) {
  const asked = new Map(columns.map((c) => [c?.name ?? c, c?.source ?? ""])), out = {};
  for (const x of Array.isArray(answer?.names) ? answer.names : []) {
    const t = cleanName(x?.name), src = asked.get(x?.column);
    if (!asked.has(x?.column) || !t || t.length > 80 || bare(t) === bare(x.column) || Object.hasOwn(out, x.column)) continue;
    if (src && [bare(src), bare(untailed(src))].includes(bare(t))) continue;
    const unit = src ? tail(src) : "", name = unit && !t.toLowerCase().includes(unit.toLowerCase()) ? `${tail(t) ? untailed(t) : t} ${unit}` : t;
    if (name.length <= MAX_NAME) out[x.column] = name;
  }
  return out;
}
