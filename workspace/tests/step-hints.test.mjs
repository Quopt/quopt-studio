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
import { stepHints, textHints, nameHints, settingsText, unknownSettings, columnsOut, asksChange, asksChoices, removal, wrongDeletion, wholeVerb, settingsSchema, settingsNow, withNumbers } from "../step-hints.js";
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
// "Make the chart a column chart" changes the chart that is there; making something new, a summary
// or a question is no change (regression test, owner, 2026-12-24).
const chartWf = { __defs: defs, steps: [{ id: "read", module: "io.embedded_source", params: { data: "amounts" } }, { id: "totals", title: "Totals per region", module: "stats.aggregate" }, { id: "chart", module: "viz.chart", params: { x: "year" } }] };
for (const q of ["Make the chart a column chart with the total amount per month", "Turn the chart into a bar chart", "Can you make the chart step a pie?", "Maak de grafiek een kolomgrafiek met het totaal per maand", "Maak van de grafiek een staafgrafiek", "Change the title to X"]) assert.ok(asksChange(q, chartWf), q);
for (const q of ["Make a chart of the amounts", "Make a summary of amounts", "Make the model simpler", "How do I make the chart bigger?", "Maak een grafiek van de bedragen", "Turn off the assistant", "What does the chart show?"]) assert.ok(!asksChange(q, chartWf), q);
assert.ok(!asksChange("Make the chart a pie", { steps: [] }), "no chart yet: nothing to change");
for (const q of ["Make the chart a column chart with the total amount per month", "Maak de grafiek een kolomgrafiek met het totaal per maand"]) {
  const t = stepHints(q, { wf: chartWf, defs, model });
  assert.equal(t.tools[0], "set_params", q);
  assert.match(t.text, /A total is asked, so calc must be "sum"/, q);
}
assert.doesNotMatch(stepHints("Change the chart to a line of the average", { wf: chartWf, defs, model }).text, /A total is asked/);
// The settings of a step and the columns to choose from: which step is meant.
for (const [q, id] of [["Which settings does the chart step have, and which columns can I choose for the x axis?", "chart"], ["What are the options of the step Totals per region?", "totals"], ["Which columns can I choose in the chart?", "chart"],
  ["Welke instellingen heeft de grafiek?", "chart"], ["Welke kolommen kan ik voor de x-as van de grafiek kiezen?", "chart"], ["What are the settings of Totals per region?", "totals"]]) assert.equal(asksChoices(q, chartWf)?.id, id, q);
for (const q of ["How many steps are there?", "Which step is the slowest?", "What are the options for the government?", "What does the chart show?", "Why does the chart have these settings?", "Change the settings of the chart to a pie", "Which columns does amounts have?"]) assert.equal(asksChoices(q, chartWf), null, q);
// "Delete the step sex" is about a step and nothing else: size S deleted cell 6 of the notebook (owner, 2026-12-25).
const flows = { pipeline: { steps: [{ id: "src" }, { id: "sex", title: "Body mass by sex" }, { id: "flip" }, { id: "dup", title: "Remove duplicates" }, { id: "a", title: "Same" }, { id: "b", title: "Same" }] }, analyses: [{ pipeline: { steps: [{ id: "top", title: "Top ten" }] } }] };
for (const [q, ids, pipeline = "model"] of [["Delete the step sex", ["sex"]], ["delete the step “Body mass by sex”.", ["sex"]], ["Please remove the sex step", ["sex"]], ["Remove the steps flip, sex and dup", ["flip", "sex", "dup"]], ["Verwijder de stap sex", ["sex"]],
  ["verwijder stap flip en stap sex", ["flip", "sex"]], ["Remove the remove duplicates step", ["dup"]], ["Delete the step top ten", ["top"], "analysis"]]) {
  const r = removal(q, flows);
  assert.deepEqual([r?.sure, r?.pipeline, r?.steps.map((s) => s.id)], [true, pipeline, ids], q);
}
for (const [q, ids] of [["Delete the step Same", []], ["Delete the step foo", []], ["delete the step after sex", []], ["Delete the step sex and add a chart", ["sex"]]]) {
  const r = removal(q, flows);
  assert.deepEqual([r?.sure, r?.steps.map((s) => s.id)], [false, ids], `${q}: the app does not delete by itself`);
  assert.match(r.text, /call remove_step.*sex \(Body mass by sex\)/, q);
}
// What comes after the names is only told, so the app still deletes (XS did not, 2026-12-26).
for (const q of ["Delete the step sex and tell me what is left", "Delete the step sex and then tell me which steps remain.", "Remove the sex step. What is left?", "Delete the steps flip and sex, and list the remaining steps", "Verwijder de stap sex en vertel me wat er over is", "Verwijder de stap sex en noem de overige stappen", "Verwijder stap sex. Wat blijft er over?"]) {
  const r = removal(q, flows);
  assert.deepEqual([r?.sure, r?.left, r?.then, r?.steps.at(-1).id], [true, true, "", "sex"], q);
}
{
  const r = removal("Delete the step sex and show me the chart of flip", flows);
  assert.deepEqual([r.sure, r.left, r.then], [true, false, "show me the chart of flip"]);
  // A verb in two parts, and "get rid of" (owner, 2026-12-27).
  for (const q of ["Haal de stap sex weg", "Gooi stap sex eruit.", "Get rid of the step sex", "Take the step sex out of the pipeline", "Kun je de stap sex weghalen"].slice(0, 4)) assert.deepEqual(removal(q, flows)?.steps.map((x) => x.id), ["sex"], q);
  for (const q of ["Haal de stap sex weg", "Gooi stap sex eruit.", "Get rid of the step sex"]) assert.equal(removal(q, flows).sure, true, q);
  for (const q of ["Haal de kolom prijs weg", "Laat de lege rijen weg", "Please throw the last step away", "Get rid of the empty rows", "Gooi de eerste tien rijen weg en sorteer op jaar"]) assert.ok(asksChange(q, wf), q);
  for (const q of ["Haal de cijfers van 2020 op", "Take me through how the model works out the price", "Doe eens een voorspelling voor 2030", "Laat zien welke rijen weg zijn gevallen bij het filter"]) { assert.equal(wholeVerb(q), q, q); assert.ok(!asksChange(q, wf), q); }
  for (const q of ["Delete the step sex and tell", "Delete the step sex and make a step that is left"]) assert.equal(removal(q, flows).sure, false, q);
}
for (const q of ["Delete the sex column of the step flip", "Delete the column sex from the step flip", "Remove duplicates", "Delete cell 3", "Delete the answer about the step sex", "Delete the step sex results from the notebook", "Which step is slowest?", "Drop the rows without a sex"]) assert.equal(removal(q, flows), null, q);
{
  const q = "Delete the step sex", r = removal(q, flows);
  assert.match(wrongDeletion(q, r, "delete_cell", { n: 6 }), /nothing was deleted.*step sex.*remove_step/);
  assert.match(wrongDeletion(q, r, "remove_step", { step: "flip" }), /not flip/);
  assert.equal(wrongDeletion(q, r, "remove_step", { step: "sex" }), null);
  assert.equal(wrongDeletion(q, r, "read_step", { step: "flip" }), null);
  assert.match(wrongDeletion("Verwijder de kolom sex", null, "delete_cell", { n: 6 }), /not about a cell/);
  for (const ok of ["Delete the last answer", "Delete the chart", "Delete the cell with the column sex"]) assert.equal(wrongDeletion(ok, null, "delete_cell", { n: 6 }), null, ok);
}
console.log("step hints: fitting steps with their settings and columns; settings that do not exist are named");

// The settings a language model gets for the step it is to change (owner, 2026-12-27).
{
  const counter = new TokenCounter(), step = { id: "s", params: { missing: "first" } };
  const form = settingsSchema(def("data.sort"), step, "put the missing ones last");
  assert.equal(Object.keys(form.properties)[0], "missing", "the setting the question names stands first");
  assert.deepEqual(form.properties.missing.enum, ["last", "first"]);
  assert.equal(form.properties.by.items.properties.column.type, "string");
  assert.match(settingsNow(def("data.sort"), step, ""), /missing: "last"\|"first", now "first"/);
  assert.equal(settingsSchema(def("data.filter"), step).properties.where.items.properties.value.type[0], "string", "a number or a text: the form shows one type");
  for (const d of defs.filter((x) => !x.deprecated)) {
    const f = settingsSchema(d, { id: "x", params: {} }, "change the title"), n = counter.text(JSON.stringify(f)), t = counter.text(settingsNow(d, { id: "x", params: {} }, "change the title"));
    assert.ok(n < 700 && t < 300, `${d.id}: ${n} and ${t} tokens`);
    for (const p of Object.values(f.properties)) assert.ok(p.type && !p.anyOf, d.id);
  }
  const where = def("data.filter").params.properties.where;
  assert.deepEqual(withNumbers(where, [{ column: "year", op: ">", value: "2010" }, { column: "code", op: "==", value: "007" }]), [{ column: "year", op: ">", value: 2010 }, { column: "code", op: "==", value: "007" }]);
}
