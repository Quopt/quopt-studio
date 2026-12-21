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
// Compare and harmonise, phase 1 (ROADMAP A10b, ADR-0036): which common
// concept a source measures, and how two sources relate. The relation is
// proposed from the stated definitions (rules, the same at every size) and
// stays Unknown until a person confirms it: a wrong "Exact" is worse than
// none. Mappings live in the model file under `mappings`:
//
//   mappings: {
//     series: { <data name>: { concept, metadata?: [address, ...] } },
//     relations: [ { a, b, proposed, differs: [facet], reason,
//                    relation?, confirmed_by?, confirmed_at?, note? } ]
//   }

export const RELATIONS = ["Exact", "Convertible", "Approximate", "Incompatible", "Unknown"];
export const RELATION_TEXT = {
  Exact: "definition, population, method and unit match",
  Convertible: "comparable after a justified transformation (unit, frequency, adjustment)",
  Approximate: "largely comparable, with a relevant difference",
  Incompatible: "a different definition or population; do not compare directly",
  Unknown: "not decided: not enough metadata, or not confirmed by a person",
};
// The four core concepts; a basis tells definitions of one concept apart (ILO unemployment vs registered job seekers).
export const CONCEPTS = {
  unemployment_rate: { title: "Unemployment rate", words: ["unemployment", "unemployed", "werkloos"], bases: { ilo: ["ilo"], registered: ["registered", "claimant", "uwv", "geregistreerd"] } },
  gdp: { title: "Gross domestic product", words: ["gdp", "gross domestic product", "bbp", "bruto binnenlands product"], bases: { nominal: ["current prices", "nominal"], volume: ["volume", "constant prices", "chain-linked", "real"] } },
  inflation: { title: "Inflation (consumer prices)", words: ["inflation", "consumer price", "cpi", "hicp", "inflatie", "consumentenprijs"], bases: { hicp: ["hicp", "harmonised index"], cpi: ["cpi", "consumer price index"] } },
  population: { title: "Population", words: ["population", "inhabitants", "bevolking", "inwoners"], bases: { register: ["register"], estimate: ["estimate", "mid-year"] } },
};
// Facets per kind of difference, from serious to mild; coverage (which countries) and notes do not decide.
const POPULATION = ["age", "sex", "population"], METHOD = ["method"], CONVERTIBLE = ["unit", "frequency", "adjustment"];
const norm = (v) => String(v ?? "").trim().toLowerCase();
const has = (text, words) => words.some((w) => norm(text).includes(w));

export function conceptOf(entry) {
  const text = `${entry?.definition?.measure ?? ""} ${entry?.title ?? ""}`;
  return Object.entries(CONCEPTS).find(([, c]) => has(text, c.words))?.[0] ?? null;
}
export function basisOf(concept, definition) {
  const c = CONCEPTS[concept];
  if (!c) return null;
  const text = `${definition?.measure ?? ""} ${definition?.method ?? ""}`;
  return Object.entries(c.bases).find(([, words]) => has(text, words))?.[0] ?? null;
}

// A proposal for two data entries: {relation, differs, reason}.
export function proposeRelation(a, b, { conceptA = conceptOf(a), conceptB = conceptOf(b) } = {}) {
  const da = a?.definition, db = b?.definition;
  if (!da || !db) return { relation: "Unknown", differs: [], reason: `no definition stated for ${!da ? "the first" : "the second"} source` };
  if (!conceptA || !conceptB) return { relation: "Unknown", differs: [], reason: "the common concept is not known for both sources" };
  if (conceptA !== conceptB) return { relation: "Incompatible", differs: ["measure"], reason: `different concepts: ${CONCEPTS[conceptA].title} and ${CONCEPTS[conceptB].title}` };
  const ba = basisOf(conceptA, da), bb = basisOf(conceptA, db);
  if (ba && bb && ba !== bb) return { relation: "Incompatible", differs: ["measure"], reason: `different definitions: ${da.measure} and ${db.measure}` };
  const differs = [...POPULATION, ...METHOD, ...CONVERTIBLE].filter((f) => (da[f] || db[f]) && norm(da[f]) !== norm(db[f]));
  const says = (fs) => fs.map((f) => `${f} (${da[f] ?? "not stated"} / ${db[f] ?? "not stated"})`).join(", ");
  if (!ba || !bb) return { relation: "Unknown", differs, reason: `the definition basis is not stated for ${!ba ? "the first" : "the second"} source${differs.length ? `; also differ: ${says(differs)}` : ""}` };
  const pop = differs.filter((f) => POPULATION.includes(f)), meth = differs.filter((f) => METHOD.includes(f));
  if (pop.length || meth.length) return { relation: "Approximate", differs, reason: `same definition; differs in ${says(differs)}` };
  if (differs.length) return { relation: "Convertible", differs, reason: `same definition and population; converts by ${says(differs)}` };
  return { relation: "Exact", differs: [], reason: "definition, population, method and unit are stated the same" };
}

// The visible correction step for each facet that differs (ADR-0036, A10c). Age is a correction only where the source has the breakdown.
export const CORRECTIONS = { unit: "harm.unit", frequency: "harm.frequency", adjustment: "harm.seasonal_adjust", reference_period: "harm.reference_period", age: "harm.age_group" };
export const correctionsFor = (differs = []) => differs.filter((f) => CORRECTIONS[f]).map((f) => ({ facet: f, step: CORRECTIONS[f] }));

const same = (r, a, b) => (r.a === a && r.b === b) || (r.a === b && r.b === a);
export const relationsOf = (model) => model?.mappings?.relations ?? [];
// The relation as shown: the confirmed one, or Unknown with the proposal beside it.
export function relationOf(model, a, b) {
  const r = relationsOf(model).find((x) => same(x, a, b));
  const proposal = r ?? { ...proposeRelation(model?.data?.[a], model?.data?.[b], { conceptA: conceptFor(model, a), conceptB: conceptFor(model, b) }), a, b };
  const confirmed = !!(r?.relation && r.confirmed_by);
  return { a: r?.a ?? a, b: r?.b ?? b, relation: confirmed ? r.relation : "Unknown", confirmed, proposed: proposal.proposed ?? proposal.relation, differs: (confirmed ? r.differs : proposal.differs) ?? [], reason: proposal.reason ?? "", note: r?.note, confirmed_by: r?.confirmed_by, confirmed_at: r?.confirmed_at, corrections: correctionsFor((confirmed ? r.differs : proposal.differs) ?? []) };
}
export const conceptFor = (model, name) => model?.mappings?.series?.[name]?.concept ?? conceptOf(model?.data?.[name]);
// Every pair of mapped series with the same concept, with its relation.
export function comparablePairs(model, names = Object.keys(model?.mappings?.series ?? {})) {
  const out = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    if (conceptFor(model, names[i]) && conceptFor(model, names[i]) === conceptFor(model, names[j])) out.push(relationOf(model, names[i], names[j]));
  }
  return out;
}
// Write a proposal into the model (no confirmation): the relation stays Unknown.
export function storeProposal(model, a, b) {
  for (const n of [a, b]) if (!model.data?.[n]) throw new Error(`no data '${n}' in this model`);
  const p = proposeRelation(model.data[a], model.data[b], { conceptA: conceptFor(model, a), conceptB: conceptFor(model, b) });
  const ms = (model.mappings ??= {});
  ms.series ??= {};
  for (const n of [a, b]) ms.series[n] ??= { concept: conceptFor(model, n) };
  ms.relations ??= [];
  const old = ms.relations.find((x) => same(x, a, b));
  const row = { a, b, proposed: p.relation, differs: p.differs, reason: p.reason };
  if (old) Object.assign(old, { ...row, a: old.a, b: old.b }); else ms.relations.push(row);
  return relationOf(model, a, b);
}
// A person confirms (or overrules) a relation.
export function confirmRelation(model, a, b, relation, { by = "user", note, differs, at = new Date().toISOString().slice(0, 10) } = {}) {
  if (!RELATIONS.includes(relation)) throw new Error(`relation must be one of ${RELATIONS.join(", ")}`);
  storeProposal(model, a, b);
  const r = model.mappings.relations.find((x) => same(x, a, b));
  if (relation === "Unknown") { delete r.relation; delete r.confirmed_by; delete r.confirmed_at; }
  else Object.assign(r, { relation, confirmed_by: by, confirmed_at: at, ...(differs ? { differs } : {}), ...(note ? { note } : {}) });
  return relationOf(model, a, b);
}
// A person removes a relation (Review concepts and relations): proposal and confirmation go.
export function removeRelation(model, a, b) {
  const rs = model.mappings?.relations ?? [];
  const i = rs.findIndex((x) => same(x, a, b));
  if (i < 0) throw new Error(`no relation between '${a}' and '${b}'`);
  rs.splice(i, 1);
  return { a, b, removed: true };
}
// One line per pair, for charts and answers: "Eurostat ↔ OECD: Approximate (age differs)".
export function relationLine(model, r, title = (n) => n) {
  const facet = ["Approximate", "Incompatible", "Convertible"].includes(r.relation) && r.differs?.length ? ` (differs in ${r.differs.join(", ")})` : "";
  const prop = !r.confirmed ? `; proposed ${r.proposed}${r.differs?.length ? ` (differs in ${r.differs.join(", ")})` : ""}, not confirmed` : "";
  return `${title(r.a)} ↔ ${title(r.b)}: ${r.relation}${facet}${prop}`;
}
// Problems in a model's mappings (model-file.js).
export function mappingProblems(m) {
  const errs = [], ms = m?.mappings;
  if (ms == null) return errs;
  if (typeof ms !== "object" || Array.isArray(ms)) return ["mappings must be an object with series and relations"];
  for (const [n, s] of Object.entries(ms.series ?? {})) {
    if (!m.data?.[n]) errs.push(`mappings: series '${n}' is not a data entry`);
    if (s?.concept != null && !CONCEPTS[s.concept]) errs.push(`mappings: series '${n}' has unknown concept '${s.concept}' (known: ${Object.keys(CONCEPTS).join(", ")})`);
  }
  for (const [i, r] of (ms.relations ?? []).entries()) {
    if (!m.data?.[r?.a] || !m.data?.[r?.b]) errs.push(`mappings: relation ${i + 1} names data that is not in the model`);
    for (const k of ["proposed", "relation"]) if (r?.[k] != null && !RELATIONS.includes(r[k])) errs.push(`mappings: relation ${i + 1} has ${k} '${r[k]}', not one of ${RELATIONS.join(", ")}`);
    if (r?.relation && !r.confirmed_by) errs.push(`mappings: relation ${i + 1} has a relation without confirmed_by; only a person sets it`);
  }
  return errs;
}
