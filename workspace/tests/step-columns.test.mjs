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
import { rememberColumns, choicesFor, inputsOf, upstream } from "../step-columns.js";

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
console.log("step-columns: columns before, after and between runs");
