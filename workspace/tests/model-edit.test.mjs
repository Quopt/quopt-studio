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
// Tests of model-edit.js: in-place editing of every text, locked fields,
// learned other names, a tour from the notebook and the review list.
import assert from "node:assert/strict";
import { readText, editText, editableTexts, learnAlias, tourFromCells, reviewList } from "../model-edit.js";
import { words } from "../../locales/index.js";

const model = () => ({
  qs_model: "1.0", id: "logistic", title: "Logistic growth", version: 1, field: "biology", description: "A population grows.",
  data: { eq: { embedded: { columns: ["name"], rows: [["pop"]] }, title: "Equations" }, obs: { source: "https://example.org/x.csv", licence: "CC-BY-4.0", title: "Counts" } },
  pipeline: { steps: [{ id: "sim", module: "sim.system_dynamics" }, { id: "chart", module: "viz.chart", title: "Chart" }] },
  provenance: { notes: "Old notes", theory: "Verhulst.", references: ["Verhulst 1838"], exercises: [] },
  notebook: { cells: [], tour: { title: "T", steps: [{ title: "One", text: "First" }] } },
  assistant: { loop_names: { "pop>growth>pop": "Growth" } },
});

// Top-level texts, lists one per line.
let m = model();
assert.deepEqual(editText(m, "title", "  Verhulst growth "), { path: "title", before: "Logistic growth", after: "Verhulst growth" });
editText(m, "references", "- Verhulst 1838\n2. Pearl & Reed 1920\n\n");
assert.deepEqual(m.provenance.references, ["Verhulst 1838", "Pearl & Reed 1920"]);
assert.equal(readText(m, "references"), "Verhulst 1838\nPearl & Reed 1920");
editText(m, "exercises", "Find K.\nFind r.");
assert.deepEqual(m.provenance.exercises, ["Find K.", "Find r."]);
editText(m, "theory", "");
assert.equal(m.provenance.theory, undefined, "empty removes");
assert.equal(m.provenance.notes, "Old notes", "the rest of the provenance stays");
assert.throws(() => editText(m, "title", " "), /needs a title/);
// A model whose provenance is a plain string keeps it as notes.
const ms = { ...model(), provenance: "From a book" };
editText(ms, "theory", "Logistic.");
assert.deepEqual(ms.provenance, { notes: "From a book", theory: "Logistic." });

// Data, steps and the tour.
editText(m, "data.obs.title", "Observed counts");
editText(m, "data.obs.description", "Counted every spring.");
assert.equal(m.data.obs.title, "Observed counts");
assert.throws(() => editText(m, "data.obs.licence", "CC0-1.0"), /locked/);
assert.throws(() => editText(m, "data.obs.source", "x.csv"), /locked/);
assert.throws(() => editText(m, "data.none.title", "x"), /no data/);
editText(m, "step.sim.title", "Simulate");
assert.equal(m.pipeline.steps[0].title, "Simulate");
editText(m, "step.chart.title", "");
assert.equal(m.pipeline.steps[1].title, undefined, "an empty name falls back to the id");
editText(m, "tour.1.text", "Start here.");
assert.equal(m.notebook.tour.steps[0].text, "Start here.");
assert.throws(() => editText(m, "tour.9.title", "x"), /no tour step 9/);
for (const k of ["id", "qs_model", "version"]) assert.throws(() => editText(m, k, "x"), /locked/);
assert.throws(() => editText(m, "pipeline", "x"), /not a text of the model/);

// Other names, loop names, main chart.
editText(m, "alias.Bevolking", "pop");
assert.deepEqual(m.assistant.aliases, { bevolking: "pop" }, "the word is stored in lower case");
assert.equal(m.assistant.loop_names["pop>growth>pop"], "Growth", "other assistant fields stay");
editText(m, "loop.pop>growth>pop", "Reinforcing growth");
assert.equal(readText(m, "loop.pop>growth>pop"), "Reinforcing growth", "a loop key may hold any sign but the prefix");
editText(m, "main_variable", "pop");
editText(m, "alias.bevolking", "");
assert.deepEqual(m.assistant.aliases, {});

// The list for the assistant marks what is locked.
const texts = editableTexts(model());
assert.ok(texts.find((t) => t.path === "data.obs.licence").locked);
assert.ok(!texts.find((t) => t.path === "data.obs.title").locked);
assert.ok(texts.find((t) => t.path === "id").locked);
assert.ok(texts.some((t) => t.path === "tour.1.text" && t.multiline));

// Learned other names: the word the first question had and the second dropped.
const noise = words("question_words");
const labels = [{ name: "pop", title: "Population" }, { name: "food", title: "Food per person" }];
const target = { name: "pop", title: "Population" };
assert.equal(learnAlias("Waarom daalt de bevolking na 2030?", "Waarom daalt de population na 2030?", target, { labels, noise }), "bevolking");
assert.equal(learnAlias("why does the headcount drop after 2030?", "why does it drop", target, { labels, noise }), "headcount", "✦ on the chart: the second question names nothing");
assert.equal(learnAlias("why does the labour force fall?", "why does population fall?", target, { labels, noise }), "labour force", "two neighbouring words are one name");
assert.equal(learnAlias("why does population fall?", "why does population fall?", target, { labels, noise }), null, "nothing new");
assert.equal(learnAlias("why does bevolking fall?", "x", target, { labels, noise, aliases: { bevolking: "pop" } }), null, "a known word is not learned again");
assert.equal(learnAlias("why?", "why", null, { noise }), null);

// A tour from the notebook: oldest first, runs once, questions once.
const cells = [
  { n: 4, kind: "ask", question: "Why does Population change like this?", object: { type: "chart", variable: "pop" }, answer: { before: "Births outpace deaths. Then food runs short. Later more." } },
  { n: 3, kind: "ask", question: "What does this model do?", text: "It simulates growth." },
  { n: 2, kind: "run", pipeline: "model", title: "Logistic growth" },
  { n: 1, kind: "ask", question: "What does this model do?", text: "It simulates growth." },
  { n: 5, kind: "run", errors: ["boom"] },
];
const tour = tourFromCells(cells, { title: "Logistic growth", description: "A population grows. It levels off." });
assert.equal(tour.title, "Logistic growth: a short tour");
assert.deepEqual(tour.steps.map((s) => s.action ?? "text"), ["ask", "run", "ask"], "the model question first: no extra intro step");
assert.deepEqual(tour.steps[2], { title: "Why does Population change like this", text: "Births outpace deaths. Then food runs short.", action: "ask", ask: "Why does Population change like this?", object: { type: "chart", variable: "pop" }, needs_run: true });
const t2 = tourFromCells([{ n: 1, kind: "run", pipeline: "model" }], { title: "M", description: "About M." });
assert.deepEqual(t2.steps.map((s) => s.title), ["M", "Run it"], "an intro step when the notebook does not start with the model question");
assert.throws(() => tourFromCells([], {}), /no questions or runs/);

// Variant and scenario titles (release suite, 2026-12-20): typed in the Scenarios page.
const mv = model();
mv.variants = { fast: { of: "k", changes: [] } }; mv.scenarios = { quick: { variants: ["fast"] } };
editText(mv, "variant.fast.title", "Fast perception");
editText(mv, "scenario.quick.title", "Quick response");
assert.equal(mv.variants.fast.title, "Fast perception");
assert.equal(readText(mv, "scenario.quick.title"), "Quick response");
assert.ok(editableTexts(mv).some((t) => t.path === "variant.fast.title") && editableTexts(mv).some((t) => t.path === "scenario.quick.title"), "listed for the assistant");
assert.throws(() => editText(mv, "scenario.none.title", "x"), /no scenario 'none'/);
editText(mv, "variant.fast.title", ""); assert.equal(mv.variants.fast.title, undefined, "an empty title shows the name again");

// The review list.
const mr = model();
mr.assistant.aliases = { bevolking: "pop" };
mr.assistant.main_variable = "pop";
const list = reviewList(mr, [{ a: "eu", b: "oecd", relation: "Unknown", proposed: "Approximate", confirmed: false, reason: "age differs" }]);
assert.deepEqual(list.map((x) => x.kind), ["alias", "loop", "main", "relation"]);
assert.equal(list[3].label, "eu ↔ oecd: proposed Approximate");
console.log(`model-edit: ${texts.length} texts of a model listed, locked fields refused, other names learned, tour from the notebook, review list`);
