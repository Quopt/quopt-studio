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
// Tests for the editor's workflow model (MVP step 6).
// Run from the workspace root: node --test app/editor/tests/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  addStep, checkLocal, columnsAt, fromJSON, inputChoices, latestDefs, mergeResults, moveStep, newWorkflow,
  openDocument, prepareSplit, removeStep, renameStep, splitCandidates, splitWorkflow, timelineStats, toJSON,
  toScenarioSet, uniqueId, workerRange,
} from "../model.js";

const ROOT = new URL("../../../", import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), "utf8");
const manifest = JSON.parse(read("app/python/manifest.json"));
const defs = manifest.mounts.map((m) => m.src).filter((s) => /^python\/modules\/[^/]+\.json$/.test(s)).map((f) => JSON.parse(read(`app/${f}`)));
const catalog = JSON.parse(read("data/catalog.json"));
const def = (id) => latestDefs(defs).find((d) => d.id === id);
const PARQUET = "data/parquet/cbs_vk100_2017_2025/data.parquet";

// Build the step 2 workflow by clicking (as the editor does), no JSON typed.
function buildByClicks() {
  const wf = newWorkflow("WOZ per year");
  wf.__defs = defs;
  const src = addStep(wf, def("io.parquet_source"));
  src.params.path = PARQUET;
  src.params.columns = ["jaar", "gemiddelde_woz_waarde_woning", "aantal_inwoners"];
  const f = addStep(wf, def("data.filter"));
  f.params.where = [{ column: "aantal_inwoners", op: "not_missing" }];
  const d = addStep(wf, def("stats.describe"));
  d.params.group_by = "jaar";
  return wf;
}

test("module definitions are found through the manifest", () => {
  const ids = latestDefs(defs).map((d) => d.id);
  for (const id of ["io.csv_source", "io.parquet_source", "data.filter", "stats.describe"]) assert.ok(ids.includes(id), id);
  assert.equal(latestDefs(defs)[0].kind, "source"); // sources first in the palette
});

test("adding steps wires each to the step above and gives unique names", () => {
  const wf = buildByClicks();
  assert.deepEqual(wf.steps.map((s) => s.id), ["source", "filter", "describe"]);
  assert.deepEqual(wf.steps[1].inputs, { data: "source.data" });
  assert.deepEqual(wf.steps[2].inputs, { data: "filter.data" });
  assert.equal(wf.steps[0].params.path, PARQUET);
  assert.equal(uniqueId(wf.steps, "filter"), "filter_2");
  assert.deepEqual(checkLocal(wf, defs, catalog), {});
});

test("saved JSON is plain SPEC-002 and round-trips", () => {
  const wf = buildByClicks();
  const text = toJSON(wf);
  const obj = JSON.parse(text);
  assert.deepEqual(Object.keys(obj), ["schema_version", "id", "title", "steps"]);
  assert.ok(!text.includes("__defs"));
  assert.deepEqual(Object.keys(obj.steps[0]), ["id", "module", "version", "params"]); // a source has no inputs field
  assert.equal(toJSON(fromJSON(text)), text);
});

test("every example workflow opens and saves unchanged in meaning", () => {
  for (const f of ["vk100_woz_by_year_parquet.json", "cbs_income_by_province_2024.json", "vk100_woz_describe_full.json", "vk100_woz_by_10km_parquet.json"]) {
    const text = read(`workflows/examples/${f}`);
    const { workflow } = openDocument(text);
    assert.deepEqual(JSON.parse(toJSON(workflow)), JSON.parse(text), f);
    const hints = checkLocal(workflow, defs, catalog);
    if (f === "vk100_woz_by_10km_parquet.json") { // its file has no catalogue entry; the editor reads its meta.json instead
      assert.match(hints.source.join(" "), /not in the dataset catalogue/);
    } else assert.deepEqual(hints, {}, f);
  }
});

test("a workflow written by the language model (step 3 shape) opens", () => {
  const llm = { schema_version: "0.1", id: "q", steps: [
    { id: "source", module: "io.csv_source", version: "1.0.1", params: { path: "data/derived/cbs_86161NED/inkomen_huishoudens_regio.csv", columns: ["regio_naam", "gemiddeld_besteedbaar_inkomen"] } },
    { id: "income", module: "stats.describe", version: "1.0.0", inputs: { data: "source.data" }, params: { group_by: "regio_naam" } }] };
  const { workflow } = openDocument(JSON.stringify(llm));
  assert.deepEqual(checkLocal(workflow, defs, catalog), {});
  // wrapped as {workflow: …}, as some tools return it
  assert.equal(openDocument(JSON.stringify({ workflow: llm })).workflow.steps.length, 2);
  assert.throws(() => openDocument("{nope"), /not valid JSON/);
  assert.throws(() => openDocument('{"a":1}'), /no list 'steps'/);
});

test("quick checks report wrong wiring, unknown columns and modules", () => {
  const wf = buildByClicks();
  wf.steps[2].params.group_by = "provincie";
  wf.steps.push({ id: "x", module: "stats.ols", version: "1.0.0" });
  let h = checkLocal(wf, defs, catalog);
  assert.match(h.describe.join(" "), /Column 'provincie'/);
  assert.match(h.x.join(" "), /Unknown module/);
  wf.steps[1].inputs.data = "describe.table";
  h = checkLocal(wf, defs, catalog);
  assert.match(h.filter.join(" "), /earlier step/);
});

test("columns flow from the source through the filter", () => {
  const wf = buildByClicks();
  assert.deepEqual(columnsAt(wf, 2, catalog).map((c) => c.name), ["jaar", "gemiddelde_woz_waarde_woning", "aantal_inwoners"]);
  wf.steps[1].params.columns = ["jaar"];
  assert.deepEqual(columnsAt(wf, 2, catalog).map((c) => c.name), ["jaar"]);
  wf.steps[0].params.columns = [];
  assert.equal(columnsAt(wf, 1, catalog).length, 180); // all columns of the nine-year set
});

test("rename, move and remove keep the references right", () => {
  const wf = buildByClicks();
  assert.ok(renameStep(wf, "filter", "inhabited"));
  assert.equal(wf.steps[2].inputs.data, "inhabited.data");
  assert.ok(!renameStep(wf, "inhabited", "source")); // taken
  assert.ok(!renameStep(wf, "inhabited", "a.b"));
  wf.steps.push({ id: "page", module: "viz.dashboard", version: "1.0.0", params: { items: [{ step: "describe" }, { step: "source" }] } });
  const model = { pipeline: wf, assistant: { main_result: "describe.table" }, recipe: { steps: ["source", "describe"] }, notebook: { tour: { steps: [{ object: { type: "step", id: "describe" } }, { object: { type: "chart", variable: "describe" } }] } } };
  assert.ok(renameStep(wf, "describe", "facts", model)); // a dashboard, the main result, the tour and the recipe follow
  assert.deepEqual([wf.steps.at(-1).params.items, model.assistant.main_result, model.recipe.steps, model.notebook.tour.steps.map((s) => s.object.id ?? s.object.variable)],
    [[{ step: "facts" }, { step: "source" }], "facts.table", ["source", "facts"], ["facts", "describe"]]);
  assert.ok(renameStep(wf, "facts", "describe", model));
  wf.steps.pop();
  assert.ok(!moveStep(wf, "describe", -1)); // would come before its input
  removeStep(wf, "inhabited");
  assert.equal(wf.steps[1].inputs.data, "source.data"); // rewired past the removed step
  assert.deepEqual(inputChoices(wf, 1, "dataset", defs).map((c) => c.ref), ["source.data"]);
});

test("split per year: one plain workflow per value, condition in the Parquet where", () => {
  const wf = buildByClicks();
  wf.steps[2].params = {};
  assert.deepEqual(splitCandidates(wf, catalog).map((c) => c.name).includes("jaar"), true);
  const prep = prepareSplit(wf, "jaar");
  assert.deepEqual(prep, { step: "source", changes: [] });
  const years = splitCandidates(wf, catalog).find((c) => c.name === "jaar").values;
  const parts = splitWorkflow(JSON.parse(toJSON(wf)), { step: prep.step, column: "jaar", values: years });
  assert.equal(parts.length, 9);
  assert.deepEqual(parts[0].workflow.steps[0].params.where, [{ column: "jaar", op: "==", value: 2017 }]);
  assert.equal(parts[8].workflow.id, "woz-per-year--jaar-2025");
  assert.equal(new Set(parts.map((p) => p.workflow.id)).size, 9);
  assert.deepEqual(wf.steps[0].params.where, undefined); // base unchanged
  for (const p of parts) assert.deepEqual(checkLocal(p.workflow, defs, catalog), {});
});

test("split on a CSV workflow goes into the filter after the source", () => {
  const { workflow } = openDocument(read("workflows/examples/cbs_income_by_province_2024.json"));
  const prep = prepareSplit(workflow, "jaar");
  assert.equal(prep.step, "selection");
  const parts = splitWorkflow(workflow, { step: prep.step, column: "jaar", values: [2023, 2024] });
  assert.deepEqual(parts[1].workflow.steps[1].params.where.at(-1), { column: "jaar", op: "==", value: 2024 });
  const noFilter = { schema_version: "0.1", id: "a", steps: [{ id: "s", module: "io.csv_source", version: "1.0.1", params: { path: "x.csv", columns: ["a"] } }] };
  assert.match(prepareSplit(noFilter, "jaar").error, /Add a 'Filter rows and columns' step/);
});

test("a split is saved as a scenario set (SPEC-003) and opens again", () => {
  const wf = buildByClicks();
  const sp = { step: "source", column: "jaar", values: [2024, 2025] };
  const text = toScenarioSet(wf, sp);
  const doc = JSON.parse(text);
  assert.equal(doc.type, "scenario_set");
  assert.deepEqual(doc.partition, sp);
  const back = openDocument(text);
  assert.deepEqual(back.split, sp);
  assert.equal(toJSON(back.workflow), toJSON(wf));
  const mc = openDocument(JSON.stringify({ type: "scenario_set", base: doc.base, monte_carlo: { n: 3 } }));
  assert.equal(mc.split, null);
  assert.match(mc.note, /base workflow only/);
});

test("the parallel examples open with their split and pass the quick checks", () => {
  for (const f of ["vk100_woz_per_year_parallel_editor.json", "vk100_woz_10km_per_year_parallel_editor.json"]) {
    const doc = openDocument(read(`workflows/examples/${f}`));
    assert.equal(doc.split.column, "jaar", f);
    assert.equal(doc.split.values.length, 9, f);
    assert.deepEqual(checkLocal(doc.workflow, defs, catalog), {}, f);
    for (const p of splitWorkflow(doc.workflow, doc.split)) assert.deepEqual(checkLocal(p.workflow, defs, catalog), {}, f);
  }
});

test("results of the tasks are merged with the split value in front", () => {
  const t = (mean) => ({ tables: { "describe.table": { schema: [{ name: "column" }, { name: "mean" }], rows: [["woz", mean]], num_rows: 1 } } });
  const m = mergeResults([{ value: 2024, result: t(400) }, { value: 2025, result: t(420) }, { value: 2023, result: { errors: ["boom"] } }], "jaar");
  assert.deepEqual(m.tables["describe.table"].rows, [[2024, "woz", 400], [2025, "woz", 420]]);
  assert.equal(m.tables["describe.table"].schema[0].name, "jaar");
  assert.deepEqual(m.failed, [{ value: 2023, errors: ["boom"] }]);
});

test("timeline stats and worker range", () => {
  const s = timelineStats([{ worker: 1, start: 0, end: 2 }, { worker: 2, start: 0, end: 2 }, { worker: 1, start: 2, end: 3 }]);
  assert.equal(s.wall, 3);
  assert.equal(s.busy, 5);
  assert.equal(s.workers, 2);
  assert.deepEqual(workerRange(12), { min: 1, max: 11, initial: 4 });
  assert.deepEqual(workerRange(1), { min: 1, max: 1, initial: 1 });
  assert.deepEqual(workerRange(undefined), { min: 1, max: 1, initial: 1 });
});
