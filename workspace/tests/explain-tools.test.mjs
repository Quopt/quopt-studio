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
// node app/workspace/tests/explain-tools.test.mjs — the explain steps the tools
// explain_contribution, explain_prediction and explain_spread run (owner, 2026-12-21),
// and whyPipeline leaving out the steps that read the solver (a discrete event model's
// replications). The numbers themselves are tested in python/tests/test_explain_steps.py.
import assert from "node:assert/strict";
import { explainPipeline, contributionStep, predictionStep, spreadStep, scenarioSpread, toolTable, importanceText } from "../explain-tools.js";
import { whyPipeline } from "../assistant.js";

const P = { id: "m", title: "M", steps: [
  { id: "src", module: "io.embedded_source", params: { data: "t" } },
  { id: "other", module: "io.embedded_source", params: { data: "u" } },
  { id: "agg", module: "stats.aggregate", inputs: { data: "src.data" }, params: { group_by: ["year", "region"], aggregates: [{ fn: "sum", column: "deaths" }] } },
  { id: "c", module: "data.compute", inputs: { data: "agg.data" }, params: { name: "per_1000", expr: "sum_deaths / pop * 1000" } },
  { id: "chart", module: "viz.chart", inputs: { data: "c.data" } },
  { id: "fit", module: "stats.logistic_regression", inputs: { data: "src.data" }, params: { outcome: "y", predictors: ["x"] } },
  { id: "fc", module: "ts.forecast", inputs: { data: "other.data" }, params: { time: "month", value: "n", season: 12 } },
  { id: "mc", module: "sim.monte_carlo", inputs: { model: "c.data" }, params: { outputs: ["water"] } },
] };

// Only the steps the explain step reads, back to the data, then the explain step.
const xs = contributionStep(P.steps[3], "data", { by: "year" });
assert.deepEqual(xs.params, { by: "year", expr: "sum_deaths / pop * 1000", name: "per_1000" });
assert.deepEqual(explainPipeline(P, xs).steps.map((s) => s.id), ["src", "agg", "c", "explain"]);
assert.equal(P.steps.length, 8, "the model's pipeline is not changed");

// stats.aggregate: its first aggregate, two group columns are periods and parts.
assert.deepEqual(contributionStep(P.steps[2], "data").params, { value: "sum_deaths", by: "year", parts: "region" });
assert.deepEqual(contributionStep({ ...P.steps[2], params: { group_by: ["region"], aggregates: [{ fn: "mean", column: "x", name: "mx" }] } }, "data").params, { value: "mx", parts: "region" });
assert.throws(() => contributionStep(P.steps[0], "data"), /value/);

// Predictions: a logistic regression on the log-odds, a forecast with its season, a trained model through ml.explain.
const lp = predictionStep(P.steps[5], { row: 3 });
assert.deepEqual([lp.module, lp.inputs, lp.params], ["stats.explain_prediction", { coefficients: "fit.coefficients", data: "src.data" }, { row: 3, link: "logit" }]);
assert.throws(() => predictionStep(P.steps[5], {}), /row/);
assert.deepEqual(predictionStep(P.steps[6], { period: "2027-12" }).params, { period: "2027-12", time: "month", value: "n", season: 12 });
assert.deepEqual(predictionStep({ id: "tr", module: "ml.train", inputs: { data: "src.data" } }).inputs, { model: "tr.model", data: "src.data" });
assert.throws(() => predictionStep(P.steps[3]), /regression, ts.forecast or ml.train/);

// Spread: Monte Carlo through its correlations.
assert.deepEqual(spreadStep(P.steps[7]).inputs, { runs: "mc.sensitivity" });
assert.equal(spreadStep(P.steps[7]).params.output, "water");
assert.deepEqual(spreadStep({ id: "s", module: "sim.sensitivity", params: { output: "customers" } }).inputs, { runs: "s.runs" });
assert.throws(() => spreadStep(P.steps[3]), /scenarios/);

// Scenarios ranked by how far they move a variable, with what they change.
const rows = [["population", "Food", 300, 100, 160, 60], ["population", "Fewer births", 300, 100, 80, -20], ["food", "Food", 300, 5, 9, 80]];
const sp = scenarioSpread(rows, "Population", [{ title: "Food", variants: ["more_food"] }, { title: "Fewer births", variants: [] }],
  { more_food: { of: "constants", changes: [{ column: "value", was: 1, value: 2 }] } });
assert.deepEqual(sp.table.rows.map((r) => [r[0], r[3], r[5]]), [["Food", 60, 75], ["Fewer births", -20, 25]]);
assert.match(sp.text, /Food: 160 \(\+60, \+60%\), 75% of all differences; it changes more_food: value 1 → 2/);
assert.equal(scenarioSpread(rows, "nope"), null);

// Worker tables as tool tables.
assert.deepEqual(toolTable({ schema: [{ name: "a" }, { name: "b" }], rows: [[1.234567891, "x"]], num_rows: 1 }), { columns: ["a", "b"], rows: [[1.2346, "x"]], num_rows: 1 });
assert.match(importanceText({ schema: [{ name: "feature" }, { name: "importance" }, { name: "sd" }], rows: [["flavanoids", 0.3, 0.02]] }, "train"), /flavanoids: 0.3 \(± 0.02\)/);

// whyPipeline: the solver, its charts and every step that reads the solver are left out (clinic: 20 days of replications).
const des = { id: "clinic", steps: [
  { id: "src", module: "io.embedded_source", params: { data: "s" } },
  { id: "des", module: "sim.discrete_event", version: "1.0.0", inputs: { sources: "src.data" }, params: { stop: 480, seed: 7, save_every: 5 } },
  { id: "chart", module: "viz.chart", inputs: { data: "des.timeline" } },
  { id: "days", module: "sim.replications", inputs: { model: "des.summary" } },
  { id: "after", module: "data.head", inputs: { data: "days.data" } },
] };
const defs = [{ id: "sim.des_explain", version: "1.0.0", explains: "sim.discrete_event", params: { properties: { stop: {}, seed: {}, target: {} } }, inputs: [] }, { id: "viz.chart", kind: "visualization" }];
const wf = whyPipeline(des, defs, { name: "wait", title: "Mean waiting time [minute]" }, null, "why do patients wait?");
assert.deepEqual(wf.steps.map((s) => s.id), ["src", "why"]);
assert.deepEqual(wf.steps[1].params, { stop: 480, seed: 7, target: "wait", year: null });
console.log("explain-tools: explain steps for contributions, predictions, spreads and scenarios ok; whyPipeline leaves out what reads the solver");
