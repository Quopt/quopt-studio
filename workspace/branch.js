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
import { PACKS, rx, sentences } from "../locales/index.js";
//
// "Add Germany graphs the same way as the Netherlands" (ROADMAP A6b, owner
// 2026-12-18): copy a branch of the pipeline with another filter value.
// A fixed action: the request names a new value and an existing one; the
// action finds the filter step that selects the existing value, copies it
// and every step after it, and puts the new value (and its name, in titles)
// in the copies. Shared inputs (a labels table, say) stay shared.
// Pure functions, no DOM; tested in Node: tests/branch.test.mjs.

// Country names by ISO 3166 alpha-3 code (the codes of Eurostat, OECD and
// ILO answers after SDMX normalisation), from every phrase pack; the English
// name comes first and is the one shown.
export const COUNTRIES = {};
for (const p of PACKS) for (const [code, names] of Object.entries(p.countries ?? {})) (COUNTRIES[code] ??= []).push(...names);
// Eurostat writes two-letter codes; the SDMX profiles map them, but a model may keep them.
const ISO2 = { AT: "AUT", BE: "BEL", BG: "BGR", HR: "HRV", CY: "CYP", CZ: "CZE", DK: "DNK", EE: "EST", FI: "FIN", FR: "FRA", DE: "DEU", EL: "GRC", GR: "GRC",
  HU: "HUN", IE: "IRL", IT: "ITA", LV: "LVA", LT: "LTU", LU: "LUX", MT: "MLT", NL: "NLD", PL: "POL", PT: "PRT", RO: "ROU", SK: "SVK", SI: "SVN",
  ES: "ESP", SE: "SWE", NO: "NOR", CH: "CHE", IS: "ISL", UK: "GBR", GB: "GBR", US: "USA" };

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(rx("^{the}\\s+"), "").trim();

// A word from a request to a country: {code, name} or null.
export function countryOf(word) {
  const w = norm(word);
  if (!w) return null;
  const up = String(word).trim().toUpperCase();
  if (COUNTRIES[up]) return { code: up, name: COUNTRIES[up][0] };
  if (ISO2[up]) return { code: ISO2[up], name: COUNTRIES[ISO2[up]][0] };
  for (const [code, names] of Object.entries(COUNTRIES)) if (names.some((n) => norm(n) === w)) return { code, name: names[0] };
  return null;
}

// The request, in any language of the phrase packs ("copy_branch"): {to, from}
// as written, or null. For example: add Germany graphs the same way as the
// Netherlands; make the same charts for Germany as for the Netherlands.
const WORD = "([A-Za-zÀ-ÿ][\\wÀ-ÿ' -]*?)"; // lazy: "Germany graphs" leaves "graphs" to the pattern
// "Add a column ratio as mass divided by length" has the same form (owner, 2026-12-27): it is a request for a
// copy only between two countries, or with one and a short name next to it when charts are asked.
const aboutCountries = (to, from, q) => {
  const known = [to, from].filter((x) => countryOf(x)).length, other = countryOf(to) ? from : to;
  return known === 2 || (known === 1 && other.trim().split(" ").length < 4 && rx("\\b(?:{drawn})").test(q));
};
const REQS = sentences("copy_branch", WORD);
export function parseCopyRequest(q) {
  const t = String(q ?? "").trim().replace(/\s+/g, " ");
  for (const re of REQS) {
    const m = re.exec(t);
    if (m && norm(m[1]) !== norm(m[2]) && aboutCountries(m[1], m[2], t)) return { to: m[1].trim(), from: m[2].trim() };
  }
  return null;
}

// Filter steps that select a value: [{step, index (of the where clause), column}].
export function branchesFor(pipeline, value) {
  const out = [];
  for (const s of pipeline?.steps ?? []) {
    if (s.module !== "data.filter") continue;
    (s.params?.where ?? []).forEach((w, i) => {
      if (w?.op === "==" && String(w.value).toUpperCase() === String(value).toUpperCase()) out.push({ step: s.id, index: i, column: w.column });
    });
  }
  return out;
}

const refsOf = (s) => Object.values(s.inputs ?? {}).map((r) => String(r).split(".")[0]);

// The step and every step that reads from it, directly or further down, in pipeline order.
export function downstream(pipeline, id) {
  const set = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of pipeline.steps) if (!set.has(s.id) && refsOf(s).some((r) => set.has(r))) { set.add(s.id); grew = true; }
  }
  return pipeline.steps.filter((s) => set.has(s.id));
}

// Replace a value and its name in every string of the params (case kept for names).
function swap(v, from, to) {
  if (Array.isArray(v)) return v.map((x) => swap(x, from, to));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x, from, to)]));
  if (typeof v !== "string") return v;
  if (v.toUpperCase() === String(from.code).toUpperCase()) return to.code;
  let out = v;
  for (const n of from.names ?? []) {
    if (!n) continue;
    const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    out = out.replace(re, to.name);
  }
  return out;
}

// Copy the branch that starts at filter step `stepId` with another value.
// from/to: {code, name, names?}. Returns {steps (the copies), ids: old id -> new id}.
export function copyBranch(pipeline, stepId, from, to) {
  const steps = downstream(pipeline, stepId);
  if (!steps.length) throw new Error(`no step '${stepId}'`);
  const taken = new Set(pipeline.steps.map((s) => s.id));
  const suffix = String(to.code).toLowerCase().replace(/[^a-z0-9]+/g, "");
  const ids = {};
  for (const s of steps) {
    let id = `${s.id}_${suffix}`, k = 2;
    while (taken.has(id)) id = `${s.id}_${suffix}${k++}`;
    taken.add(id); ids[s.id] = id;
  }
  const fromAll = { ...from, names: [...new Set([from.name, ...(COUNTRIES[from.code] ?? [])])].sort((a, b) => b.length - a.length) };
  const copies = steps.map((s) => {
    const c = JSON.parse(JSON.stringify(s));
    c.id = ids[s.id];
    if (c.inputs) c.inputs = Object.fromEntries(Object.entries(c.inputs).map(([k, r]) => { const [sid, out] = String(r).split("."); return [k, ids[sid] ? `${ids[sid]}.${out}` : r]; }));
    if (c.params) c.params = swap(c.params, fromAll, to);
    if (c.title) c.title = swap(c.title, fromAll, to);
    delete c.show;
    return c;
  });
  return { steps: copies, ids };
}

// Everything the command needs, or a reason why not: {ok, from, to, branch, text}.
export function planCopy(pipeline, q, availableCodes = null) {
  const req = parseCopyRequest(q);
  if (!req) return null;
  const from = countryOf(req.from), to = countryOf(req.to);
  if (!from || !to) return { ok: false, text: `I could not tell which ${!from ? `country “${req.from}”` : `country “${req.to}”`} is. Name it in English, or by its three-letter code (NLD, DEU).` };
  const found = branchesFor(pipeline, from.code);
  if (!found.length) return { ok: false, text: `No step in the pipeline selects ${from.name} (${from.code}), so there is nothing to copy. Add a filter step with ${found.length ? "" : `${from.code} `}first.` };
  if (branchesFor(pipeline, to.code).length) return { ok: false, text: `The pipeline already has a step that selects ${to.name} (${to.code}).` };
  if (availableCodes && !availableCodes.includes(to.code)) return { ok: false, text: `${to.name} (${to.code}) is not in the data of this model (it has ${availableCodes.join(", ")}). Add it to the data reference first.` };
  return { ok: true, from, to, branch: found[0] };
}
