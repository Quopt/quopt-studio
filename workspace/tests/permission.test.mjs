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
// node app/workspace/tests/permission.test.mjs — the text above Allow and Don't allow (owner, 2026-12-27).
import assert from "node:assert/strict";
import { permissionFacts, permissionText } from "../permission.js";

const defs = [{ id: "viz.chart", title: "Chart", params: { properties: { title: { type: "string" }, height: { type: "integer", default: 300 } } } }, { id: "data.sort", title: "Sort rows", params: { properties: { by: {} } } }];
const model = { title: "Bath", description: "Water", pipeline: { steps: [
  { id: "src", module: "io.table", params: {}, inputs: {} },
  { id: "fig2", title: "Water level", module: "viz.chart", params: { title: "Old title" }, inputs: { data: "src.data" } }] } };
const f = (id, p) => permissionFacts(id, p, { model, defs });

assert.deepEqual(f("set_params", { step: "fig2", params: { title: "New", height: 500, y: ["a"] } }), {
  what: "change the settings of the step “Water level” (fig2)",
  rows: [{ name: "title", now: "New", has: true, was: "Old title" }, { name: "height", now: "500", has: true, was: "300" }, { name: "y", now: '["a"]', has: true, was: null }] });
const long = "x".repeat(900);
assert.equal(f("edit_model_text", { path: "description", value: long }).rows[0].now, long, "nothing is cut");
assert.equal(f("edit_model_text", { path: "description", value: long }).rows[0].was, "Water");
assert.deepEqual(f("rename_step", { step: "fig2", title: "Level" }).rows, [{ name: "name", now: "Level", has: true, was: "Water level" }]);
assert.deepEqual(f("move_step", { step: "src", by: 1 }).rows, [{ name: "place", now: "2", has: true, was: "1" }]);
assert.deepEqual(f("connect_step", { step: "fig2", input: "data", output: "x.data" }).rows, [{ name: "input data", now: "x.data", has: true, was: "src.data" }]);
assert.deepEqual(f("remove_step", { step: "fig2" }), { what: "delete the step “Water level” (fig2)", rows: [] });
assert.equal(f("add_step", { module: "data.sort", params: { by: ["a"] }, after: "src" }).what, "add a step: “Sort rows” (data.sort)");
assert.deepEqual(f("add_step", { module: "data.sort", params: { by: ["a"] }, after: "src" }).rows.map((r) => `${r.name}=${r.now}`), ['by=["a"]', "after=src"]);
const many = f("build_pipeline", { ops: [{ op: "remove", step: "fig2" }, { op: "set_params", step: "fig2", params: { height: 1 } }, { op: "odd" }] });
assert.deepEqual(many.rows.map((r) => r.name), ["1.", "2.", "height", "3."]);
assert.equal(many.rows[0].now, "delete the step “Water level” (fig2)");
assert.deepEqual(f("create_scenario", { name: "wet", variants: ["a"], title: null }), { what: "create scenario", rows: [{ name: "name", now: "wet" }, { name: "variants", now: '["a"]' }] });
assert.equal(f("remove_step", { step: "nope" }).what, "delete the step nope");
assert.equal(f("save_model", undefined).what, "save model");
assert.equal(permissionText(f("rename_step", { step: "fig2", title: "Level" })), "rename the step “Water level” (fig2). name: Water level becomes Level");
