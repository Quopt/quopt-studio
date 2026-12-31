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
// The document of /formula (formulas.js): what is filled in equals the result of the step, and
// what does not is left out and said.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { explainAny, stepMD, stepHTML, docHTML, docMD, factsOf } from "../formulas.js";
import { parse, namesIn } from "../formula.js";

const dir = new URL("../../steps/", import.meta.url), read = (n, f) => JSON.parse(readFileSync(new URL(`${n}/${f}`, dir), "utf8"));
const make = (n, x) => { const def = read(n, "step.json"); return { id: "s", title: "T", module: def.id, does: "", params: {}, def, text: read(n, "explain.json"), tables: {}, ...x }; };

// every explain.json: its formulas can be read, and every symbol and check it uses exists
const own = readdirSync(dir).filter((n) => existsSync(new URL(`${n}/explain.json`, dir)));
assert.ok(own.length >= 5);
for (const n of own) {
  const e = read(n, "explain.json"), def = read(n, "step.json"), known = new Set(Object.keys(e.symbols ?? {}).map((k) => k.toLowerCase()));
  assert.equal(known.size, Object.keys(e.symbols ?? {}).length, `${n}: two symbols differ only in capitals`);
  for (const f of e.formulas ?? []) for (const m of [f.math ?? []].flat()) for (const v of namesIn(parse(m))) assert.ok(known.has(v), `${n}: ${v} in “${m}” is not explained`);
  for (const f of e.formulas ?? []) for (const w of [f.when ?? {}].flat()) for (const k of Object.keys(w)) assert.ok(k in def.params.properties || ["simple", "constant", "weighted", "normal", "groups", "equal"].includes(k), `${n}: when ${k}`);
  assert.ok(e.what && e.assumptions.length);
}

// 2, 4, 9: mean 5, squared distances 9 + 1 + 16 = 26, standard deviation √13
const calc = { parts: [{ name: "a", at: { output: "table", row: 0 }, column: "a", values: { n: 3, missing: 1, total: 15, S: 26 }, rows: { columns: ["x"], rows: [[2], [4], [9]], of: 3 } }] };
const table = (std) => ({ "s.table": { columns: ["column", "count", "sum", "mean", "std"], rows: [["a", 3, 15, 5, std]], num_rows: 1 } });
const good = explainAny(make("stats_describe", { calc, tables: table(Math.sqrt(13)), rows: { rows_in: 4 } })), md = stepMD(good);
assert.equal(good.checks.wrong, 0); assert.ok(good.checks.equal >= 4);
assert.match(md, /s = √\(26 \/ \(3 − 1\)\) = 3\.60555/); assert.match(md, /all 3 rows/); assert.match(md, /1 more are missing|1 more is missing/);
// a result that differs: no figures there, and it is said
const bad = explainAny(make("stats_describe", { calc, tables: table(4) }));
assert.equal(bad.checks.wrong, 1); assert.doesNotMatch(stepMD(bad), /= 3\.60555/); assert.match(stepMD(bad), /left out here/); assert.match(stepHTML(bad), /did not match/); assert.ok(factsOf(bad).warning);
// a sum of rows that is not the total: the table is left out
const off = structuredClone(calc); off.parts[0].rows.rows[2] = [8];
assert.ok(explainAny(make("stats_describe", { calc: off, tables: table(Math.sqrt(13)) })).checks.wrong > 0);
// before a run, and after a log that failed
const none = explainAny(make("stats_describe", { params: { columns: ["a"] } }));
assert.match(stepHTML(none), /appear when the model has run/); assert.ok(factsOf(none).figures);
assert.match(stepMD(explainAny(make("stats_describe", { calc: { failed: "too big" } }))), /too big/);

// a simulation: a stock, a flow, a table inside a formula and a delay
const structure = { columns: ["name", "kind", "group", "units", "reads", "equation", "doc", "title"], num_rows: 4, rows: [["Tank", "stock", "", "litre", "", "0", "", ""], ["In", "flow", "", "", "", "2 * LOOKUP(curve, Tank)", "", ""], ["Late", "aux", "", "", "", "SMOOTH(Tank, 3)", "", ""], ["Half", "aux", "", "", "", "Tank / 2", "", ""]] };
const log = { dt: 0.5, start: 0, stop: 10, steps: 20, constants: {}, flows: { tank: { in: ["in"], out: [] } }, moments: [{ time: 1, next_time: 1.5, step: 2, now: { tank: 4, in: 7, late: 3, half: 2 }, next: { tank: 7.5 }, points: { in: [{ x: 4, x0: 3, y0: 3, x1: 5, y1: 4 }] } }] };
const sim = explainAny(make("sim_system_dynamics", { calc: log, tables: { "s.structure": structure } })), text = stepMD(sim);
assert.equal(sim.checks.wrong, 0); assert.match(text, /In = 2 × 3\.5 = 7/); assert.match(text, /Tank one step later = 4 \+ 0\.5 × \(?7\)? = 7\.5/); assert.match(text, /Late = 3/); assert.match(text, /looks back in time/);

// names from data stay text
const evil = structuredClone(calc); evil.parts[0].column = evil.parts[0].name = "<img src=x>";
const page = docHTML([explainAny(make("stats_describe", { calc: evil, tables: table(Math.sqrt(13)), title: "<b>" }))], { title: "<script>", sources: [{ title: "<i>" }] });
assert.doesNotMatch(page, /<img|<script>|<h2>1\. <b>|<li><i>/); assert.match(docMD([good], { title: "x" }), /^# x: how it is calculated/);
assert.ok(JSON.stringify(factsOf(good)).length < 1000);
console.log("formulas ok");
