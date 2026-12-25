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
// node app/workspace/tests/repairs.test.mjs — which name was meant, where it stands in a step, and
// the repair of Python code (ROADMAP A48). No example model may get a repair: nothing is wrong there.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { clearMatch, distance, formulaNames, replaceInFormula, replaceInQuery, replaceInCode, readError, repairsOf, applyRepair, ownCodeRepair, withLines, codeMessages, diffLines, columnPlaces } from "../repairs.js";

const dir = new URL("../../python/modules/", import.meta.url);
const defs = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"))).filter((d) => d.id && d.params);
const V = (id) => defs.find((d) => d.id === id).version;

// ---- one name that was clearly meant
assert.equal(distance("rian", "rain"), 1);
for (const [w, opts, want] of [
  ["rian", ["day", "rain", "wind"], "rain"], ["Rain", ["day", "rain"], "rain"], ["mean income", ["mean_income", "region"], "mean_income"], ["regio", ["region", "year"], "region"], ["Koln", ["Köln", "Bonn"], "Köln"],
  ["rain", ["rain_mm", "day"], "rain_mm"], ["rain_mm", ["rain", "day"], "rain"], ["temperatur_min", ["temperature_min", "temperature_max"], "temperature_min"],
  ["rain", ["rain_mm", "rain_days"], null], // two that fit
  ["income_2019", ["income_2020", "region"], null], ["income", ["income_2020"], null], ["pm10", ["pm25"], null], ["2019", ["2020"], null], // another number is another thing
  ["male", ["female"], null], ["men", ["women", "man"], null], ["import", ["export"], null], ["births", ["deaths"], null], ["age", ["wage"], null], // other words
  ["increase", ["decrease"], null], ["a_b", ["a b", "a-b"], null], ["mean", ["mean_income_of_men"], null], ["x", ["y"], null], ["rain", ["rain"], null], ["", ["rain"], null], ["rian", [], null],
]) assert.equal(clearMatch(w, opts), want, `${w} in ${opts}`);

// ---- names in a formula, a query and code
assert.deepEqual(formulaNames("round(rian / 10, 1) if day == 'rian' and `my col` > 1e6 else sqrt(x2)").map((x) => x.name), ["rian", "day", "my col", "x2"]);
assert.equal(replaceInFormula("rian * 2 + max(rian, rian2) + 'rian'", "rian", "rain"), "rain * 2 + max(rain, rian2) + 'rian'");
assert.equal(replaceInFormula("rian + 1", "rian", "rain mm"), "`rain mm` + 1");
assert.equal(replaceInQuery("SELECT Rian, 'rian' FROM a -- rian\nWHERE \"rian\" > 1", "rian", "rain"), "SELECT rain, 'rian' FROM a -- rian\nWHERE rain > 1");
assert.equal(replaceInCode("x = data['rian']; y = data[\"rian\"]; rian = 'rian mm'", "rian", "rain"), "x = data['rain']; y = data[\"rain\"]; rian = 'rian mm'");
assert.equal(replaceInCode("a = data['x']\nb = 'it' + data['rian']", "rian", "d'or"), "a = data['x']\nb = 'it' + data['rian']", "a name with the same quote is left alone");

// ---- what a run says
assert.deepEqual(readError("step 'f' (data.filter): where[0]: column 'rian' does not exist. Columns: ['day', \"it's\", 'rain']"), { step: "f", module: "data.filter", message: "where[0]: column 'rian' does not exist. Columns: ['day', \"it's\", 'rain']", missing: ["rian"], columns: ["day", "it's", "rain"], code: null });
assert.deepEqual(readError("step 'r' (stats.t_test): value: column 'rian' does not exist. Columns: day, rain").columns, ["day", "rain"]);
assert.deepEqual(readError("step 'c' (viz.chart): columns not in the table or not numeric: ['rian']").missing, ["rian"]);
assert.deepEqual(readError("step 'c' (data.filter): columns do not exist: ['rian', 'dya']. Columns: ['day', 'rain']"), { step: "c", module: "data.filter", message: "columns do not exist: ['rian', 'dya']. Columns: ['day', 'rain']", missing: ["rian", "dya"], columns: ["day", "rain"], code: null });
assert.deepEqual(readError("step 'p' (code.python): code (line 3): KeyError: 'rian'").code, { line: 3, type: "KeyError", text: "'rian'", key: "rian" });
assert.equal(readError("Something went wrong"), null);

// ---- the repairs of a step
const model = { data: { weather: { embedded: { columns: ["day", "place", "rain"], rows: [["2025-01-01", "Utrecht", 1], ["2025-01-02", "Zwolle", 2]] } }, far: { source: "https://example.org/a.csv" } } };
const src = { id: "src", module: "io.embedded_source", version: V("io.embedded_source"), params: { data: "weather" } };
const one = (module, params, more = {}) => ({ id: "s", module, version: V(module), inputs: { data: "src.data" }, params, ...more });
const run = (s, { m = model, error = null, steps = [src], mem = {} } = {}) => { const wf = { steps: [...steps, s] }, list = repairsOf(s, { wf, model: m, defs, mem }, error); return list; };
const fixed = (s, opt) => { const list = run(s, opt); assert.equal(list.length, 1, JSON.stringify(list)); applyRepair(s, list[0]); assert.equal(run(s, opt).length, 0, "repaired"); return s; };
assert.equal(fixed(one("data.filter", { where: [{ column: "rian", op: ">", value: 1 }] })).params.where[0].column, "rain");
assert.equal(fixed(one("data.compute", { name: "cm", expr: "rian / 10 + rian" })).params.expr, "rain / 10 + rain");
assert.deepEqual(fixed(one("stats.aggregate", { group_by: ["plcae"], aggregates: [{ fn: "mean", column: "rain" }] })).params.group_by, ["place"]);
assert.deepEqual(fixed(one("viz.chart", { x: "day", primary: ["rian"] })).params.primary, ["rain"]);
assert.deepEqual(run(one("viz.chart", { x: "day", primary: ["rain", "rian"] })), [], "it is in the list already");
assert.equal(fixed(one("data.rules", { rules: [{ name: "wet", when: "rian > 1", reason: "{rian} mm" }] })).params.rules[0].reason, "{rain} mm");
assert.equal(fixed(one("data.filter", { where: [{ column: "place", op: "==", value: "utrecht" }] })).params.where[0].value, "Utrecht");
assert.deepEqual(fixed(one("data.filter", { where: [{ column: "place", op: "in", value: ["Zwole", "Utrecht"] }] })).params.where[0].value, ["Zwolle", "Utrecht"]);
assert.deepEqual(run(one("data.filter", { where: [{ column: "place", op: "==", value: "Paris" }] })), []);
assert.equal(fixed(one("data.join", { how: "inner", on: ["dya"] }, { inputs: { left: "src.data", right: "src.data" } })).params.on[0], "day");
assert.equal(fixed({ ...src, id: "s", params: { data: "wether" } }, { steps: [] }).params.data, "weather");
assert.deepEqual(run({ ...src, id: "s", params: { data: "faar" } }, { steps: [] }), [], "a dataset of another kind is no repair");
assert.equal(fixed(one("data.head", { n: 1 }, { inputs: { data: "scr.data" } }), { steps: [{ ...src, id: "source" }, src] }).inputs.data, "src.data");
assert.equal(fixed(one("data.head", { n: 1 }, { inputs: { data: "src.table" } })).inputs.data, "src.data");
assert.equal(fixed(one("data.join", { how: "Inner", on: ["day"] }, { inputs: { left: "src.data", right: "src.data" } })).params.how, "inner");
// a readable name (A49) typed as the column: the column's own name goes into the step
const named = { data: { weather: { ...model.data.weather, column_names: { rain: { name: "Rainfall (mm)", from: "user" } } } } };
const byTitle = one("viz.chart", { x: "day", primary: ["rainfall (mm)"] });
assert.equal(run(byTitle, { m: named })[0].title, "Rainfall (mm)"); assert.deepEqual(fixed(byTitle, { m: named }).params.primary, ["rain"]);
// a step whose columns only a run can tell: nothing until its error names them
const blind = { id: "p", module: "data.pivot", version: V("data.pivot"), inputs: { data: "src.data" }, params: {} };
const after = () => one("data.sort", { by: [{ column: "rian" }] }, { inputs: { data: "p.data" } });
assert.deepEqual(run(after(), { steps: [src, blind] }), []);
assert.equal(run(after(), { steps: [src, blind], error: "step 's' (data.sort): by[0]: column 'rian' does not exist. Columns: ['day', 'rain']" })[0].right, "rain");
assert.deepEqual(run(after(), { steps: [src, blind], error: "step 'other' (data.sort): by[0]: column 'rian' does not exist. Columns: ['day', 'rain']" }), [], "the error of another step");
assert.equal(fixed(one("data.sql", { query: "SELECT rian FROM a" }), { error: "step 's' (data.sql): query: Binder Error: Referenced column \"rian\" not found in FROM clause!" }).params.query, "SELECT rain FROM a");
assert.equal(columnPlaces(defs.find((d) => d.id === "data.compute"), { name: "new", expr: "a + 1" }).length, 1, "a new name is no column");

// ---- Python code
const code = "x = 1\nif x:\n    y = data['rian']\nresult = {'y': y}";
assert.equal(ownCodeRepair(code, { key: "rian" }, ["day", "rain"]).code, code.replace("rian", "rain"));
assert.equal(ownCodeRepair(code, { key: "snow" }, ["day", "rain"]), null); assert.equal(ownCodeRepair(code, null, ["rain"]), null);
assert.equal(withLines(code, [{ line: 3, code: "y = data['rain']" }]), code.replace("rian", "rain"), "the spaces before the line stay");
assert.equal(withLines(code, [{ line: 1, code: "" }, { line: 4, code: "4| result = {'z': y}" }]), "if x:\n    y = data['rian']\nresult = {'z': y}");
for (const bad of [[], null, [{ line: 9, code: "a" }], [{ line: 1, code: "x = 1" }]]) assert.throws(() => withLines(code, bad));
assert.match(codeMessages({ code, error: { line: 3, type: "KeyError", text: "'rian'" }, inputs: [{ name: "data", columns: [{ name: "rain", type: "number" }] }] })[1].content, /"rain" \(number\)[\s\S]*line 3: KeyError[\s\S]*3\| {5}y = data/);
assert.deepEqual(diffLines("a\nb\nc", "a\nx\nc").map((d) => d.op + d.text), [" a", "-b", "+x", " c"]);

// ---- nothing to repair in a model that works
const root = new URL("../../../", import.meta.url);
let models = 0, steps = 0;
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? files(new URL(`${x.name}/`, d)) : x.name.endsWith(".qs") ? [new URL(x.name, d)] : []));
for (const d of ["models/", "test/fixtures/"]) {
  let list = []; try { list = files(new URL(d, root)); } catch { /* the app on its own, without the example models */ }
  for (const f of list.filter((x) => !/hostile|legacy|format-0/.test(x.pathname))) {
    const m = JSON.parse(readFileSync(f, "utf8")); models++;
    for (const wf of [m.pipeline, ...(m.analyses ?? []).map((a) => a.pipeline)].filter((w) => w?.steps)) for (const s of wf.steps) { steps++; assert.deepEqual(repairsOf(s, { wf, model: m, defs, mem: {} }), [], `${f.pathname}: ${s.id}`); }
  }
}
console.log(`repairs: one clear name, every place in a step, code as a difference; no repair in the ${steps} steps of ${models} models that work`);
