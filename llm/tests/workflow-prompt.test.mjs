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
// Tests for app/llm/workflow-prompt.js. Run from the workspace root:
//   node --test app/llm/tests/
// Needs data/catalog.json (python python/tools/build_catalog.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { systemPrompt, workflowSchema, complete, lint, parseModelOutput, promptColumns, repairMessages, checkExpectation, formToWorkflow } from "../workflow-prompt.js";
const checkExpectationOf = (wf, q) => checkExpectation(wf, q, null);

const root = new URL("../../../", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf-8"));
const modules = readdirSync(new URL("app/python/modules/", root))
  .filter((f) => f.endsWith(".json")).map((f) => read(`app/python/modules/${f}`))
  .filter((m) => ["source", "transform", "streaming"].includes(m.kind));
const catalog = read("data/catalog.json");
const income = catalog.datasets.find((d) => d.id === "cbs_86161NED");
const grid = catalog.datasets.find((d) => d.id === "cbs_vk100_2025");
const reference = read("workflows/examples/cbs_income_by_province_2024.json");

test("prompt is small enough for a 4096-token context", () => {
  for (const ds of [income, grid]) {
    const p = systemPrompt(modules, ds);
    // Rough rule for Qwen's tokenizer on this mix of English, Dutch and JSON: ~3.2 characters per token [I].
    const tokens = Math.ceil(p.length / 3.2);
    if (process.env.SHOW_PROMPT) console.log(`---- ${ds.id}: ${p.length} chars, ~${tokens} tokens\n${p}`);
    assert.ok(tokens < 2800, `${ds.id}: prompt ~${tokens} tokens`);
    assert.ok(!p.includes(ds.path), "fixed fields stay out of the prompt");
  }
});

test("prompt lists the values of small text columns", () => {
  const p = systemPrompt(modules, income);
  assert.ok(p.includes('"provincie"') && p.includes('"incl. studenten"') && p.includes('"Totaal"'));
  assert.ok(!p.includes("Achtkarspelen"), "large value lists stay out of the prompt");
});

test("schema accepts the reference workflow shape", () => {
  const s = workflowSchema(modules, income);
  if (process.env.WRITE_SCHEMA) writeFileSync(process.env.WRITE_SCHEMA, JSON.stringify(s, null, 1));
  assert.equal(s.properties.steps.items.anyOf.length, 7); // io.csv_source, data.filter, stats.describe, data.head, data.recode, data.cast, data.unpivot
  const src = s.properties.steps.items.anyOf.find((x) => x.properties.module.const === "io.csv_source");
  assert.ok(!("path" in src.properties.params.properties) && !("version" in src.properties));
  assert.ok(!("inputs" in src.properties));
  const desc = s.properties.steps.items.anyOf.find((x) => x.properties.module.const === "stats.describe");
  assert.ok(!desc.properties.params.properties.columns.items.enum.includes("regio_naam"), "describe columns are numeric only");
  assert.ok(desc.properties.params.properties.group_by.anyOf[0].enum.includes("regio_naam"));
  const cols = new Set(promptColumns(income).map((c) => c.name));
  assert.ok(!cols.has("pct_inkomensgroep_5"));
});

test("reference workflow: complete() changes nothing, lint() has no warnings", () => {
  const { workflow, notes } = complete(reference, income);
  assert.deepEqual(notes, []);
  assert.deepEqual(workflow.steps, reference.steps);
  assert.deepEqual(lint(reference, income), []);
});

test("complete() adds columns that later steps need and the missing codes", () => {
  const wf = structuredClone(reference);
  wf.steps[0].params.columns = ["gemiddeld_besteedbaar_inkomen"];
  const { workflow, notes } = complete(wf, income);
  assert.deepEqual(workflow.steps[0].params.columns, ["gemiddeld_besteedbaar_inkomen", "regio_niveau", "jaar", "populatie", "kenmerk", "regio_naam"]);
  assert.equal(notes.length, 1);
  const g = complete({ steps: [{ id: "source", module: "io.csv_source", params: { path: grid.path, columns: ["rd_10km"] } }] }, grid);
  assert.deepEqual(g.workflow.steps[0].params.missing_values, [-99995, -99997]);
});

test("lint() catches unfixed dimensions and unknown values", () => {
  const wf = structuredClone(reference);
  wf.steps[1].params.where = [{ column: "regio_niveau", op: "==", value: "Provincie" }, { column: "jaar", op: "==", value: "2024" }];
  const w = lint(wf, income);
  assert.ok(w.some((x) => x.includes('"Provincie" does not occur') && x.includes('"provincie"')));
  assert.ok(w.some((x) => x.includes("jaar is a number column")));
  assert.ok(w.some((x) => x.includes("populatie is neither fixed")));
  assert.ok(w.some((x) => x.includes("kenmerk is neither fixed")));
  // What the 3B model wrote in the first browser test: no region level, no group_by.
  const first = structuredClone(reference);
  first.steps[1].params.where = first.steps[1].params.where.filter((x) => x.column !== "regio_niveau");
  first.steps[2].params.group_by = null;
  const w2 = lint(first, income);
  assert.equal(w2.length, 2);
  assert.ok(w2[0].includes("regio_naam") && w2[1].includes("regio_niveau"));
});

test("parseModelOutput() handles clean JSON, wrapped JSON and garbage", () => {
  assert.deepEqual(parseModelOutput('{"a":1}').workflow, { a: 1 });
  assert.deepEqual(parseModelOutput('Here:\n```json\n{"a":1}\n```').workflow, { a: 1 });
  assert.ok(parseModelOutput('{"a":').error.includes("not valid JSON"));
});

test("repairMessages() replays the answer and lists the problems", () => {
  const m = repairMessages(modules, income, "Geef het gemiddelde inkomen per regio", reference, ["a", "b"]);
  assert.equal(m.length, 4);
  assert.equal(m[2].role, "assistant");
  assert.equal(repairMessages(modules, income, "q", "{\"raw\":1}", ["x"])[2].content, "{\"raw\":1}");
  assert.ok(m[3].content.includes("- a\n- b"));
});

test("lint() catches two == conditions on one column (second browser test)", () => {
  const wf = structuredClone(reference);
  wf.steps[1].params.where.push({ column: "kenmerk", op: "==", value: "Woningbezit: huurwoning" });
  assert.ok(lint(wf, income).some((x) => x.includes("cannot both hold")));
});

test("checkExpectation(): the reference passes benchmark question 1, mistakes are named", async () => {
  const { checkExpectation } = await import("../workflow-prompt.js");
  const bench = read("app/llm/benchmark.json");
  assert.deepEqual(checkExpectation(reference, bench.questions[0], income), []);
  const p2 = checkExpectation(reference, bench.questions[1], income);
  assert.ok(p2.some((x) => x.startsWith("jaar should be 2015")) && p2.some((x) => x.includes("gemiddeld_gestandaardiseerd_inkomen")));
  const g = structuredClone(reference);
  g.steps[1].params.where.push({ column: "provincie", op: "==", value: "Groningen" });
  g.steps[2].params.group_by = null;
  const p = checkExpectation(g, bench.questions[0], income);
  assert.ok(p.some((x) => x.startsWith("unexpected filter provincie")) && p.some((x) => x.startsWith("group_by")));
  // question 4 accepts either way of selecting the Netherlands
  const nl = structuredClone(reference);
  nl.steps[1].params.where = [{ column: "regio_naam", op: "==", value: "Nederland" }, { column: "populatie", op: "==", value: "incl. studenten" }, { column: "kenmerk", op: "==", value: "Totaal" }];
  nl.steps[2].params.group_by = "jaar";
  assert.deepEqual(checkExpectation(nl, bench.questions[3], income), []);
});

test("complete() fills in the fixed fields the model does not write", async () => {
  const { lean } = await import("../workflow-prompt.js");
  const { workflow, notes } = complete(lean(reference), income, modules);
  assert.deepEqual(notes, []);
  assert.equal(workflow.schema_version, "1.0");
  assert.deepEqual(workflow.steps, reference.steps);
});

test("question form: schema, prompt size, and form -> workflow with defaults", async () => {
  const { formSchema, formPrompt, formToWorkflow, workflowToForm } = await import("../workflow-prompt.js");
  const bench = read("app/llm/benchmark.json");
  const s = formSchema(income);
  assert.ok(s.properties.filters.properties.kenmerk.enum.includes("Totaal"));
  assert.deepEqual(s.properties.filters.properties.jaar.enum.slice(0, 2), [2011, 2012]);
  const tokens = Math.ceil(formPrompt(income).length / 3.2);
  if (process.env.SHOW_PROMPT) console.log(`---- form prompt ${income.id}: ~${tokens} tokens\n${formPrompt(income)}`);
  assert.ok(tokens < 1500, `form prompt ~${tokens} tokens`);
  // the model says only "per region, income": defaults fill the rest
  const { workflow, notes } = formToWorkflow({ title: "Inkomen per regio", measures: ["gemiddeld_besteedbaar_inkomen"], group_by: "provincie", filters: {} }, income);
  assert.equal(notes.length, 3);
  // a development over the years, no region named: the Netherlands as a whole
  const trend = complete(formToWorkflow({ title: "t", measures: ["gemiddeld_besteedbaar_inkomen"], group_by: "jaar", filters: {} }, income).workflow, income, modules).workflow;
  assert.deepEqual(checkExpectationOf(trend, bench.questions[3]), []);
  assert.deepEqual(lint(trend, income), []);
  // per gemeente inside a province
  const g = complete(formToWorkflow({ title: "t", measures: ["mediaan_besteedbaar_inkomen"], group_by: "gemeente", filters: { provincie: "Groningen", jaar: 2020, kenmerk: "Woningbezit: huurwoning" } }, income).workflow, income, modules).workflow;
  assert.deepEqual(checkExpectationOf(g, bench.questions[2]), []);
  const full = complete(workflow, income, modules).workflow;
  assert.deepEqual(checkExpectationOf(full, bench.questions[0]), []);
  assert.deepEqual(lint(full, income), []);
  // round trip of the reference
  assert.deepEqual(workflowToForm(reference).filters, { regio_niveau: "provincie", jaar: 2024, populatie: "incl. studenten", kenmerk: "Totaal" });
});

test("form: regio_naam without level gets provincie, phrase sets populatie", async () => {
  const { formToWorkflow } = await import("../workflow-prompt.js");
  const { readFileSync } = await import("node:fs");
  const cat = JSON.parse(readFileSync(new URL("../../../data/catalog.json", import.meta.url)));
  const income = (cat.datasets ?? cat).find((d) => d.form);
  const { workflow, notes } = formToWorkflow({ title: "t", measures: ["gemiddeld_besteedbaar_inkomen"], group_by: "regio_naam", filters: { populatie: "incl. studenten" } }, income, "Inkomen per regio zonder studenten");
  const where = Object.fromEntries(workflow.steps[1].params.where.map((w) => [w.column, w.value]));
  assert.equal(where.regio_niveau, "provincie");
  assert.equal(where.populatie, "excl. studenten");
  assert.ok(notes.some((n) => n.includes("zonder studenten")));
});

test("form: provincie without grouping over regions means the province itself; year from question", async () => {
  const { formToWorkflow } = await import("../workflow-prompt.js");
  const { readFileSync } = await import("node:fs");
  const cat = JSON.parse(readFileSync(new URL("../../../data/catalog.json", import.meta.url)));
  const income = (cat.datasets ?? cat).find((d) => d.form);
  const { workflow } = formToWorkflow({ title: "t", measures: ["gemiddeld_besteedbaar_inkomen"], group_by: "jaar", filters: { provincie: "Fryslân" } }, income, "Inkomen in Friesland per jaar");
  const where = Object.fromEntries(workflow.steps[1].params.where.map((w) => [w.column, w.value]));
  assert.deepEqual([where.regio_naam, where.regio_niveau, where.provincie, where.jaar], ["Fryslân", "provincie", undefined, undefined]);
  const g = formToWorkflow({ title: "t", measures: ["mediaan_besteedbaar_inkomen"], group_by: "gemeente", filters: { provincie: "Groningen" } }, income, "per gemeente in Groningen in 2020").workflow;
  const gw = Object.fromEntries(g.steps[1].params.where.map((w) => [w.column, w.value]));
  assert.deepEqual([gw.provincie, gw.regio_niveau, gw.jaar], ["Groningen", "gemeente", 2020]);
});

test("simple form: rules carry the tuning questions when the model only picks the household group", async () => {
  const W = await import("../workflow-prompt.js");
  const { readFileSync } = await import("node:fs");
  const cat = JSON.parse(readFileSync(new URL("../../../data/catalog.json", import.meta.url)));
  const income = cat.datasets.find((d) => d.form?.simple);
  const bench = JSON.parse(readFileSync(new URL("../benchmark.json", import.meta.url)));
  for (const q of bench.questions.filter((x) => x.set === "tuning")) {
    const simple = { measure: "gemiddeld inkomen", per: "niets", place: "", group: q.filters.kenmerk ?? "Totaal" };
    const s = W.simpleToForm(simple, income, q.question);
    assert.deepEqual(W.checkExpectation(W.formToWorkflow(s.form, income, q.question).workflow, q, income), [], q.question);
  }
  assert.equal(W.findRegion(income, "inkomen in Den Haag").name, "'s-Gravenhage (gemeente)");
  assert.equal(W.findRegion(income, "per gemeente in Groningen").name, "Groningen");
  const schema = W.simpleFormSchema(income);
  assert.ok(schema.properties.group.enum.includes("Woningbezit: huurwoning"));
  assert.ok(W.simpleFormPrompt(income).length / 4 < 900);
});

test("extended form: region names are spelled as in the dataset", async () => {
  const W = await import("../workflow-prompt.js");
  const { readFileSync } = await import("node:fs");
  const ds = JSON.parse(readFileSync(new URL("../../../data/catalog.json", import.meta.url))).datasets.find((d) => d.form);
  const where = (f, q) => Object.fromEntries(W.formToWorkflow({ title: "t", measures: ["gemiddeld_besteedbaar_inkomen"], group_by: null, filters: f }, ds, q).workflow.steps[1].params.where.map((w) => [w.column, w.value]));
  assert.equal(where({ regio_naam: "Den Haag" }, "inkomen in Den Haag").regio_naam, "'s-Gravenhage (gemeente)");
  const u = where({ regio_naam: "Utrecht", regio_niveau: "provincie" }, "inkomen in de gemeente Utrecht");
  assert.deepEqual([u.regio_naam, u.regio_niveau], ["Utrecht (gemeente)", "gemeente"]);
  assert.equal(where({ regio_naam: "Utrecht", regio_niveau: "provincie" }, "inkomen in Utrecht").regio_naam, "Utrecht");
});

test("complete: a column named twice is listed once", async () => {
  const W = await import("../workflow-prompt.js");
  const { readFileSync } = await import("node:fs");
  const ds = JSON.parse(readFileSync(new URL("../../../data/catalog.json", import.meta.url))).datasets.find((d) => d.form);
  const wf = { id: "x", title: "t", steps: [
    { id: "source", module: "io.csv_source", params: { columns: ["regio_naam", "jaar", "regio_naam"] } },
    { id: "stats", module: "stats.describe", inputs: { data: "source.data" }, params: { columns: ["huishoudens_x1000", "huishoudens_x1000"], group_by: "regio_naam" } }] };
  const { workflow, notes } = W.complete(wf, ds, []);
  assert.deepEqual(workflow.steps[0].params.columns.slice(0, 2), ["regio_naam", "jaar"]);
  assert.equal(workflow.steps[0].params.columns.filter((c) => c === "regio_naam").length, 1);
  assert.deepEqual(workflow.steps[1].params.columns, ["huishoudens_x1000"]);
  assert.ok(notes.some((n) => n.includes("named twice")));
  const { checks } = W.formToWorkflow({ title: "t", measures: ["gemiddeld_besteedbaar_inkomen"], group_by: "gemeente", filters: {} }, ds, "inkomen op postcode niveau");
  assert.ok(checks.some((c) => c.includes("postcode")));
});

test("dataset choice by words; the form has no title, the app writes it", async () => {
  const W = await import("../workflow-prompt.js");
  const { readFileSync } = await import("node:fs");
  const sets = JSON.parse(readFileSync(new URL("../../../data/catalog.json", import.meta.url))).datasets;
  const ids = (q) => W.datasetsByKeywords(sets, q).map((x) => x.ds.id);
  assert.deepEqual(ids("Geef het gemiddelde inkomen voor de gemeente Den Haag"), ["cbs_86161NED"]);
  assert.deepEqual(ids("Gemiddelde WOZ-waarde per 10 km blok"), ["cbs_vk100_2025"]);
  if (sets.some((d) => d.id === "cbs_vk100_2017_2025")) {
    assert.deepEqual(ids("Hoe ontwikkelde de WOZ-waarde zich per jaar?"), ["cbs_vk100_2017_2025"]);
  }
  assert.equal(ids("inkomen in Zuid-Holland afgezet tegen de WOZ waarde").length, 2);
  assert.deepEqual(ids("Hoeveel huishoudens in Utrecht?"), []);
  const ds = sets.find((d) => d.form);
  assert.ok(!("title" in W.formSchema(ds).properties));
  assert.ok(!W.formPrompt(ds).includes('"title"'));
  const { workflow } = W.formToWorkflow({ measures: ["gemiddeld_besteedbaar_inkomen"], group_by: "gemeente", filters: { provincie: "Zuid-Holland" } }, ds, "inkomen per gemeente in Zuid-Holland");
  assert.match(workflow.title, /gemiddeld_besteedbaar_inkomen per gemeente, provincie Zuid-Holland/);
});

test("simple form: a household group the question does not name is left out", async () => {
  const W = await import("../workflow-prompt.js");
  const simple = { measure: "mediaan inkomen", per: "gemeente", place: "Limburg", group: "Type: Eenpersoonshuishouden" };
  const s = W.simpleToForm(simple, income, "Mediaan inkomen per gemeente in Limburg in 2022");
  assert.equal(s.form.filters.kenmerk, undefined);
  assert.ok(s.notes.some((n) => n.includes("left out")));
  const t = W.simpleToForm(simple, income, "Mediaan inkomen van alleenstaanden per gemeente in Limburg");
  assert.equal(t.form.filters.kenmerk, "Type: Eenpersoonshuishouden");
});

test("extended form: 'met en zonder studenten' groups by populatie and does not filter on it", async () => {
  const W = await import("../workflow-prompt.js");
  const q = "Gemiddeld inkomen in Nederland in 2024, met en zonder studenten";
  const r = W.formToWorkflow({ measures: ["gemiddeld_besteedbaar_inkomen"], group_by: null, filters: { jaar: 2024, populatie: "incl. studenten" } }, income, q);
  const where = r.workflow.steps.find((s) => s.module === "data.filter").params.where;
  assert.ok(!where.some((w) => w.column === "populatie"));
  assert.equal(r.workflow.steps.at(-1).params.group_by, "populatie");
  const z = W.formToWorkflow({ measures: ["gemiddeld_besteedbaar_inkomen"], group_by: "provincie", filters: {} }, income, "Gemiddeld inkomen per provincie zonder studenten");
  assert.ok(z.workflow.steps.find((s) => s.module === "data.filter").params.where.some((w) => w.column === "populatie" && w.value === "excl. studenten"));
});

test("summary and first-rows questions get a fixed workflow; unrelated questions are recognised", async () => {
  const W = await import("../workflow-prompt.js");
  assert.deepEqual(W.detectIntent("vat deze dataset voor mij samen"), { kind: "summary" });
  assert.equal(W.detectIntent("geef de eerste 1000 records uit deze dataset").n, 1000);
  assert.equal(W.detectIntent("toon de eerste 5000 rijen").n, 1000);
  assert.equal(W.detectIntent("Gemiddeld inkomen per provincie in 2024"), null);
  const { workflow } = W.complete(W.intentWorkflow({ kind: "head", n: 50 }, income).workflow, income, modules);
  assert.equal(workflow.steps[0].params.path, income.path);
  assert.equal(workflow.steps[1].module, "data.head");
  assert.equal(W.questionFitsDataset(income, "wat is het weer morgen"), false);
  for (const q of read("app/llm/benchmark.json").questions) assert.ok(W.questionFitsDataset(income, q.question), q.question);
});

test("a place the question does not name is left out", async () => {
  const W = await import("../workflow-prompt.js");
  const r = W.formToWorkflow({ measures: ["gemiddeld_besteedbaar_inkomen"], group_by: "jaar", filters: { regio_naam: "Rotterdam" } }, income, "Gemiddeld inkomen per jaar");
  assert.ok(!r.workflow.steps[1].params.where.some((w) => w.value === "Rotterdam"));
  const s = W.simpleToForm({ measure: "gemiddeld inkomen", per: "jaar", place: "Rotterdam", group: "Totaal" }, income, "Gemiddeld inkomen per jaar");
  assert.equal(Object.values(s.form.filters).includes("Rotterdam"), false);
});

test("explanation: age question adds every age group; numbers are checked against the table", async () => {
  const W = await import("../workflow-prompt.js");
  const q = "kan je de stratificatie per leeftijd voor mij verklaren";
  assert.ok(W.EXPLAIN.test(q));
  const r = W.formToWorkflow({ measures: ["aantal_inwoners"], group_by: null, filters: {} }, grid, q);
  assert.ok(r.workflow.steps.at(-1).params.columns.includes("aantal_inwoners_0_tot_15_jaar"));
  const t = { "stats.table": { schema: [{ name: "column" }, { name: "mean" }], rows: [["a", 57.53], ["b", 1234567]], num_rows: 2 } };
  assert.deepEqual(W.checkNumbers("Gemiddeld 57,5 en 1.234.567 in totaal, 3 groepen", t), []);
  assert.deepEqual(W.checkNumbers("Dat is 23% meer", t), ["23"]);
});

test("answer in words: parsed from plain text; filter values count as known numbers; why-questions", async () => {
  const W = await import("../workflow-prompt.js");
  const a = W.parseAnswer("ANSWER: not_answerable\nBEFORE: The table shows no causes.\nAFTER: It does show the income per province in 2024.");
  assert.equal(a.kind, "not_answerable");
  assert.equal(a.before, "The table shows no causes.");
  assert.equal(a.after, "It does show the income per province in 2024.");
  assert.equal(W.parseAnswer("ANSWER: with numbers\nBEFORE: x\nAFTER:").kind, "with_numbers");
  assert.equal(W.parseAnswer("Just a sentence without labels.").before, "Just a sentence without labels.");
  // XS wrote it all on the ANSWER line, the labels as words (2026-12-19)
  assert.equal(W.parseAnswer("<think>\n\n</think>\n\nANSWER: in_words, before... After... the water rises because the tap runs.").before, "the water rises because the tap runs.");
  // The word for the kind alone, without its label: a kind, and no text to show (S, 2026-12-26)
  for (const x of ["not_answerable", "Not answerable.", " `not_answerable`\n", "niet_te_beantwoorden"]) { assert.deepEqual(W.parseAnswer(x), { kind: "not_answerable", before: "", after: "" }, x); assert.ok(W.onlyKind(x), x); }
  assert.deepEqual(W.parseAnswer("not_answerable\nThe table has no ages."), { kind: "not_answerable", before: "The table has no ages.", after: "" });
  assert.equal(W.parseAnswer("not_answerable\nBEFORE: No ages.\nAFTER: It has names.").after, "It has names.");
  for (const x of ["In words it is a lot.", "Not answerable with this table.", ""]) assert.ok(!W.onlyKind(x), x);
  // Labels and kinds of before A6c (ADR-0035) still parse, into today's fields.
  const o = W.parseAnswer("ANTWOORD: niet_te_beantwoorden\nVOOR: De tabel laat geen oorzaken zien.\nNA: Wel het inkomen per provincie in 2024.");
  assert.deepEqual(o, { kind: "not_answerable", before: "De tabel laat geen oorzaken zien.", after: "Wel het inkomen per provincie in 2024." });
  assert.equal(W.parseAnswer("ANTWOORD: met cijfers\nVOOR: x\nNA:").kind, "with_numbers");
  assert.deepEqual(W.normAnswer({ kind: "zonder_cijfers", voor: "a", na: "b", bad: [] }), { kind: "in_words", before: "a", after: "b", bad: [] });
  const wf = { steps: [{ params: { where: [{ column: "jaar", op: "==", value: 2024 }] } }] };
  const t = { s: { schema: [{ name: "mean" }], rows: [[57.5]], num_rows: 1 } };
  assert.deepEqual(W.checkNumbers("In 2024 was het 57,5", t, W.workflowNumbers(wf)), []);
  assert.deepEqual(W.checkNumbers("In 2024 was het 57,5", t), ["2024"]);
  assert.ok(W.WHY.test("waarom verdienen mensen in Utrecht meer"));
  assert.ok(!W.WHY.test("kan je de stratificatie per leeftijd voor mij verklaren"));
});

test("answer in words: a thinking block is dropped", async () => {
  const W = await import("../workflow-prompt.js");
  const a = W.parseAnswer("<think>first think</think>\nANSWER: in_words\nBEFORE: An explanation.\nAFTER:");
  assert.equal(a.kind, "in_words");
  assert.equal(a.before, "An explanation.");
});

test("Parquet dataset (step 4): complete() switches the source to io.parquet_source", () => {
  const multi = catalog.datasets.find((d) => d.id === "cbs_vk100_2017_2025");
  if (!multi) return; // catalogue built without the Parquet set
  assert.equal(multi.format, "parquet");
  const jaar = multi.columns.find((c) => c.name === "jaar");
  assert.deepEqual(jaar.values, [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]);
  const built = formToWorkflow({ measures: ["gemiddelde_woz_waarde_woning"], group_by: null, filters: {} }, multi, "Gemiddelde WOZ-waarde per jaar");
  const { workflow, notes } = complete(built.workflow, multi, modules);
  const src = workflow.steps[0];
  assert.equal(src.module, "io.parquet_source");
  assert.equal(src.params.path, multi.path);
  assert.ok(!("missing_values" in src.params) && !("delimiter" in src.params));
  assert.ok(src.params.columns.includes("jaar") && src.params.columns.includes("gemiddelde_woz_waarde_woning"));
  assert.equal(workflow.steps[2].params.group_by, "jaar", `grouping from "per jaar" (${notes.join(" | ")})`);
  // without a year: the dataset default 2024
  const one = formToWorkflow({ measures: ["aantal_inwoners"], group_by: "rd_10km", filters: {} }, multi, "Inwoners per 10 km blok");
  assert.deepEqual(one.workflow.steps[1].params.where, [{ column: "jaar", op: "==", value: 2024 }]);
  const y = formToWorkflow({ measures: ["aantal_inwoners"], group_by: null, filters: {} }, multi, "Inwoners in 2019");
  assert.deepEqual(y.workflow.steps[1].params.where, [{ column: "jaar", op: "==", value: 2019 }]);
  // the few-shot example is shown to the model as io.csv_source
  const p = systemPrompt(modules, multi);
  assert.ok(!p.includes("io.parquet_source") && !p.includes(multi.path));
  assert.ok(Math.ceil(p.length / 3.2) < 2800);
});

test("the form always has a measure to choose: an empty enum stops WebLLM", async () => {
  const { formSchema } = await import("../workflow-prompt.js");
  const items = (columns) => formSchema({ id: "t", title: "t", columns }).properties.measures.items;
  // 12 provinces: every number column has its few values listed (excel_in_out.qs, 2026-12-22).
  assert.deepEqual(items([{ name: "Region", type: "string", values: ["A", "B"] }, { name: "income", type: "number", values: [1, 2] }]), { enum: ["income"] });
  assert.deepEqual(items([{ name: "year", type: "number", values: [1, 2] }, { name: "income", type: "number" }]), { enum: ["income"] });
  assert.deepEqual(items([{ name: "Region", type: "string", values: ["A", "B"] }]), { type: "string" });
});
