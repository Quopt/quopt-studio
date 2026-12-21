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
// Tests of compare.js (A10b): concepts, proposed relations, confirmation by a person.
import assert from "node:assert/strict";
import { proposeRelation, conceptOf, relationOf, storeProposal, confirmRelation, comparablePairs, relationLine, mappingProblems, correctionsFor } from "../compare.js";

const def = (o) => ({ measure: "Unemployment rate (ILO definition)", unit: "% of labour force", age: "15-74", sex: "total", method: "EU Labour Force Survey (harmonised)", adjustment: "none (annual average)", frequency: "annual", ...o });
const m = { data: {
  eu: { title: "Eurostat", definition: def({ coverage: "EU" }) },
  oecd: { title: "OECD", definition: def({ measure: "Harmonised unemployment rate (ILO definition)", age: "15 and over", coverage: "OECD" }) },
  eu_m: { title: "Eurostat monthly", definition: def({ frequency: "monthly", adjustment: "seasonally adjusted" }) },
  reg: { title: "Registered", definition: def({ measure: "Registered unemployed job seekers (UWV)" }) },
  gdp: { title: "GDP", definition: { measure: "GDP at current prices", unit: "million euro" } },
  bare: { title: "Unemployment, no definition" },
} };
assert.equal(conceptOf(m.data.eu), "unemployment_rate");
assert.equal(conceptOf(m.data.gdp), "gdp");
assert.deepEqual(proposeRelation(m.data.eu, { definition: def({ coverage: "world" }) }), { relation: "Exact", differs: [], reason: "definition, population, method and unit are stated the same" });
const p = proposeRelation(m.data.eu, m.data.oecd);
assert.equal(p.relation, "Approximate");
assert.deepEqual(p.differs, ["age"]);
assert.match(p.reason, /age \(15-74 \/ 15 and over\)/);
assert.deepEqual(proposeRelation(m.data.eu, m.data.eu_m), { relation: "Convertible", differs: ["frequency", "adjustment"], reason: proposeRelation(m.data.eu, m.data.eu_m).reason });
assert.equal(proposeRelation(m.data.eu, m.data.reg).relation, "Incompatible");
assert.equal(proposeRelation(m.data.eu, m.data.gdp).relation, "Incompatible");
assert.equal(proposeRelation(m.data.eu, m.data.bare).relation, "Unknown");

// Unconfirmed shows Unknown with the proposal; a person confirms; Unknown takes it back.
let r = relationOf(m, "eu", "oecd");
assert.equal(r.relation, "Unknown"); assert.equal(r.proposed, "Approximate"); assert.equal(r.confirmed, false);
storeProposal(m, "eu", "oecd");
assert.equal(m.mappings.series.eu.concept, "unemployment_rate");
assert.equal(relationOf(m, "oecd", "eu").relation, "Unknown");
assert.match(relationLine(m, relationOf(m, "eu", "oecd")), /eu ↔ oecd: Unknown; proposed Approximate \(differs in age\), not confirmed/);
r = confirmRelation(m, "oecd", "eu", "Exact", { by: "Bart", note: "the OECD takes Eurostat's figure for EU countries", at: "2026-12-18" });
assert.equal(r.relation, "Exact"); assert.equal(r.confirmed_by, "Bart");
assert.equal(m.mappings.relations.length, 1);
assert.equal(relationLine(m, r, (n) => m.data[n].title), "Eurostat ↔ OECD: Exact");
r = confirmRelation(m, "eu", "reg", "Incompatible", { by: "Bart" });
assert.equal(relationLine(m, r, (n) => m.data[n].title), "Eurostat ↔ Registered: Incompatible (differs in measure)");
assert.equal(comparablePairs(m).length, 3);
assert.deepEqual(mappingProblems(m), []);
assert.throws(() => confirmRelation(m, "eu", "oecd", "Same"), /one of/);
confirmRelation(m, "eu", "oecd", "Unknown");
assert.equal(relationOf(m, "eu", "oecd").relation, "Unknown");
assert.match(mappingProblems({ data: { a: {} }, mappings: { series: { x: { concept: "wages" } }, relations: [{ a: "a", b: "a", relation: "Exact" }] } }).join(" | "), /not a data entry.*unknown concept.*without confirmed_by/);
// A10c: each facet that differs names its visible correction step.
assert.deepEqual(correctionsFor(["unit", "frequency", "adjustment", "age", "sex"]).map((c) => c.step), ["harm.unit", "harm.frequency", "harm.seasonal_adjust", "harm.age_group"]);
assert.deepEqual(relationOf(m, "eu", "oecd").corrections.map((c) => c.step), ["harm.age_group"]);
console.log("compare: concepts, five relations proposed from definitions, Unknown until a person confirms, correction step per differing facet");
