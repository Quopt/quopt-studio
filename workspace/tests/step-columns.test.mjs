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
// node app/workspace/tests/step-columns.test.mjs — the columns a step can choose from, before,
// after and between runs (owner, 2026-12-23).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rememberColumns, choicesFor, inputsOf, upstream, signature, columnsOfRef } from "../step-columns.js";

const def = (f) => JSON.parse(readFileSync(new URL(`../../python/modules/${f}.json`, import.meta.url), "utf8"));
const defs = ["io_embedded_source", "data_filter", "viz_chart"].map(def);
const model = { data: { t: { embedded: { columns: ["day", "rain"], rows: [["2025-01-01", 1], ["2025-01-02", 2]] } } } };
const wf = { steps: [
  { id: "src", module: "io.embedded_source", version: "1.0.0", params: { data: "t" } },
  { id: "wet", module: "data.filter", version: "1.0.0", inputs: { data: "src.data" }, params: { where: [{ column: "rain", op: ">", value: 1 }] } },
  { id: "c", module: "viz.chart", version: "1.0.0", inputs: { data: "wet.data" }, params: {} },
  { id: "loose", module: "viz.chart", version: "1.0.0", params: {} },
] };
assert.deepEqual(upstream(wf, "c").map((s) => s.id), ["src", "wet"]);
assert.deepEqual(upstream(wf, "src"), []);
const mem = {}, ctx = { wf, model, defs, mem };
// before any run: from the settings of the steps above
assert.deepEqual(choicesFor(wf.steps[2], ctx).columns.map((c) => c.name), ["day", "rain"]);
// after a run: with types, an example and the number of rows
rememberColumns(mem, wf, { tables: { "wet.data": { schema: [{ name: "day", type: "string" }, { name: "rain", type: "number" }, { name: "extra", type: "number" }], rows: [["2025-01-02", 2, 5]], num_rows: 1 } } }, defs);
const after = choicesFor(wf.steps[2], ctx);
assert.ok(after.known); assert.deepEqual(after.columns.map((c) => c.name), ["day", "rain", "extra"]);
assert.equal(after.columns[0].type, "date"); // text that holds dates
assert.equal(inputsOf(wf.steps[2], ctx)[0].num_rows, 1);
// long and branching pipelines (owner, 2026-12-24): what is kept per step grows with the pipeline, it does not double per step
const longWf = (n, kind) => ({ steps: [{ id: "s0", module: "io.csv_source", version: "1.0.0", params: { table: { columns: ["x"], rows: [[1]] } } },
  ...Array.from({ length: n - 1 }, (_, i) => (kind === "chain" ? { id: `s${i + 1}`, module: "data.compute", version: "1.0.0", params: { name: `c${i}`, expr: `x + "${i}"` }, inputs: { data: `s${i}.data` } }
    : { id: `s${i + 1}`, module: "data.join", version: "1.0.0", params: { how: "inner", on: ["x"] }, inputs: { left: `s${i}.data`, right: `s${i}.data` } }))] });
for (const kind of ["chain", "branches"]) for (const n of [25, 60, 300]) {
  const w = longWf(n, kind), last = `s${n - 1}`, sig = signature(w, last), t0 = Date.now();
  assert.ok(sig.length < 200 * n, `${kind} of ${n}: ${sig.length} characters`);
  const c = columnsOfRef(`${last}.data`, { wf: w, model: {}, mem: {}, defs: [] });
  assert.equal(c.columns.length, kind === "chain" ? n : 1, `${kind} of ${n}: columns before a run`);
  const kept = rememberColumns({}, w, { tables: Object.fromEntries(w.steps.map((s) => [`${s.id}.data`, { schema: [{ name: "x", type: "number" }], rows: [[1]] }])) });
  assert.equal(columnsOfRef(`${last}.data`, { wf: w, model: {}, mem: kept, defs: [] }).how, "run");
  // a change in the very first step is seen in the last one, and undoing it finds the run again
  w.steps[0].params.table.rows[0][0] = 2; assert.notEqual(signature(w, last), sig); assert.notEqual(columnsOfRef(`${last}.data`, { wf: w, model: {}, mem: kept, defs: [] }).how, "run");
  w.steps[0].params.table.rows[0][0] = 1; assert.equal(signature(w, last), sig);
  assert.ok(Date.now() - t0 < 5000, `${kind} of ${n} took ${Date.now() - t0} ms`);
}
// which step feeds which input counts, the names of the steps do not
const two = (l, r, a = "a", b = "b") => signature({ steps: [{ id: a, module: "io.a" }, { id: b, module: "io.b" }, { id: "j", module: "data.join", inputs: { left: `${l}.data`, right: `${r}.data` } }] }, "j");
assert.notEqual(two("a", "b"), two("b", "a")); assert.notEqual(two("a", "a"), two("a", "b")); assert.equal(two("a", "b"), two("p", "q", "p", "q"));
// steps in a circle, or an input that is gone, end without an error
const loop = { steps: [{ id: "a", module: "data.sort", inputs: { data: "b.data" } }, { id: "b", module: "data.sort", inputs: { data: "a.data" } }] };
assert.ok(signature(loop, "a")); assert.equal(columnsOfRef("a.data", { wf: loop, model: {}, mem: {}, defs: [] }), null); assert.equal(signature(loop, "gone"), null);
console.log("step-columns: columns before, after and between runs");
