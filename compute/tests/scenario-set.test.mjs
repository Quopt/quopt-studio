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
// Scenario sets: expansion, checks, merging and percentiles (SPEC-003).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkScenarioSet, expandScenarioSet, mergeResults, percentileBands, quantile, deepMerge } from "../scenario-set.js";

const dir = new URL("../../../workflows/scenario-sets/", import.meta.url);
const refDir = new URL("../../../test/reference/scenario-sets/", import.meta.url); // sets on PyWorld3 (test side)
const load = (n) => JSON.parse(fs.readFileSync(new URL(n, fs.existsSync(new URL(n, dir)) ? dir : refDir), "utf8"));

test("the example sets are valid", () => {
  for (const f of fs.readdirSync(dir)) assert.deepEqual(checkScenarioSet(load(f)), [], f);
});

test("partition adds one condition per value and keeps the base's", () => {
  const set = load("vk100_describe_per_year.json");
  const tasks = expandScenarioSet(set);
  assert.equal(tasks.length, 9);
  const where = tasks[2].workflow.steps[0].params.where;
  assert.equal(where.length, 3);
  assert.deepEqual(where[2], { column: "jaar", op: "==", value: 2019 });
  assert.equal(set.base.steps[0].params.where.length, 2, "base unchanged");
  assert.equal(tasks[2].label, "jaar = 2019");
});

test("scenarios merge objects and replace arrays", () => {
  const base = { schema_version: "0.1", id: "b", steps: [{ id: "w", module: "sim.world3", version: "0.2.0", params: { pyear: 2030, constants: { nruf2: 1, lyf2: 1 }, variables: ["pop"] } }] };
  const tasks = expandScenarioSet({ schema_version: "0.1", type: "scenario_set", base, scenarios: [
    { id: "low", overrides: { w: { params: { constants: { nruf2: 0.5 }, variables: ["nrfr"] } } } },
    { id: "same" },
  ] });
  assert.deepEqual(tasks[0].workflow.steps[0].params, { pyear: 2030, constants: { nruf2: 0.5, lyf2: 1 }, variables: ["nrfr"] });
  assert.deepEqual(tasks[1].workflow.steps[0].params, base.steps[0].params);
  assert.deepEqual(deepMerge({ a: { b: 1 } }, { a: { c: 2 } }), { a: { b: 1, c: 2 } });
});

test("monte carlo: reproducible, in range, base first", () => {
  const set = load("world3_monte_carlo_1000.json");
  const a = expandScenarioSet(set);
  const b = expandScenarioSet(set);
  assert.equal(a.length, 1001);
  assert.equal(a[0].id, "base");
  assert.deepEqual(a.map((t) => t.workflow), b.map((t) => t.workflow));
  const v = a.slice(1).map((t) => t.workflow.steps[0].params.constants.lyf2);
  assert.ok(Math.min(...v) >= 1 && Math.max(...v) <= 2);
  assert.equal(a[5].workflow.steps[0].params.pyear, 2030);
  assert.equal(new Set(a.map((t) => JSON.stringify(t.workflow.steps[0].params))).size, 1001);
});

test("invalid sets are explained", () => {
  const errs = checkScenarioSet({ schema_version: "0.1", type: "scenario_set", base: { steps: [{ id: "s" }] }, partition: { step: "x", column: "", values: [] }, monte_carlo: { n: 0 } });
  assert.ok(errs.some((e) => e.includes("exactly one")));
  assert.ok(errs.some((e) => e.includes("partition.step")));
  assert.ok(errs.some((e) => e.includes("monte_carlo.seed")));
  assert.throws(() => expandScenarioSet({}), /invalid scenario set/);
});

test("merge puts tables under each other with the partition value first", () => {
  const set = load("vk100_describe_per_year.json");
  const tasks = expandScenarioSet(set).slice(0, 2);
  const tab = (x) => ({ tables: { "describe.table": { schema: [{ name: "column", type: "string" }, { name: "mean", type: "number" }], rows: [["woz", x]], num_rows: 1 } } });
  const m = mergeResults(set, [...tasks, { id: "t3", label: "x" }], [tab(1), tab(2), { errors: ["boom"] }]);
  assert.deepEqual(m.tables["describe.table"].schema.map((f) => f.name), ["jaar", "column", "mean"]);
  assert.deepEqual(m.tables["describe.table"].rows, [[2017, "woz", 1], [2018, "woz", 2]]);
  assert.equal(m.failed.length, 1);
});

test("percentile bands per time step", () => {
  const run = (k) => ({ tables: { "w.s": { schema: [{ name: "time" }, { name: "pop" }], rows: [[1900, k], [1901, 10 * k]] } } });
  const r = percentileBands([1, 2, 3, 4, 5].map(run), "w.s", ["pop", "nope"], [0, 50, 100]);
  assert.deepEqual(r.time, [1900, 1901]);
  assert.deepEqual(r.bands.pop.p50, [3, 30]);
  assert.deepEqual(r.bands.pop.p0, [1, 10]);
  assert.equal(r.runs, 5);
  assert.equal(quantile(Float64Array.from([1, 2, 3, 4]), 0.25), 1.75); // as numpy.percentile
});
