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
// node app/workspace/tests/model-file.test.mjs
import assert from "node:assert/strict";
import { parseModel, checkModel, serializeModel, runnable, codeApprovals, sourcesFor, resolveSource, newModel, applyVariant, scenarioModel, setCell, suggestKey, findRow } from "../model-file.js";
import { termsOf, termsText } from "../data-terms.js";

const wf = { schema_version: "1.0", id: "w", title: "W", steps: [
  { id: "src", module: "io.parquet_source", version: "1.0.0", params: { data: "grid", columns: ["a"] } },
  { id: "f", module: "data.filter", version: "1.0.1", inputs: { data: "src.data" }, params: { where: [] } }] };
const m = { title: "W", qs_model: "1.0", id: "w", version: 2, data: { grid: { source: "data/x.parquet", read_only: true }, t: { embedded: { columns: ["k", "v"], rows: [["dt", 0.5]] } } }, pipeline: wf, __private: 1, extra: true };

assert.deepEqual(checkModel(m), []);
const text = serializeModel(m);
assert.ok(text.startsWith('{\n  "qs_model": "1.0",\n  "id": "w",\n  "title": "W",\n  "version": 2,'));
assert.ok(!text.includes("__private") && text.includes('"extra": true') && text.endsWith("}\n"));
assert.equal(serializeModel(parseModel(text).model), text, "save → open → save gives the same bytes");

const bad = JSON.parse(text);
bad.data.grid.source = "../secret.csv";
bad.pipeline.steps[0].params.data = "nope";
const errs = checkModel(bad);
assert.ok(errs.some((e) => e.includes("relative path")) && errs.some((e) => e.includes("'nope'")));

assert.equal(resolveSource("data/x.parquet", "models/woz/"), "models/woz/data/x.parquet");
assert.equal(resolveSource("../../data/x.parquet", "models/woz/"), "data/x.parquet");
assert.equal(resolveSource("https://e.org/a.csv", "m/"), "https://e.org/a.csv");
const run = runnable(wf, m, "");
assert.equal(run.steps[0].params.path, "data/x.parquet");
assert.equal(run.steps[0].params.data, undefined);
assert.equal(wf.steps[0].params.data, "grid", "runnable does not change the model");

assert.ok(parseModel(JSON.stringify(wf)).note.includes("plain workflow"));
assert.throws(() => parseModel('{"statsnow_model":"9"}'), /unknown model format/);

// Format 1.0 and the migration from 0.1 (ROADMAP A29).
{
  const { readFileSync, readdirSync } = await import("node:fs");
  const root = new URL("../../../", import.meta.url);
  // Every example, written back as format 0.1, opens as exactly the 1.0 file.
  for (const f of readdirSync(new URL("models/", root)).filter((x) => x.endsWith(".qs"))) {
    const now = readFileSync(new URL(`models/${f}`, root), "utf8");
    const cur = JSON.parse(now);
    assert.equal(cur.qs_model, "1.0", `${f} is format 1.0`);
    const { qs_model: _v, _copyright, ...rest } = cur;
    const old = { ...(_copyright ? { _copyright } : {}), statsnow_model: "0.1", ...rest };
    if (old.pipeline) old.pipeline = { ...old.pipeline, schema_version: "0.1" };
    old.analyses = (old.analyses ?? []).map((a) => (a.pipeline ? { ...a, pipeline: { ...a.pipeline, schema_version: "0.1" } } : a));
    if (!rest.analyses) delete old.analyses;
    const r = parseModel(JSON.stringify(old));
    assert.ok(/upgraded to format 1\.0/.test(r.note), `${f}: the migration says so`);
    assert.equal(serializeModel(r.model), serializeModel(cur), `${f}: 0.1 migrates to the same model as the 1.0 file`);
    assert.deepEqual(checkModel(r.model), [], `${f}: the migrated model is valid`);
  }
  // A real 0.1 file as it was saved before 1.0 (test/fixtures/format-0.1).
  const fx = parseModel(readFileSync(new URL("test/fixtures/format-0.1/bathtub_sd.qs", root), "utf8"));
  assert.equal(fx.model.qs_model, "1.0");
  assert.equal(fx.model.statsnow_model, undefined);
  assert.equal(fx.model.pipeline.schema_version, "1.0");
  assert.ok(serializeModel(fx.model).startsWith('{\n  "_copyright"') && serializeModel(fx.model).includes('"qs_model": "1.0"'));
  // A file from a newer Quopt Studio gives a clear message; older keys are named.
  assert.throws(() => parseModel('{"qs_model":"1.1","id":"x"}'), /newer Quopt Studio \(format 1\.1\).*reads format 1\.0 and older/);
  assert.throws(() => parseModel('{"qs_model":"2.0","id":"x"}'), /newer Quopt Studio/);
  assert.throws(() => parseModel('{"qs_model":"one"}'), /unknown model format/);
  assert.throws(() => parseModel('{"id":"x","title":"X"}'), /not a Quopt Studio model/);
  assert.equal(parseModel('{"qs_model":"1.0","id":"x","title":"X","version":1}').note, "");
  // A plain 0.1 workflow is wrapped and upgraded too.
  assert.equal(parseModel(JSON.stringify({ ...wf, schema_version: "0.1" })).model.pipeline.schema_version, "1.0");
}

// A model no longer sets the assistant size (owner, 2026-12-20): an old preferred_size is dropped.
assert.equal(parseModel(JSON.stringify({ qs_model: "1.0", id: "x", title: "x", version: 1, assistant: { preferred_size: "M", main_variable: "a" }, pipeline: { schema_version: "1.0", id: "p", steps: [] } })).model.assistant.preferred_size, undefined);
assert.equal(newModel(wf).version, 1);
// The World3 model file: valid, embedded data becomes the table, and a save gives the same bytes.
{
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(new URL("../../../test/fixtures/plain/world3.qs", import.meta.url), "utf8");
  const w3 = parseModel(text).model;
  assert.deepEqual(checkModel(w3), []);
  assert.equal(serializeModel(w3), text, "save after open gives the same bytes");
  const r = runnable(w3.pipeline, w3, "");
  assert.equal(r.steps[0].params.table.rows.length, 64);
  assert.equal(r.steps[0].params.data, undefined);
}
// The CBS model file: data references only, valid, same bytes after a save.
{
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(new URL("../../../test/fixtures/cbs.qs", import.meta.url), "utf8");
  const cbs = parseModel(text).model;
  assert.deepEqual(checkModel(cbs), []);
  assert.equal(serializeModel(cbs), text, "save after open gives the same bytes");
  assert.ok(Object.values(cbs.data).every((d) => typeof d.source === "string" && Array.isArray(d.columns)));
  assert.equal(runnable(cbs.pipeline, cbs, "").steps[0].params.path, "data/parquet/cbs_vk100_2017_2025/data.parquet");
}
// variants and scenarios (ADR-0023, ADR-0032)
{
  const emb = { columns: ["name", "value"], rows: [["nri", 1e12], ["pyear", 1975]] };
  const m = newModel({ schema_version: "0.1", id: "x", title: "x", steps: [{ id: "c", module: "io.embedded_source", version: "1.0.0", params: { data: "k" } }] }, { id: "x", title: "x" });
  m.data = { k: { embedded: emb } };
  assert.deepEqual(suggestKey(emb), ["name"]);
  let v = { of: "k", key: ["name"], changes: [] };
  v = setCell(v, emb, 0, "value", 2e12);
  assert.deepEqual(v.changes, [{ match: { name: "nri" }, column: "value", value: 2e12, was: 1e12 }]);
  assert.equal(setCell(v, emb, 0, "value", 1e12).changes.length, 0, "back to the original removes the change");
  assert.equal(applyVariant(emb, v).rows[0][1], 2e12);
  assert.equal(emb.rows[0][1], 1e12, "the original is not changed");
  assert.equal(findRow(emb, { row: 5 }), -1);
  m.variants = { resources_x2: v };
  m.scenarios = { double: { title: "Resources ×2", variants: ["resources_x2"] } };
  assert.deepEqual(checkModel(m), []);
  assert.equal(runnable(m.pipeline, scenarioModel(m, "double")).steps[0].params.table.rows[0][1], 2e12);
  assert.equal(runnable(m.pipeline, m).steps[0].params.table.rows[0][1], 1e12);
  const text = serializeModel(m);
  assert.ok(text.indexOf('"variants"') > text.indexOf('"data"') && text.indexOf('"scenarios"') < text.indexOf('"pipeline"'), "fixed key order");
  m.scenarios.bad = { variants: ["nope"] };
  m.variants.wrong = { of: "k", changes: [{ match: { name: "zz" }, column: "value", value: 1 }] };
  const errs = checkModel(m);
  assert.ok(errs.some((e) => e.includes("variant 'nope' does not exist")) && errs.some((e) => e.includes("no row")));
}
{ // A28: a chart or export names the CC BY sources upstream of it; an export gets them as a parameter
  const m = { data: { inc: { title: "Income", source: "data/inc.csv", licence: "CC-BY-4.0", attribution: "CBS" }, own: { title: "Mine", source: "data/own.csv" } },
    pipeline: { steps: [
      { id: "a", module: "io.csv_source", params: { data: "inc" } }, { id: "b", module: "io.csv_source", params: { data: "own" } },
      { id: "j", module: "data.join", inputs: { left: "a.data", right: "b.data" } },
      { id: "ch", module: "viz.chart", inputs: { data: "j.data" } },
      { id: "x", module: "out.export", inputs: { data: "j.data" }, params: { format: "xlsx" } },
      { id: "y", module: "out.export", inputs: { data: "b.data" } }] } };
  assert.deepEqual(sourcesFor(m.pipeline, m, "ch").map((s) => s.title), ["Income", "Mine"]);
  const wf = runnable(m.pipeline, m);
  assert.deepEqual(wf.steps.find((s) => s.id === "x").params.sources, [{ title: "Income", licence: "CC-BY-4.0", attribution: "CBS", terms: termsText(termsOf({ licence: "CC-BY-4.0" })), source: "data/inc.csv" }]);
  assert.equal(wf.steps.find((s) => s.id === "y").params, undefined, "no licence upstream: no sources parameter");
  assert.equal(m.pipeline.steps[4].params.sources, undefined, "the model itself is not changed");
}
// A19: a code step runs only with code approved on this computer; the model file cannot approve itself.
{
  const pipe = { steps: [{ id: "c", module: "code.python", version: "1.0.0", params: { code: "result = data", approved: true } }] };
  assert.equal(runnable(pipe, {}).steps[0].params.approved, undefined, "an approval inside the model file is dropped");
  codeApprovals.add("result = data");
  assert.equal(runnable(pipe, {}).steps[0].params.approved, true, "approved code is marked");
  pipe.steps[0].params.code = "result = data  # changed";
  assert.equal(runnable(pipe, {}).steps[0].params.approved, undefined, "changed code needs a new approval");
  assert.equal(pipe.steps[0].params.approved, true, "the pipeline itself is not changed");
  codeApprovals.clear();
}
console.log("model-file tests passed");
