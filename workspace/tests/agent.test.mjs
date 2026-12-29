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
// node app/workspace/tests/agent.test.mjs — the assistant's tool loop (owner,
// 2026-12-20): ranking, the compact catalogue, schemas, the loop with a
// scripted engine (no language model), grammar fallback, refused changes.
import assert from "node:assert/strict";
import { rankTools, catalogueText, chooseSchema, callSchema, argSchema, signature, checkArgs, parseCall, runAgent, MAX_STEPS } from "../agent.js";
import { toolList, INTENTS } from "../intents.js";
import { META, AGENT_INTENTS, loopAllows, loopFits, catalogueRow, LOOP_CONTROLS } from "../tool-meta.js";
import { TokenCounter } from "../../llm/context-budget.js";

// Every intent has catalogue facts; the new tools are in the registry.
for (const it of INTENTS) {
  const m = META[it.id];
  assert.ok(m, `${it.id}: an entry in tool-meta.js META`);
  assert.ok(["L", "R", "W", "U"].includes(m.kind), `${it.id}: kind`);
  assert.ok(m.category, `${it.id}: category`);
  if (it.changes) assert.equal(m.kind, "W", `${it.id}: changes, so W`);
  if (m.kind === "W" && it.id !== "undo" && it.id !== "redo") assert.ok(it.changes, `${it.id}: W asks the person first (changes)`);
  if (!m.loop && it.kind === "question") assert.ok(m.via && META[m.via]?.loop, `${it.id}: a question names the loop tool with its facts (via)`);
  const row = catalogueRow(it);
  assert.ok(row.description && row.sizes, `${it.id}: catalogue row`);
}
for (const id of Object.keys(META)) assert.ok(INTENTS.some((x) => x.id === id), `META ${id}: no such intent`);
assert.equal(AGENT_INTENTS.length, 83); // read_conversation + clear_conversation + the three of Help me choose + the two of What next + check_numbers + read_calculated + read_question_kind + calculate_once + add_calculation + explain_series + 43 + the eight web search tools + the two switches of data sources + read_data_terms + explain_contribution, explain_prediction, explain_spread + nine build recipe tools (SPEC-006)
assert.deepEqual(checkArgs({ name: "find_data", parameters: { properties: { words: { type: "string" } }, required: [] } }, { words: ["hbo", "gemeente"] }), { args: { words: "hbo gemeente" }, problems: [] });
assert.ok(loopAllows("read_variable", "M") && loopAllows("read_variable", "S") && !loopAllows("read_variable", "XS") && !loopAllows("go_log", "M") && !loopAllows("confirm_relation", "M"));
assert.deepEqual(LOOP_CONTROLS.map((x) => x.id), ["answer", "ask_user"]);

const tools = toolList().filter((t) => loopAllows(t.name, "M")).map((t) => ({ ...t, changes: !!t.confirm }));
assert.ok(tools.length > 80, `the loop offers ${tools.length} tools`);
const top = (q, n = 5) => rankTools(q, tools).slice(0, n).map((t) => t.name);
assert.ok(top("Why does the population fall after 2030?").includes("why_chain"));
assert.ok(top("waarom daalt de bevolking?").includes("why_chain"), "Dutch through the phrase packs");
assert.ok(top("Build a pipeline that finds duplicate customers in my file").some((t) => /recipe/.test(t)), "a recipe for a goal");
// Why-questions about data results, predictions and spreads (owner, 2026-12-21).
assert.ok(top("which regions contribute most to the change in deaths?").includes("explain_contribution"), top("which regions contribute most to the change in deaths?"));
assert.ok(top("welke regio draagt het meest bij aan de stijging?").includes("explain_contribution"));
assert.ok(top("why does the regression predict a higher value for Gentoo?").includes("explain_prediction"));
assert.ok(top("waarom is de voorspelling voor 2027 zo hoog?").includes("explain_prediction"));
assert.ok(top("which input causes most of the spread in the Monte Carlo?").includes("explain_spread"));
assert.ok(top("welke onzekerheid heeft de meeste invloed op de uitkomst?").includes("explain_spread"));
assert.ok(top("remove the step filter").includes("remove_step"));
assert.ok(top("verwijder de stap filter").includes("remove_step"));
assert.ok(top("which step was the slowest in the last run?").some((n) => ["read_run", "read_pipeline"].includes(n)));
assert.ok(top("make a scenario with the variant slow_tap").includes("create_scenario"));
assert.ok(top("maak een scenario met variant slow_tap").includes("create_scenario"));
assert.ok(top("set the tap flow to 6 in a new variant").some((n) => ["create_variant", "set_variant_value"].includes(n)));
assert.ok(top("what does the equation of the stock water say?").includes("read_variable"));
assert.ok(top("how much higher is the north than the south, in percent?").includes("compute"));
assert.ok(top("undo that").includes("undo"));
assert.ok(top("show the errors in the log").includes("read_log"));
// "On the internet" goes to the web tools, not to the statistics offices' source search (2026-12-21).
assert.ok(top("can you find something about pendulums and their formulas on the internet", 3).includes("search_reference"), top("can you find something about pendulums and their formulas on the internet"));
assert.ok(top("kun je op internet iets over slingers vinden?", 3).includes("search_reference"));
assert.ok(top("look up the official Eurostat definition of the at-risk-of-poverty rate", 3).includes("look_up_term"), top("look up the official Eurostat definition of the at-risk-of-poverty rate"));
assert.ok(top("check the population of the Netherlands on the internet", 4).includes("check_fact"), top("check the population of the Netherlands on the internet"));
assert.ok(top("which web sources are switched on?", 3).includes("list_web_sources"), top("which web sources are switched on?"));
assert.ok(top("does the publication with doi 10.1038/171737a0 exist?", 3).includes("check_paper"), top("does the publication with doi 10.1038/171737a0 exist?"));

const plainTools = tools.filter((t) => loopFits(t.name, {})); // a model without a story, questions or sliders
assert.ok(!plainTools.some((t) => t.name === "set_slider") && plainTools.some((t) => t.name === "add_slider") && loopFits("set_slider", { notebook: { sliders: [{}] } }));
assert.ok(!loopFits("calculate_once", {}) && loopFits("calculate_once", { data: { a: {} } }) && !loopFits("add_calculation", { data: { a: {} } }) && loopFits("add_calculation", {}, { calculated: true }));
assert.ok(!loopFits("make_embed_code", {}) && loopFits("make_embed_code", { pipeline: { steps: [{}] } }), "an empty model has nothing to put on a website");
assert.ok(loopFits("read_question_kind", { data: { a: {} } }) && !loopFits("read_question_kind", { data: { a: {} }, pipeline: { steps: [{}] } }));
const cat = catalogueText(rankTools("why does water rise", plainTools));
assert.equal(cat.split("\n").length, 13, "twelve with one line, then the other names");
assert.match(cat.split("\n").at(-1), /^Other tools: /);
assert.ok(new TokenCounter().text(cat) < 980, `the catalogue is small: ${new TokenCounter().text(cat)} tokens`);
assert.deepEqual(chooseSchema(["a", "b"]).properties.tools.items.enum, ["a", "b"]);
const rv = tools.find((t) => t.name === "read_variable"), sv = tools.find((t) => t.name === "set_variant_value");
const cs = callSchema([rv], ["read_variable", "read_loops"]);
assert.equal(cs.anyOf.length, 4);
assert.deepEqual(cs.anyOf[0].properties.tool.enum, ["read_variable"]);
assert.deepEqual(argSchema(sv).properties.row, {}, "a union type becomes any value for the grammar");
assert.match(signature(sv), /^set_variant_value\(variant: string, row: object\|integer, column: string, value: number\|string\|null\) \[changes the model; the person confirms\]/);
assert.deepEqual(checkArgs(rv, { variable: "water" }).problems, []);
assert.deepEqual(checkArgs(rv, {}).problems, ["variable is required"]);
assert.deepEqual(checkArgs(rv, { variable: "w", year: "x" }).problems, ["year must be number"]);
assert.deepEqual(checkArgs(rv, { variable: "w", foo: 1 }).problems, ["read_variable has no parameter foo"]);
assert.deepEqual(parseCall('<think>x</think> {"tool":"answer","text":"Hi"} trailing'), { tool: "answer", text: "Hi" });
assert.equal(parseCall("no json"), null);

// The loop with a scripted engine.
const script = (outs, seen = []) => async (msgs, schema, opts) => { seen.push({ msgs, schema, opts }); const o = outs.shift(); if (o instanceof Error) throw o; return { text: typeof o === "string" ? o : JSON.stringify(o) }; };
{
  const seen = [], ran = [];
  const r = await runAgent({
    question: "What is the equation of water?", card: "Model: Bathtub", tools,
    complete: script([{ tools: ["read_variable"] }, { tool: "read_variable", args: { variable: "water" } }, { tool: "answer", text: "Water starts at 0 litres and changes by tap minus drain." }], seen),
    runTool: async (name, args) => { ran.push([name, args]); return { variable: "water", equation: "tap - drain", unit: "litre", start: 0, end: 240 }; },
  });
  assert.deepEqual(ran, [["read_variable", { variable: "water" }]]);
  assert.equal(r.text, "Water starts at 0 litres and changes by tap minus drain.");
  assert.equal(r.steps.length, 1);
  assert.match(r.steps[0].lines.join("\n"), /equation: tap - drain/);
  assert.deepEqual(r.chosen, ["read_variable"]);
  assert.equal(seen[0].opts.task, "choose");
  assert.equal(seen[0].opts.maxTokens, 120, "a small room for the choice");
  assert.match(seen[1].msgs[0].content, /read_variable\(variable: string, year\?: number\)/, "step 2 has the full schema of the chosen tool");
  assert.ok(!seen[1].msgs[0].content.includes("set_variant_value"), "and not the others");
  assert.ok(r.seen.some((x) => x.includes("240")));
}
{ // more tools, an invalid call, the step limit, older results shrink
  const seen = [];
  const outs = [{ tools: ["read_series"] }, { tool: "more_tools", names: ["read_loops"] }, "garbage",
    { tool: "read_series", args: { variable: "water" } }, { tool: "read_loops", args: {} }, { tool: "read_series", args: { variable: "tap" } }, { tool: "read_series", args: { variable: "drain" } },
    { tool: "answer", text: "Done." }];
  const r = await runAgent({ question: "q", tools, maxSteps: MAX_STEPS, complete: script(outs, seen), runTool: async (n, a) => ({ text: `${n} ${a.variable ?? ""}\nline 2\nline 3` }) });
  assert.equal(r.text, "Done.");
  assert.equal(r.steps.length, 4);
  const last = seen.at(-1).msgs;
  assert.ok(last.some((m) => /No more tool calls/.test(m.content)), "after the limit it must answer");
  assert.ok(last.some((m) => /^Result of read_series \{"variable":"water"\}:\nread_series water \(\+2 line\(s\), shortened\)$/.test(m.content)), "an older result is one line");
  assert.equal(seen.at(-1).opts.task, "answer");
}
{ // the grammar breaks (WebLLM with Qwen3.5): plain text from then on
  const seen = [];
  const r = await runAgent({ question: "q", tools, complete: script([Object.assign(new Error("GrammarMatcher"), { cause: "grammar" }), '{"tools":[]}', 'Sure: {"tool":"answer","text":"From the workspace: 3 steps."}'], seen), runTool: async () => ({}) });
  assert.equal(r.text, "From the workspace: 3 steps.");
  assert.equal(r.grammar, false);
  assert.equal(seen[1].schema, null);
  assert.match(seen[1].msgs.at(-1).content, /Write only the JSON object/);
  assert.equal(seen[2].schema, null, "no grammar for the rest of the loop");
}
{ // a change the person refuses; an unknown tool; asking the person
  const r = await runAgent({ question: "remove filter", tools,
    complete: script([{ tools: ["remove_step"] }, { tool: "read_log", args: {} }, { tool: "remove_step", args: { step: "filter" } }, { tool: "answer", text: "The step stays." }]),
    runTool: async () => { throw Object.assign(new Error("refused"), { cause: "refused" }); } });
  assert.equal(r.steps.length, 1);
  assert.match(r.steps[0].lines[0], /did not allow remove_step/);
  const k = await runAgent({ question: "q", tools, complete: script([{ tools: [] }, { tool: "answer", text: "not_answerable" }, { tool: "answer", text: "This model has no bicycles." }]), runTool: async () => ({}) });
  assert.equal(k.text, "This model has no bicycles.", "the word for a kind of answer is no answer");
  const a = await runAgent({ question: "change it", tools, complete: script([{ tools: [] }, { tool: "ask_user", question: "Which step?", options: ["filter", "sort"] }]), runTool: async () => ({}) });
  assert.deepEqual(a.asked, { question: "Which step?", options: ["filter", "sort"] });
}
{ // A request for a change answered without a changing tool: the model is told once, and the result says whether anything changed.
  const edit = { tool: "edit_model_text", args: { path: "field", value: "Physics" } }, claim = { tool: "answer", text: "The field has been set to Physics." };
  const go = (outs, more = {}, seen = []) => runAgent({ question: "Set the field to Physics", tools, prefer: ["edit_model_text"], asksChange: true, complete: script(outs, seen), runTool: async () => ({ changed: true }), ...more });
  const seen = [];
  const late = await go([claim, edit, claim], {}, seen);
  assert.match(seen[1].msgs.at(-1).content, /Nothing has been changed yet/);
  assert.deepEqual([late.changed, late.steps.length], [true, 1]);
  assert.equal((await go([claim, claim])).changed, false, "told once, then its answer goes to the app, which knows that nothing changed");
  assert.equal((await go([edit, claim, claim], { runTool: async () => ({ changed: false }) })).changed, false, "a tool that says nothing changed");
  assert.equal((await go([edit, claim, claim], { runTool: async () => { throw new Error("no such text"); } })).changed, false, "a tool that failed");
  assert.equal((await go([claim], { hasChanged: () => true })).changed, true, "what the app sees counts");
  const no = await go([edit, { tool: "answer", text: "Not done." }], { runTool: async () => { throw Object.assign(new Error("refused"), { cause: "refused" }); } });
  assert.deepEqual([no.changed, no.refused], [false, true], "a refusal is not asked again");
}
{ // Asked to look on the internet and it answers or asks back before it looked: told once (owner, 2026-12-25).
  const look = { tool: "search_reference", args: { query: "bicycle" } }, back = { tool: "ask_user", question: "What bicycle?" }, says = { tool: "answer", text: "A bicycle has two wheels." };
  const go = (outs, seen = []) => runAgent({ question: "What can you find online about the bicycle?", tools, prefer: ["search_reference"], asksLookup: true, lookups: ["search_reference"], complete: script(outs, seen), runTool: async () => ({ text: "two wheels" }) });
  const seen = [], late = await go([back, look, says], seen);
  assert.match(seen[1].msgs.at(-1).content, /Nothing has been looked up yet/);
  assert.deepEqual([late.text, late.steps.length, late.asked], [says.text, 1, undefined]);
  const page = async () => ({ text: "Bicycle: a human-powered vehicle with pedals and two wheels attached to a frame" }), empty = { tool: "answer", text: "The search found Wikipedia pages about the bicycle." };
  const more = [], full = await runAgent({ question: "What can you find online about the bicycle?", tools, prefer: ["search_reference"], asksLookup: true, lookups: ["search_reference"], complete: script([look, empty, says], more), runTool: page });
  assert.match(more[2].msgs.at(-1).content, /only says that something was found/);
  assert.equal(full.text, says.text);
  const kept = await runAgent({ question: "What can you find online about the bicycle?", tools, prefer: ["search_reference"], asksLookup: true, lookups: ["search_reference"], complete: script([look, empty, "x", "y"], []), runTool: page });
  assert.equal(kept.text, empty.text, "its first answer stands when nothing better comes");
  // A sentence without JSON (litert-engine.js marks it plain) counts once a tool gave something, and not before.
  const plain = { tool: "answer", text: "A bicycle has two wheels.", plain: true };
  assert.equal((await go([look, plain])).text, plain.text);
  assert.equal((await go([plain, look, says])).steps.length, 1, "before a tool: asked again");
  // the parameters next to the name instead of in args
  assert.deepEqual((await go([{ tool: "search_reference", query: "bicycle" }, says])).steps[0].args, look.args);
  const paper = { tool: "check_paper", args: { doi: "10.1038/171737a0" } }, yes = { tool: "answer", text: "Yes, it exists." };
  const doi = await runAgent({ question: "Does the publication with doi 10.1038/171737a0 exist?", tools, prefer: ["check_paper"], asksLookup: true, lookups: ["check_paper"], complete: script([paper, yes], []), runTool: async () => ({ text: "DOI exists (Crossref): Molecular Structure of Nucleic Acids, Watson, Crick, Nature, cited often, address" }) });
  assert.equal(doi.text, yes.text, "a short answer about a publication is an answer");
  assert.equal((await go([look, back])).asked.question, "What bicycle?", "after a look-up it may ask back at once");
  assert.equal((await go([back, back])).asked.question, "What bicycle?", "told once, then its question goes to the person");
  assert.equal((await go([says, says])).steps.length, 0, "told once, then the app sees that nothing was looked up");
}
{ // no usable choice: the app's two best; no usable answer: an error
  const seen = [];
  await runAgent({ question: "why does water rise", tools, complete: script(["nothing", { tool: "answer", text: "ok" }], seen), runTool: async () => ({}) });
  assert.equal((seen[1].msgs[0].content.match(/^- /gm) ?? []).length, 2, "two tools offered");
  await assert.rejects(runAgent({ question: "q", tools, complete: script([{ tools: [] }, "x", "y"]), runTool: async () => ({}) }), /no usable answer/);
}
// Tools the app is sure of (step-hints.js): nothing to choose, only those are offered, the others through more_tools.
{
  const told = [], out = ['{"tool":"add_step","args":{"module":"data.sort"}}', '{"tool":"answer","text":"Added."}'];
  const r = await runAgent({ question: "Sort by year", tools, prefer: ["add_step"], complete: async (msgs) => { told.push(msgs[0].content); return { text: out.shift() }; }, runTool: async () => ({ step: "sort" }) });
  assert.match(told[0], /Your tools:\n- add_step\(/);
  assert.deepEqual([r.chosen, r.steps[0].tool], [["add_step"], "add_step"]);
}
console.log(`agent: ${tools.length} loop tools, ranking in English and Dutch, two-step loop, grammar fallback, refusals ok`);
{ // Numbers from nowhere (2026-12-24): not into a calculation, not into the answer, and an error repeats none as a fact.
  const known = (text, seen) => [...String(text).matchAll(/\d+/g)].map((m) => m[0]).filter((x) => !seen.some((s) => s.includes(x)));
  const seen = [], ran = [];
  const r = await runAgent({ question: "How big is the difference?", tools, unknown: known, madeUp: (name, args, changes, s) => (name === "compute" ? known(`${args.a} ${args.b}`, s) : []),
    complete: script([{ tools: ["compute", "read_variable"] }, { tool: "compute", args: { op: "difference", a: 777, b: 240 } }, { tool: "read_variable", args: { variable: "water" } }, { tool: "answer", text: "It is 555." }, { tool: "answer", text: "It ends at 240." }], seen),
    runTool: async (name) => { ran.push(name); return { variable: "water", end: 240 }; } });
  assert.deepEqual(ran, ["read_variable"], "the calculation with made-up numbers does not run");
  assert.ok(seen.some((s) => /777.* not in the question or in a tool result/.test(s.msgs.at(-1).content)));
  assert.match(seen.at(-1).msgs.at(-1).content, /555/); assert.equal(r.text, "It ends at 240."); assert.deepEqual(r.warned, ["555"]);
  const e = await runAgent({ question: "q", tools, complete: script([{ tools: ["read_variable"] }, { tool: "read_variable", args: { variable: "v8841" } }, { tool: "answer", text: "No." }]), runTool: async () => { throw new Error("no variable v8841"); } });
  assert.ok(!e.seen.some((x) => x.includes("8841")));
}
