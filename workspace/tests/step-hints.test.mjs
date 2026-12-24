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
import { stepHints, textHints, nameHints, settingsText, unknownSettings, columnsOut } from "../step-hints.js";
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
// A text of the model itself: the tool, the path and what it says now, in both languages. Only the
// words before the new text count, and a text of a step or a chart is not one of the model.
const texts = { title: "Bathtub", field: "Physics", description: "A bath", pipeline: { steps: [] } };
for (const [q, path] of [
  ["Change the title of the model to: Bathtub, tested", "title"], ["Rename the model to Bath two", "title"], ["can you change the model's title to data and charts?", "title"],
  ["Change the description of the model to: shows the title of a chart", "description"], ["Set the field to Biology", "field"], ["please replace the references with: a book", "references"],
  ["Verander de titel van het model in: Badkuip", "title"], ["Hernoem het model naar Bad", "title"], ["Wijzig de beschrijving van dit model naar: een stap", "description"], ["Zet het vakgebied op Natuurkunde", "field"],
]) {
  const t = textHints(q, texts);
  assert.deepEqual(t?.tools, ["edit_model_text"], q);
  assert.deepEqual([...t.text.matchAll(/Path "(\w+)"/g)].map((m) => m[1]), [path], q);
}
assert.match(textHints("Change the title of the model to X", texts).text, /"title" says now: "Bathtub"/);
for (const q of ["What is the title of the model?", "How do I change the title of the model?", "Change the title of the chart to X", "Change the title shown in the chart to: Water over time", "Change the title in the chart to X", "Verander de titel in de grafiek in: X", "Verander de titel in de grafiek in X", "Change the name of the step chart to Water level", "Set the tap flow to 6", "Change the filter to 2021 and later", "Verander de titel van de grafiek in X"]) assert.equal(textHints(q, texts), null, q);
// The name of a step, in both languages, for any step: rename_step, by its id; the title inside a chart, a
// column in a step and the model's own title are something else.
const named = { title: "T", pipeline: { steps: [{ id: "sim", module: "sim.system_dynamics" }, { id: "chart", module: "viz.chart", params: { title: "Water" } }, { id: "f1", title: "Gentoo only", module: "data.filter" }] }, analyses: [{ pipeline: { steps: [{ id: "top", title: "Top ten", module: "data.sort" }] } }] };
for (const [q, step] of [
  ["Change the name of the step chart to Water level", "chart"], ["Rename the chart step to sim", "chart"], ["Change the name of the step sim to Bath", "sim"], ["Rename sim to Bath", "sim"], ["Can you change the step chart's name to X?", "chart"],
  ["Verander de naam van de stap chart in Waterpeil", "chart"], ["Hernoem de stap sim naar Badkuip", "sim"], ["Hernoem stap “Gentoo only” naar Ezels", "f1"], ["Change the title of the step chart to X", "chart"],
]) {
  const t = nameHints(q, named);
  assert.deepEqual(t?.tools, ["rename_step"], q);
  assert.match(t.text, new RegExp(`rename_step with step "${step}" and title`), q);
}
assert.match(nameHints("Change the id of the step sim to bath", named).text, /and id, the new id/);
assert.match(nameHints("Rename the step Top ten to Best ten", named).text, /step "top", pipeline "analysis"/);
assert.match(nameHints("Change the name of the step foo to X", named).text, /sim \(Sim\), chart \(Chart\), f1 \(Gentoo only\)/, "a step that is not there: which there are");
for (const q of ["Change the title of the chart to X", "Verander de titel van de grafiek in X", "Change the title of the chart in the step chart to X", "Rename the column in the step f1 to a", "Change the step chart to a bar chart", "Change the title of the model to: the step sim", "Hernoem het model naar Bad", "What is the name of the step chart?"]) assert.equal(nameHints(q, named), null, q);
console.log("step hints: fitting steps with their settings and columns; settings that do not exist are named");
