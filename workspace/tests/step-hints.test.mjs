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
// node app/workspace/tests/step-hints.test.mjs — what the tool loop gets for a request to add
// or change a step (owner, 2026-12-22), and the settings a module does not have.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stepHints, settingsText, unknownSettings, columnsOut } from "../step-hints.js";
import { addStep } from "../../editor/model.js";
import { TokenCounter } from "../../llm/context-budget.js";

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const defs = read("python/manifest.json").mounts.map((m) => m.src).filter((s) => /^python\/modules\/[^/]+\.json$/.test(s)).map(read);
const def = (id) => defs.find((d) => d.id === id);
const model = { data: { amounts: { embedded: { columns: ["region", { name: "year" }, "amount"], rows: [] } } } };
const wf = { __defs: defs, steps: [{ id: "read", module: "io.embedded_source", version: "1.0.0", params: { data: "amounts" } }] };
const hints = (q) => stepHints(q, { wf, defs, model });

// A new step: the kind of step that fits, its settings and the columns it reads, small enough for the loop.
let h = hints("Keep only the years 2019 and later");
assert.equal(h.tools[0], "add_step");
assert.match(h.text, /Columns after step read: region, year, amount\./);
assert.match(h.text, /data\.filter \(Filter rows and columns\): where\?: \[\{column: string, op: "=="/);
assert.match(hints("Voeg een stap toe die sorteert op bedrag").text, /data\.sort/, "Dutch through the phrase packs");
for (const [q, id] of [["Add a line graph of the amount per year", "viz.chart"], ["group by year and count", "stats.aggregate"], ["please add a step that sorts on year", "data.sort"], ["Can you add a new column amount / 10", "data.compute"]]) {
  assert.match(hints(q).text, new RegExp(`Settings of module ${id.replace(".", "\\.")}`), q);
  assert.ok(new TokenCounter().text(hints(q).text) < 700, `${q}: ${new TokenCounter().text(hints(q).text)} tokens`);
}
// No step is meant: nothing extra.
for (const q of ["Why does the filter keep so few rows?", "What does the chart show?", "Change the title of the model to: Test", "remove the step filter", "undo that", "Set the tap flow to 12 in the variant dry"]) assert.equal(hints(q), null, q);
// A step that is there: change it.
Object.assign(addStep(wf, def("data.filter")).params, { where: [{ column: "year", op: ">=", value: 2019 }] });
h = hints("Change the filter to 2018 and later");
assert.equal(h.tools[0], "set_params");
assert.match(h.text, /filter \(data\.filter, reads read\.data, params \{"where":\[\{"column":"year"/);

// Columns without a run.
addStep(wf, def("stats.aggregate")).params = { group_by: ["region"], aggregates: [{ fn: "sum", column: "amount" }, { fn: "count", name: "n" }] };
addStep(wf, def("data.sort"));
assert.deepEqual(columnsOut(wf, model, "sort"), ["region", "sum_amount", "n"]);
addStep(wf, def("data.pivot"));
assert.equal(columnsOut(wf, model, "pivot"), null, "only a run can tell");
// A chart leaves its table of titles alone: any other table there makes the run fail.
assert.deepEqual(addStep(wf, def("viz.chart")).inputs, { data: "pivot.data" });

// Settings that do not exist, also inside a list.
assert.deepEqual(unknownSettings(def("data.sort"), { sort_by: "total", by: [{ column: "total", order: "desc" }] }), ["sort_by", "by.order"]);
assert.deepEqual(unknownSettings(def("io.embedded_source"), { data: "amounts" }), []);
assert.match(settingsText(def("data.sort")), /^by: \[\{column: string, descending\?: boolean\}\]/);
console.log("step hints: fitting steps with their settings and columns; settings that do not exist are named");
