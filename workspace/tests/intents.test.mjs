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
// node app/workspace/tests/intents.test.mjs — the intent registry (ADR-0035,
// ROADMAP A6c): complete, and every example phrase of every language pack is
// understood as its own intent. The examples are the test set of the matcher.
import assert from "node:assert/strict";
import { INTENTS, byId, matchCommand, recognise, toolList, SLASH_INTENTS, findModule, commandModule, CHANGING, needsConfirmation } from "../intents.js";
import { PACKS, examples, language, rx, alt, fixedAnswer } from "../../locales/index.js";

// Complete: id, kind, description; an English example; patterns build.
const ids = new Set();
const ex = examples();
for (const it of INTENTS) {
  assert.ok(/^[a-z_]+$/.test(it.id) && !ids.has(it.id), `unique snake_case id: ${it.id}`);
  ids.add(it.id);
  assert.ok(["command", "question", "tool"].includes(it.kind), `${it.id}: kind`);
  assert.ok(it.description?.length > 5, `${it.id}: description`);
  if (it.kind !== "tool") assert.ok((ex[it.id] ?? []).some((e) => e.lang === "en"), `${it.id}: at least one English example`);
  if (it.kind === "command") assert.ok(it.match || it.test, `${it.id}: a command is recognised by match or test`);
  if (it.match) assert.ok(rx(it.match) instanceof RegExp);
}
for (const p of PACKS) for (const id of Object.keys(p.examples ?? {})) assert.ok(byId[id], `pack ${p.id}: example for unknown intent ${id}`);
// Fragments use only non-capturing groups, so the registry's own groups keep their numbers.
for (const p of PACKS) for (const [k, list] of Object.entries(p.words ?? {})) for (const f of list) assert.ok(!/\((?!\?)/.test(f.replace(/\\\(/g, "")), `pack ${p.id}, ${k}: "${f}" has a capturing group`);

// Every example is understood as its own intent, in every language.
const wrong = [];
for (const [id, list] of Object.entries(ex)) for (const e of list) {
  const r = recognise(e.text);
  if (r?.id !== id) wrong.push(`${e.lang} "${e.text}": ${r?.id ?? "nothing"}, expected ${id}`);
}
// explain_model and describe_chart are reached by their slash command or a
// button; their phrases go to the language model, which is not the matcher.
assert.deepEqual(wrong.filter((w) => !/expected (explain_model|describe_chart)$/.test(w)), []);

// Parameters come out of the text.
assert.deepEqual(matchCommand("export the result to csv"), { id: "export_result", params: { format: "csv" } });
assert.deepEqual(matchCommand("exporteer naar excel"), { id: "export_result", params: { format: "xlsx" } });
assert.deepEqual(matchCommand("toon als staafdiagram"), { id: "chart_type", params: { type: "bar" } });
assert.deepEqual(matchCommand("make it a scatter plot"), { id: "chart_type", params: { type: "scatter" } });
// The size of charts (owner, 2026-12-22: "asking the assistant in S mode how to make it bigger does not give an answer").
for (const [q, params] of Object.entries({ "make it bigger": { size: "larger" }, "can you make this chart smaller?": { size: "smaller" }, "make the charts full width": { size: "full", step: "all" },
  "make the chart normal size": { size: "auto" }, "maak de grafiek groter": { size: "larger" }, "vergroot de grafiek": { size: "larger" }, "maak alle grafieken middelgroot": { size: "medium", step: "all" } }))
  assert.deepEqual(matchCommand(q), { id: "set_chart_size", params }, q);
for (const q of ["show this chart full size", "full screen", "zoom in", "toon deze grafiek op volledige grootte"]) assert.deepEqual(matchCommand(q), { id: "show_chart_full_size", params: { variable: "this" } }, q);
for (const q of ["how do I make this chart bigger", "How can I make it bigger?", "why are the charts so small?", "sometimes the graphs are big, sometimes small. How can I control that?", "hoe maak ik deze grafiek groter?", "waarom zijn de grafieken zo klein?"]) assert.equal(recognise(q)?.id, "chart_size_help", q);
// The answer is fixed, in the language of the question, and names the three ways.
for (const q of ["how do I make this chart bigger?", "why are the charts so small?"]) assert.match(fixedAnswer("chart_size", q, "chart_size_q"), /⤢[\s\S]*make it bigger[\s\S]*chart size[\s\S]*chart type decides/, q);
for (const q of ["hoe maak ik deze grafiek groter?", "kan ik grafieken vergroten?", "grafiekgrootte"]) assert.match(fixedAnswer("chart_size", q, "chart_size_q"), /⤢[\s\S]*maak het groter[\s\S]*chart size[\s\S]*grafiektype/, q);
// What the app says itself when a request went wrong: in the language of the question, without technical text.
assert.match(fixedAnswer("not_changed", "Change the title of the model to X"), /^Nothing was changed/);
assert.match(fixedAnswer("not_changed", "Verander de titel van het model in X"), /^Er is niets gewijzigd/);
assert.match(fixedAnswer("assistant_failed", "What is the mean of the sales?"), /could not answer this question.*Ask it again/);
assert.match(fixedAnswer("assistant_failed", "Wat is het gemiddelde van de verkoop?"), /kon deze vraag niet beantwoorden.*opnieuw/);
// An answer that claims a change, and one that does not.
for (const t of ["The field has been set to Physics.", "The title is now changed to X.", "I renamed the step.", "De titel van het model is veranderd in X.", "Ik heb de titel gewijzigd."]) assert.ok(rx("{claims_change}").test(t), t);
for (const t of ["The title can be changed on the Model page.", "The title has not been changed.", "Nothing was changed.", "De titel is niet veranderd.", "Er is niets gewijzigd."]) assert.ok(!rx("{claims_change}").test(t), t);
for (const p of PACKS) for (const [q, id] of [[p.answers.chart_size.match(/[“]((?:make it|maak het) [^”]+)/)[1], "set_chart_size"], [p.answers.chart_size.match(/[“]([^”]*(?:full size|grootte))”/)[1], "show_chart_full_size"], [p.answers.chart_size.match(/[“]([^”]*(?:full width|volle breedte))”/)[1], "set_chart_size"]]) assert.equal(matchCommand(q)?.id, id, `${p.id}: the answer names “${q}”`);
for (const q of ["why is the population larger in 2010?", "why does the graph rise so sharply?", "how did the deficit get bigger?", "waarom is het groter in 2010?", "Which charts show small firms?", "make it an area chart"]) assert.ok(!["chart_size_help", "set_chart_size", "show_chart_full_size"].includes(recognise(q)?.id), q);
assert.deepEqual(matchCommand("verwijder cel 3"), { id: "delete_cell", params: { n: 3 } });
assert.deepEqual(recognise("what is a standard deviation?"), { id: "explain_term", params: { term: "standard deviation" } });
assert.equal(matchCommand("why does the population fall?"), null, "a question is no command");
assert.equal(recognise("waarom daalt de bevolking?").id, "why", "why comes before explain");

// The tool list: one entry per intent, with a JSON schema and examples.
const tools = toolList();
assert.equal(tools.length, INTENTS.length);
assert.deepEqual(tools.find((t) => t.name === "export_result").parameters, { type: "object", properties: { format: { enum: ["xlsx", "csv"] } }, required: ["format"] });
assert.deepEqual(SLASH_INTENTS.map((x) => x.slash), ["run", "stop", "explain", "formula", "chart", "table", "scenario", "export", "tour", "maketour", "review", "where", "help"]);
assert.equal(matchCommand("make tour from notebook").id, "make_tour");
assert.equal(matchCommand("Review concepts and relations").id, "review_concepts");
assert.equal(matchCommand("maak een rondleiding van het notebook").id, "make_tour");
assert.equal(matchCommand("begrippen en relaties nalopen").id, "review_concepts");

// The answer language follows the question.
assert.deepEqual(matchCommand("add remove duplicates"), { id: "add_step", params: { module: "remove duplicates" } });
assert.deepEqual(matchCommand("voeg stap sample rows toe"), { id: "add_step", params: { module: "sample rows" } });
assert.equal(matchCommand("add Germany graphs the same way as the Netherlands").id, "copy_branch", "a copy request is no new step");
const defs = [{ id: "data.distinct", title: "Remove duplicates" }, { id: "data.sample", title: "Sample rows" }, { id: "data.head", title: "Take first rows" }, { id: "stats.describe", title: "Describe columns" }];
assert.equal(findModule(defs, "remove duplicates").id, "data.distinct");
assert.equal(findModule(defs, "Data.Sample").id, "data.sample");
assert.equal(findModule(defs, "distinct").id, "data.distinct");
assert.equal(findModule(defs, "duplicates").id, "data.distinct", "one title holds the word");
assert.equal(findModule(defs, "rows"), null, "two titles hold it: no guess");
// A typed "add …" is a command only when the whole text is the name of a step (owner, 2026-12-27).
{
  const d = [{ id: "data.sort", title: "Sort rows", aliases: ["sort"] }, { id: "data.top_n", title: "Largest rows", aliases: ["largest", "top n"] }, { id: "viz.chart", title: "Chart", aliases: ["bar chart", "line chart"] }];
  const id = (t, o) => commandModule(d, t, o)?.id ?? null;
  for (const [t, want] of [["sort", "data.sort"], ["the bar chart", "viz.chart"], ["top n step", "data.top_n"], ["Sort rows.", "data.sort"]]) assert.equal(id(t), want, t);
  for (const t of ["sort step behind clean, largest amount on top", "na de stap clean een stap toe die de largest bovenaan zet", "bar chart of amount per shop"]) assert.equal(id(t), null, t);
  const steps = [{ id: "clean" }];
  assert.equal(id("sort step behind clean, largest amount on top", { alone: true, steps }), null, "without an assistant: a place it does not understand, so nothing");
  assert.equal(id("bar chart of the largest shops", { alone: true, steps }), "viz.chart", "without an assistant: the step named first, never one named later");
}

assert.equal(language("Waarom daalt de bevolking na 2030?").id, "nl");
assert.equal(language("Why does the population fall after 2030?").id, "en");
assert.equal(language("rows?").id, "en", "English when no pack has more words");
assert.throws(() => alt("no_such_concept"), /no phrases/);
// ADR-0038: what changes the model, the notebook or storage waits for the person when a model or a file proposes it.
for (const id of ["add_step", "set_params", "copy_branch", "delete_cell", "delete_answers", "discard_draft", "open_model", "chart_type", "export_result"]) {
  assert.ok(CHANGING.includes(id), `${id} is marked as changing`);
  assert.equal(needsConfirmation(id, "assistant"), true); assert.equal(needsConfirmation(id, "file"), true);
  assert.equal(needsConfirmation(id, "user"), false, "a person's own command runs at once");
  assert.equal(toolList().find((x) => x.name === id).confirm, true, "the tool list says so");
}
for (const id of ["list_modules", "read_step", "read_diagnostics", "list_drafts", "storage_status", "explain_model", "go_data", "help"]) assert.equal(needsConfirmation(id, "assistant"), false, `${id} only reads`);
console.log(`intents: ${INTENTS.length} intents, ${Object.values(ex).flat().length} example phrases in ${PACKS.length} languages, all understood`);
