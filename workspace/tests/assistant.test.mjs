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
// Assistant in the workspace (ROADMAP 7g): routing, dataset records with hints,
// pipelines in model form, and one question end to end with a fake language
// model (no WebGPU here). Run: node app/workspace/tests/assistant.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Browser bits the GPU budget uses.
const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
globalThis.addEventListener = () => {};

const { modelForSize, usesTools, onlyLooksUp, promptDatasets, toModelPipeline, route, answerFormat, explainTables, Assistant, whyTarget, whyYear, whyPipeline, whyMessages, WHY_RE, resolveVariable, toolSchema, toolMessages, glossary, sentenceCount } = await import("../assistant.js");
const { canonicalLoop } = await import("../loops.js");
const { modelDatasets } = await import("../model-file.js");

const root = new URL("../../../", import.meta.url);
const cbs = JSON.parse(readFileSync(new URL("test/fixtures/cbs.qs", root), "utf8"));
const defs = JSON.parse(readFileSync(new URL("app/python/manifest.json", root), "utf8")).mounts
  .map((m) => m.src).filter((s) => /^python\/modules\/[^/]+\.json$/.test(s))
  .map((f) => JSON.parse(readFileSync(new URL(`app/${f}`, root), "utf8")));

// sizes -> models
assert.equal(modelForSize("XS").model.id, "gemma-4-E2B-it-litert-lm");
assert.equal(modelForSize("S").model.id, "gemma-4-E4B-it-litert-lm");
assert.equal(modelForSize("M").model.id, "gemma-4-12B-it-litert-lm");
// Looking things up and choosing recipes goes with the model.
assert.deepEqual(["XS", "S", "M"].map((z) => usesTools(z)), [false, true, true]);
assert.deepEqual(["XS", "S", "M"].map((z) => onlyLooksUp(z)), [true, false, false]);
// Only M needs a GPU with 16-bit floats.
assert.ok(["XS", "S", "M"].every((z) => !modelForSize(z).model.needsF16), "every size runs without 16-bit floats");
// datasets with the hints from cbs.qs
const ds = promptDatasets(cbs, modelDatasets(cbs));
assert.equal(ds.length, 3);
const inc = ds.find((d) => d.name === "income_86161NED");
assert.ok(inc.form?.simple, "the income set carries its short question form");
assert.ok(inc.keywords.includes("inkomen"));

// routing
assert.equal(route("Leg dit resultaat uit", ds, true).kind, "explain");
assert.equal(route("Leg dit resultaat uit", [], false).kind, "nodata");
assert.equal(route("Gemiddeld inkomen per provincie", ds, false).ds.name, "income_86161NED");
assert.equal(route("WOZ-waarde per jaar", ds, false).ds.name, "vk100_2017_2025");
assert.equal(route("iets heel anders", ds, false).ds, null); // the model chooses
assert.equal(route("iets", [inc], false).ds.name, "income_86161NED");

// formats per size
assert.equal(answerFormat(inc, 1).name, "simple");
assert.equal(answerFormat(inc, 2).name, "form");

// a pipeline names the data, not the path
const wf = toModelPipeline({ id: "X Y", title: "t", steps: [{ id: "source", module: "io.csv_source", params: { path: "data/x.csv", columns: ["a"] } }] }, inc, "vraag");
assert.deepEqual(wf.steps[0].params, { data: "income_86161NED", columns: ["a"] });
assert.equal(wf.id, "x-y");
assert.ok(wf.description.includes("vraag"));
// The step of the dataset's own kind reads it: an SDMX answer has OBS_VALUE, only io.sdmx_source makes it value.
{
  const src = { steps: [{ id: "source", module: "io.csv_source", version: "1.0.0", params: { path: "x", columns: ["value"] } }] };
  const sdmx = toModelPipeline(src, { name: "ecb", step: { module: "io.sdmx_source", version: "1.2.0", params: { keep: ["currency"] } } }, "q").steps[0];
  assert.deepEqual([sdmx.module, sdmx.version, sdmx.params], ["io.sdmx_source", "1.2.0", { data: "ecb", keep: ["currency"] }]);
  const xlsx = toModelPipeline(src, { name: "book", step: { module: "io.excel_source", version: "1.0.0", params: { header_row: 4 } } }, "q").steps[0];
  assert.deepEqual([xlsx.module, xlsx.params], ["io.excel_source", { data: "book", header_row: 4, columns: ["value"] }]);
  // Every kind of file: the step it gets exists, and so does each of its settings.
  for (const kind of ["parquet", "stat_file", "json", "odata", "sdmx", "excel"]) {
    const id = `io.${kind}_source`, def = defs.find((d) => d.id === id);
    const st = toModelPipeline(src, { name: "d", step: { module: id, version: def.version, params: {} } }, "q").steps[0];
    assert.deepEqual([st.module, st.version, st.params.data, "path" in st.params], [id, def.version, "d", false], kind);
    for (const k of Object.keys(st.params)) if (k !== "data") assert.ok(k in def.params.properties, `${id} knows ${k}`);
  }
  // A CSV keeps what it had, also a file from the computer (its own delimiter), and without a step nothing changes.
  const csv = { steps: [{ id: "source", module: "io.csv_source", version: "1.0.0", params: { path: "x", delimiter: ";", columns: ["a"] } }] };
  for (const step of [undefined, { module: "io.csv_source", version: "1.0.0", params: { delimiter: ";" } }])
    assert.deepEqual(toModelPipeline(csv, { name: "own", step }, "q").steps[0], { id: "source", module: "io.csv_source", version: "1.0.0", params: { data: "own", delimiter: ";", columns: ["a"] } });
  // Several sources: each keeps its own step.
  const two = promptDatasets({ data: {} }, [{ name: "a", columns: [{ name: "x" }] }, { name: "b", columns: [{ name: "x" }] }], (d) => ({ module: d.name === "a" ? "io.sdmx_source" : "io.csv_source", version: "1.0.0", params: {} }));
  assert.deepEqual(two.map((d) => d.step.module), ["io.sdmx_source", "io.csv_source"]);
}

assert.deepEqual(Object.keys(explainTables({ a: { schema: [{ name: "x" }], rows: [] }, b: { schema: Array(50).fill({ name: "y" }), rows: [] } })), ["a"]);

// end to end with a fake model
const calls = [];
let REPLY = null; // what the fake model writes instead of its usual explanation
const fake = {
  loaded: false, modelId: null, broken: false, warm: new Set(),
  async load(id, { onProgress }) { onProgress({ progress: 0.5, text: "half" }); this.loaded = true; this.modelId = id; calls.push(`load ${id}`); },
  async unload() { this.loaded = false; this.modelId = null; },
  isWarm(schema) { return this.warm.has(JSON.stringify(schema)); },
  async prepare(msgs, schema) { this.warm.add(JSON.stringify(schema)); calls.push("prepare"); return { text: "{}", finishReason: "stop", seconds: 0.1 }; },
  async complete(msgs, schema, { onText = () => {} } = {}) {
    if (!schema) { // explanation
      const text = REPLY ?? "ANSWER: with_numbers\nBEFORE: Utrecht heeft het hoogste inkomen, 65.1.\nAFTER: Groningen 99.9.";
      onText(text); calls.push("explain"); return { text, seconds: 0.1, finishReason: "stop" };
    }
    const simple = inc.form.simple.examples[0].simple;
    calls.push("form"); return { text: JSON.stringify(simple), seconds: 0.1, finishReason: "stop" };
  },
};
const bars = [];
const a = new Assistant({ engine: fake, gpuCheck: async () => ({ ok: true, f16: true, gpu: "fake" }), progress: (p) => bars.push(p) });
const validate = async () => ({ errors: [] });

// a summary needs no model
const sum = await a.ask("Vat deze dataset samen", { size: "XS", datasets: [inc], modules: defs, validate });
assert.equal(sum.kind, "workflow");
assert.ok(sum.fixed);
assert.equal(sum.workflow.steps[0].params.data, "income_86161NED");
assert.equal(calls.length, 0, "no language model for a summary");

const q = inc.form.simple.examples[0].question;
const out = await a.ask(q, { size: "XS", datasets: ds, modules: defs, validate });
assert.equal(out.kind, "workflow", JSON.stringify(out));
assert.equal(out.ds.name, "income_86161NED");
assert.ok(out.workflow.steps.some((s) => s.module === "stats.describe"));
assert.equal(out.workflow.steps[0].params.data, "income_86161NED");
assert.ok(!("path" in out.workflow.steps[0].params));
assert.deepEqual(calls.slice(0, 3), ["load gemma-4-E2B-it-litert-lm", "prepare", "form"]);
// progress: load phase, prepare phase, then hidden
assert.ok(bars.some((p) => p?.phase === "load"));
assert.ok(bars.some((p) => p?.phase === "prepare"));
assert.equal(bars.at(-1), null);

// a question about nothing in the set: the model is not asked
const n = calls.length;
const off = await a.ask("hoe laat is het", { size: "XS", datasets: [inc], modules: defs, validate });
assert.equal(off.kind, "none");
assert.equal(calls.length, n);

// explanation, numbers checked against the table
const tables = { "stats.table": { schema: [{ name: "regio_naam" }, { name: "mean" }], rows: [["Utrecht", 65.1], ["Groningen", 48.4]], num_rows: 2 } };
const ex = await a.explain("Welke provincie verdient het meest?", inc, "t", tables, out.workflow, { size: "S" });
assert.equal(ex.kind, "with_numbers");
assert.deepEqual(ex.left_out, ["99.9"]);
assert.ok(ex.before.includes("65.1") && !`${ex.before} ${ex.after}`.includes("99.9"), "a number that is not in the table is not shown");
assert.ok(calls.includes("load gemma-4-E4B-it-litert-lm"), "size S loads Gemma 4 E4B");

// only the word for the kind of answer (S, 2026-12-26): never shown as the answer, but said in a sentence, in the language of the question
{
  REPLY = "not_answerable";
  const say = async (q) => a.explain(q, inc, "t", tables, out.workflow, { size: "S" });
  const nl = await say("Hoeveel fietsen zijn er?"), en = await say("How many bicycles are there?");
  assert.deepEqual([nl.kind, en.kind], ["none", "none"]);
  assert.match(nl.text, /^In dit resultaat staat niet/); assert.match(en.text, /^This result does not hold/);
  await assert.rejects(a.explain("How many bicycles are there?", inc, "t", tables, out.workflow, { size: "S", basis: "source" }), /empty answer/, "with facts of the app, the app's own answer stands");
  REPLY = null;
}

// a why-question about a simulation run (a chart of the clinic DES model) is
// explained from the run; about a dataset table it cannot be answered
{
  const P = await import("../../llm/workflow-prompt.js");
  const why = "Why does Waiting for doctor [patients] change like this?";
  const sim = P.explainMessages(why, { title: "run" }, "t", tables, { simulation: true })[0].content;
  const plain = P.explainMessages(why, { title: "run" }, "t", tables)[0].content;
  assert.ok(/simulation run/.test(sim) && !/always not_answerable/.test(sim));
  assert.ok(/always not_answerable/.test(plain));
  assert.equal((await a.explain(why, inc, "t", tables, { steps: [] }, { size: "S", simulation: true })).kind, "with_numbers");
  assert.equal((await a.explain(why, inc, "t", tables, { steps: [] }, { size: "S" })).kind, "not_answerable");
  // Facts the app computed for the question (owner, 2026-12-22): answered, never refused beforehand.
  for (const basis of ["source", "computed", "made"]) {
    assert.ok(!/always not_answerable/.test(P.explainMessages(why, inc, "t", {}, { basis })[0].content), basis);
    const r = await a.explain(why, inc, "t", tables, { steps: [] }, { size: "S", basis });
    assert.equal(r.kind, "with_numbers"); assert.equal(r.basis, basis); assert.ok(!r.refused);
  }
  assert.match(P.explainMessages(why, inc, "t", {}, { basis: "source" })[0].content, /cause is not in this data/);
}

// why-questions (7k): the variable, the year, the why-analysis, the numbers
{
  const w3 = JSON.parse(readFileSync(new URL("models/world3.qs", root), "utf8"));
  const emb = w3.data.world3_variables.embedded;
  const labels = emb.rows.map((r) => ({ name: r[0], title: r[2] }));
  const al = w3.assistant.aliases;
  const q = "de grafiek Population [persons] daalt na 2030. Waarom?";
  assert.ok(WHY_RE.test(q));
  assert.equal(whyTarget(q, labels, al).name, "pop");
  assert.equal(whyYear(q), 2030);
  assert.equal(whyTarget("Waarom daalt de levensverwachting?", labels, al).name, "le");
  assert.equal(whyTarget("why does food per person peak?", labels, al).name, "fpc", "longest title wins over 'food'");
  assert.equal(whyTarget("waarom stijgt het?", labels, al), null);
  assert.equal(whyYear("waarom?"), null);
  const wf = whyPipeline(w3.pipeline, defs, { name: "pop", title: "Population [persons]" }, 2030, q);
  const why = wf.steps.at(-1);
  assert.equal(why.module, "sim.world3_explain");
  assert.deepEqual(why.params, { year_min: 1900, year_max: 2100, dt: 0.5, pyear: 1975, iphst: 1940, target: "pop", year: 2030 });
  assert.equal(why.inputs.labels, "variables.data");
  assert.ok(!wf.steps.some((s) => s.module === "viz.chart" || s.module === "sim.world3_solve"), "no charts, no second solver run");
  assert.equal(whyPipeline({ steps: [] }, defs, { name: "x", title: "x" }, null, q), null, "a model without an explainable solver");
  assert.ok(whyMessages(q, ["a", "b"])[1].content.includes("Computed chain:\na\nb"));
}
// tools from size M (7k): the model asks, the app computes, numbers checked
{
  const w3 = JSON.parse(readFileSync(new URL("models/world3.qs", root), "utf8"));
  const labels = w3.data.world3_variables.embedded.rows.map((r) => ({ name: r[0], title: r[2] }));
  assert.equal(resolveVariable("Population [persons]", labels), "pop");
  assert.equal(resolveVariable("Lifetime multiplier from food [lmf]", labels), "lmf");
  assert.equal(resolveVariable("levensverwachting", labels, w3.assistant.aliases), "le");
  assert.equal(resolveVariable("iets anders", labels), null);
  assert.equal(canonicalLoop("pop -> fpc -> lmf -> le -> m4 -> d4 -> p4 -> pop"), "d4 -> p4 -> pop -> fpc -> lmf -> le -> m4 -> d4");
  assert.equal(canonicalLoop("b -> a -> b"), "a -> b -> a");
  assert.deepEqual(toolSchema().properties.step.enum, ["causes", "loops", "loop_score", "compare", "dominance", "answer"]);
  assert.deepEqual(toolSchema({ answer: false }).properties.step.enum, ["causes", "loops", "loop_score", "compare", "dominance"], "the first step is a tool");
  const loop = "b -> p1 -> pop -> iopc -> fie -> frsn -> dcfs -> dtf -> tf -> b";
  const answers = [
    JSON.stringify({ step: "loops", variable: "Population [persons]", from: 2000, to: 2040 }),
    JSON.stringify({ step: "answer", text: "De bevolking groeit.", loop_names: [] }),
    JSON.stringify({ step: "answer", text: "De gezinsgrootte-lus remt de groei af: haar aandeel is 15%. Iets met 77.7. De bevolking piekt rond 2027. Daarna daalt ze.", loop_names: [{ loop, name: "gezinsgrootte" }, { loop: "x -> y -> x", name: "verzonnen" }] }),
  ];
  answers.push(answers.at(-1)); // told of 77.7, it writes the same again
  const fake = { loaded: true, modelId: "gemma-4-12B-it-litert-lm", isWarm: () => true, async load() {}, async unload() {},
    async complete() { return { text: answers.shift(), seconds: 0.1, finishReason: "stop" }; } };
  const a = new Assistant({ engine: fake, gpuCheck: async () => ({ ok: true, f16: true }) });
  const asked = [];
  const seenMsgs = [];
  const schemas = [];
  fake.complete = async (msgs, schema) => { seenMsgs.push(msgs.at(-1).content); schemas.push(schema.properties.step.enum.includes("answer")); return { text: answers.shift(), seconds: 0.1, finishReason: "stop" }; };
  const r = await a.investigate("Waarom daalt de bevolking?", ["Population [persons] reaches its peak around 2027 (7.06 billion)."], {
    size: "M", labels, runTool: async (p) => { asked.push(p); return [`Feedback loops through Population [persons], 2000-2040 (141 found; share = ...):`, `- ${loop}: balancing, share 15%`]; } });
  assert.deepEqual(asked, [{ tool: "loops", target: "pop", from: 2000, to: 2040, loop: null }]);
  assert.equal(r.steps.length, 1);
  assert.deepEqual(schemas, [false, true, true, true], "no answer before the first tool step");
  assert.deepEqual(r.left_out, ["77.7"]);
  assert.ok(!r.before.includes("77.7") && r.before.includes("15%"), "a number that is in no result is not shown, the rest is");
  assert.deepEqual(r.loopNames, [{ loop, name: "gezinsgrootte" }], "only loops that a result showed get a name");
  assert.ok(seenMsgs.at(-2).includes("four to six sentences"), "a story of one sentence is sent back once");
  assert.ok(r.before.startsWith("De gezinsgrootte-lus"));
}
// the story rules (ADR-0028): Dutch names, loops, 4-6 sentences
{
  const al = { bevolking: "pop", wereldbevolking: "pop", levensverwachting: "le" };
  assert.deepEqual(glossary(["Population [pop] falls", "  Life expectancy [le] 56 -> 47"], al), ["pop = bevolking", "le = levensverwachting"]);
  assert.deepEqual(glossary(["Population [persons] reaches its peak"], al, [{ name: "pop", title: "Population [persons]" }]), ["Population [persons] = bevolking"], "by title, as the chain writes it");
  assert.equal(sentenceCount("Eén. Twee is 7.06 miljard! Drie? Vier"), 4);
  assert.equal(sentenceCount(""), 0);
  const m = whyMessages("Waarom?", ["Population [pop] falls"], al, { "pop -> b -> pop": "geboorten" });
  assert.ok(m[0].content.includes("four to six sentences in Dutch") && m[0].content.includes("reinforcing or balancing"));
  assert.ok(m[1].content.includes("Names: pop = bevolking") && m[1].content.includes("Known loops: geboorten") && m[1].content.endsWith("Answer in Dutch."));
  assert.ok(toolMessages("Waarom?", ["x [le]"], al)[1].content.includes("le = levensverwachting"));
  const en = whyMessages("Why does the population fall after 2030?", ["Population [pop] falls"], al);
  assert.ok(en[0].content.includes("in English") && en[1].content.endsWith("Answer in English.") && !en[1].content.includes("bevolking"), "an English question gets an English story, without the Dutch names");
  // a short why-story is asked once more
  const outs = ["Kort.", "Een. Twee. Drie. Vier."];
  const eng = { loaded: true, modelId: "gemma-4-E4B-it-litert-lm", isWarm: () => true, async load() {}, async unload() {}, async complete() { return { text: outs.shift(), seconds: 0.1 }; } };
  const a = new Assistant({ engine: eng, gpuCheck: async () => ({ ok: true, f16: true }) });
  assert.equal((await a.why("Waarom?", ["a"], { size: "S" })).before, "Een. Twee. Drie. Vier.");
  // thinking along: reworded within the timebox, or nothing
  const ev = [{ kind: "peak", quantity: "Population", year: 2027 }];
  outs.push(JSON.stringify({ questions: ["Waarom daalt de bevolking na 2027?"] }));
  assert.deepEqual(await a.suggest(ev, { size: "S", ms: 500 }), ["Waarom daalt de bevolking na 2027?"]);
  outs.push(JSON.stringify({ questions: ["geen vraag"] }));
  assert.equal(await a.suggest(ev, { size: "S", ms: 500 }), null, "a reworded text that is no question is not used");
  let stopped = false;
  eng.complete = () => new Promise(() => {}); eng.stop = () => { stopped = true; };
  await assert.rejects(a.suggest(ev, { size: "S", ms: 30 }), /timebox/);
  assert.ok(stopped, "the timebox stops the language model");
  assert.equal(await new Assistant({ engine: { ...eng, loaded: false }, gpuCheck: async () => ({ ok: true }) }).suggest(ev, {}), null, "never loads a model for this");
}
// A size that does not fit in the GPU memory: the caller gets cause "gpu_memory" and falls back
// (size-gate.js); no reload of the same size after the device is lost while writing.
{
  const oom = { loaded: false, modelId: null, broken: false, isWarm: () => true, async unload() { this.loaded = false; },
    async load() { throw new Error("GPUOutOfMemoryError: Failed to allocate buffer of 6.1 GB"); } };
  const a1 = new Assistant({ engine: oom, gpuCheck: async () => ({ ok: true, f16: true }) });
  const room = { reserve: async () => ({ ok: true }), release: async () => {} }; // other assistants of this test hold the shared budget
  a1.budget = room;
  await assert.rejects(a1.ensure("M"), (e) => e.cause === "gpu_memory" && /does not fit in this computer's GPU memory/.test(e.message));
  a1.failLoad = "M";
  await assert.rejects(a1.ensure("M"), (e) => e.cause === "gpu_memory" && /simulated/.test(e.message));
  let loads = 0;
  const lost = { loaded: true, modelId: "gemma-4-12B-it-litert-lm", broken: false, isWarm: () => true, async unload() { this.loaded = false; }, async load() { loads++; },
    async complete() { throw new Error("Device was lost. This can happen due to insufficient memory or other GPU constraints."); } };
  const a2 = new Assistant({ engine: lost, gpuCheck: async () => ({ ok: true, f16: true }) });
  a2.budget = room;
  await assert.rejects(a2.why("Waarom?", ["a"], { size: "M" }), (e) => e.cause === "gpu_memory");
  assert.equal(loads, 0, "no reload of the size that ran out of memory");
}
// The part of WebLLM that makes answers in a fixed format stops after many different formats: the
// model loads again by itself, once, and the same request is asked again (regression test, 2026-12-24).
{
  let loads = 0, asked = 0, dead = true;
  const full = { loaded: true, modelId: "gemma-4-12B-it-litert-lm", broken: false, isWarm: () => true, async unload() { this.loaded = false; }, async load(id) { loads++; dead = false; this.loaded = true; this.modelId = id; },
    async complete() { asked++; if (dead) throw new Error("GrammarMatcherInitError: Failed to initialize the grammar matcher for response format `json_object`: Aborted(). Build with -sASSERTIONS for more info."); return { text: '{"recipe":"rfm","why":"x"}', seconds: 1 }; } };
  const a3 = new Assistant({ engine: full, gpuCheck: async () => ({ ok: true, f16: true }) }), why = [];
  a3.budget = { reserve: async () => ({ ok: true }), release: async () => {} };
  a3.onReloading = (x) => why.push(x);
  assert.equal((await a3.json([{ role: "user", content: "q" }], { type: "object" }, { size: "M" })).recipe, "rfm");
  assert.deepEqual([loads, asked, why.length], [1, 2, 1]);
  full.load = async () => { loads++; }; dead = true; // still broken after the reload: the caller goes on without a fixed format, no endless reloads
  await assert.rejects(a3.json([{ role: "user", content: "q" }], { type: "object" }, { size: "M" }), (e) => e.cause === "grammar");
  assert.equal(loads, 2);
}
// A conversation starts afresh at the same share of every context: of the 4096 tokens of XS and S
// as before (3200 * 0.6), of the 3072 of L sooner. And L counts its schema as part of the prompt.
{
  const sent = [], llm = { ...fake, loaded: false, modelId: null, warm: new Set(), contextTokens: 4096, async complete(msgs) { sent.push(msgs); return { text: JSON.stringify(inc.form.simple.examples[0].simple), seconds: 0.1, finishReason: "stop" }; } };
  const b = new Assistant({ engine: llm, gpuCheck: async () => ({ ok: true, f16: true, gpu: "fake" }), progress: () => {} });
  b.budget = { reserve: async () => ({ ok: true }), release: async () => {} };
  const askAgain = () => b.ask(q, { size: "XS", datasets: ds, modules: defs, validate });
  await askAgain();
  const keeps = async (context, chars) => { llm.contextTokens = context; b.conv.turns = [{ role: "user", content: `mark${"x".repeat(chars - 4)}` }]; sent.length = 0; await askAgain(); return sent[0].some((m) => String(m.content).startsWith("mark")); };
  assert.deepEqual([await keeps(4096, 5100), await keeps(4096, 5300)], [true, false], "4096: 1920 tokens, as before");
  assert.deepEqual([await keeps(3072, 3800), await keeps(3072, 4000)], [true, false], "3072: 1440 tokens");
  const sizes = async (form) => { llm.contextTokens = 1500; llm.schemaText = () => form; b.conv.turns = []; sent.length = 0; await askAgain(); return JSON.stringify(sent[0]).length; };
  const whole = await sizes(""), less = await sizes("x".repeat(1600));
  assert.ok(less < whole, `the prompt leaves room for the schema (${less} of ${whole})`);
}

console.log("assistant tests passed");
process.exit(0);
