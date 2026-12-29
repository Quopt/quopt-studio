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
// node app/workspace/tests/layout.test.mjs
import assert from "node:assert/strict";
import { datasetOfStep, pipelineRows, dataReads, workerCount, compact, stepLabel, MAX_PER_ROW } from "../layout.js";

const steps = [
  { id: "grid", params: { path: "a.parquet" } },
  { id: "inc", params: { path: "b.csv" } },
  { id: "f", inputs: { data: "grid.data" } },
  { id: "d", inputs: { data: "f.data" } },
  { id: "c", inputs: { data: "f.data" } },
  { id: "e", inputs: { data: "f.data" } },
  { id: "g", inputs: { data: "f.data" } },
];
assert.deepEqual(pipelineRows(steps), [["grid", "inc"], ["f"], ["d", "c", "e", "g"]]);
// At most MAX_PER_ROW (9) side by side; a tenth step wraps onto the next row.
assert.equal(MAX_PER_ROW, 9);
{
  const wide = [{ id: "src" }, ...Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, inputs: { data: "src.data" } }))];
  assert.deepEqual(pipelineRows(wide).map((r) => r.length), [1, 9, 1]);
}
assert.deepEqual(pipelineRows([{ id: "a" }, { id: "b", inputs: { x: "a.o" } }]), [["a"], ["b"]]);

const ds = [{ id: "A", path: "a.parquet" }, { id: "B", path: "b.csv" }];
assert.deepEqual(dataReads(steps, ds), { grid: ["ds:A"], inc: ["ds:B"], f: ["step:grid"], d: ["step:f"], c: ["step:f"], e: ["step:f"], g: ["step:f"] });

assert.equal(workerCount({ cores: 24, deviceMemoryGB: 8 }), 23);
assert.equal(workerCount({ cores: 24, deviceMemoryGB: 4 }), 13);
assert.equal(workerCount({ cores: 4 }), 3);
assert.equal(workerCount({ cores: 1 }), 1);
assert.equal(workerCount({ cores: 8, deviceMemoryGB: 8, handheld: true }), 2, "a phone or tablet");
assert.equal(workerCount({ cores: 2, handheld: true }), 1);
assert.equal(workerCount({ cores: 24, deviceMemoryGB: 8, tasks: 9 }), 9);

assert.equal(compact(3677479), "3.68M");
assert.equal(compact(48720), "48.7k");
assert.equal(compact(455), "455");
assert.equal(stepLabel({ id: "woz_per_block" }), "Woz per block");
{
  const cat = [{ id: "cbs_vk100_2025", path: "data/derived/cbs_vk100_2025/vk100_2025.csv" }];
  assert.equal(datasetOfStep({ params: { path: "data/parquet/cbs_vk100_2025/data.parquet" } }, cat)?.id, "cbs_vk100_2025");
  assert.equal(datasetOfStep({ params: { path: "data/other.csv" } }, cat), null);
}
console.log("layout tests passed");

// groups (SPEC-002 §12)
{
  const { groupedRows, rowIds, groupState } = await import("../layout.js");
  const st = (id, inputs = {}, group) => ({ id, inputs, ...(group ? { group } : {}) });
  const steps = [st("c"), st("t"),
    ...["pop", "cap", "agr", "pol", "res"].map((s) => st(s, { constants: "c.data", tables: "t.data" }, "W")),
    st("solve", { a: "pop.sector", b: "cap.sector", c: "agr.sector", d: "pol.sector", e: "res.sector" }, "W"),
    st("v"), st("chart", { data: "solve.all", labels: "v.data" })];
  const rows = groupedRows(steps);
  assert.deepEqual(rows, [["c", "t", "v"], [{ group: "W", ids: ["pop", "cap", "agr", "pol", "res", "solve"] }], ["chart"]]);
  assert.deepEqual(rowIds(rows[1]), ["pop", "cap", "agr", "pol", "res", "solve"]);
  assert.equal(groupState(["done", "cache"]), "done");
  assert.equal(groupState(["cache", "cache"]), "cache");
  assert.equal(groupState(["done", "run"]), "run");
  assert.equal(groupState(["done", "err"]), "err");
  assert.equal(groupState([undefined, undefined]), "");
  console.log("layout group tests passed");
}
