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
// The notebook as a story (story.js, ADR-0039): the notation of figures, what is shown when a figure is missing,
// the checks of the file, changing blocks, and the exports.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cellsToSave, savedRun, parseRef, refsIn, valueOf, formatValue, storyLanguage, fillText, fillHTML, missingIn, checkStory, storyBlocks, viewOf, setView, addStoryBlock, editStoryBlock, deleteStoryBlock, scenarioFigures, MISSING, findQuestion, questionsOf, addQuestion, editQuestion, deleteQuestion, notesOf, setNote, calcRefusal } from "../story.js";
import { parseModel, checkModel, serializeModel } from "../model-file.js";
import { readText, editText, editableTexts } from "../model-edit.js";
import { mdToHTML } from "../markdown.js";
import { toHTML, toMarkdown } from "../notebook-export.js";

// ---- the notation
assert.deepEqual(parseRef("result.pct | year = 2050 | decimals 1 | unit %"), { step: "result", path: "pct", rows: [["year", "2050"]], scenario: "", choices: false, decimals: 1, percent: false, thousands: false, sign: false, unit: "%" });
for (const bad of ["result", "result.pct | year", "result.pct | decimals 9", "result.pct | alert(1)", "a b.c"]) assert.throws(() => parseRef(bad), /not/, bad);
assert.equal(refsIn("a {{x.y}} b {{z}} c { {").length, 2);
assert.ok(refsIn("{{z}}")[0].error);

// ---- the figures
const T = { "result.data": { schema: [{ name: "year" }, { name: "pct" }, { name: "share" }], rows: [[2027, 0, 0.5], [2050, 5.54321, 0.123], [2051, null, 1]], num_rows: 3 }, "one.data": { columns: ["n"], rows: [[17942.4]], num_rows: 1 }, "two.a": { columns: ["v"], rows: [["<b>"]] }, "two.b": { columns: ["v"], rows: [[2]] } };
const ctx = { tables: (s) => (s === "" ? T : s === "more" ? { "result.data": { columns: ["year", "pct"], rows: [[2050, -1.26]] } } : null) };
const f = (x) => fillText(`{{${x}}}`, ctx);
assert.equal(f("result.pct | year = 2050 | decimals 1 | unit %"), "5.5%");
assert.equal(f("result.data.pct | year = 2050 | decimals 1 | sign"), "+5.5");
assert.equal(f("result.pct | year = 2050 | scenario more | decimals 1"), "−1.3");
assert.equal(f("result.share | year = first | percent"), "50%");
assert.equal(f("result.share | year = last"), "1");
assert.equal(f("one.n | thousands | decimals 0 | unit people"), "17,942 people");
assert.equal(f("two.b.v"), "2");
assert.equal(formatValue(-0.01, { decimals: 1, sign: true }), "0.0");
// In the language of the story: a Dutch one writes 6,0% and 17.942.
assert.equal(formatValue(0.06, { decimals: 1, percent: true }, "nl"), "6,0%");
assert.equal(formatValue(17942.4, { decimals: 0, thousands: true, unit: "mensen" }, "nl"), "17.942 mensen");
assert.equal(storyLanguage({ notebook: { story: [{ type: "text", text: "Het aandeel van de mensen die niet werken is {{result.share}}." }] } }), "nl");
assert.equal(storyLanguage({ notebook: { story: [{ type: "text", text: "The share of the people is {{result.share}}." }] } }), "en");
assert.equal(storyLanguage({}), "en");
// Not there: the neutral mark and a reason, never another figure.
for (const [x, why] of [["result.pct", /3 rows/], ["result.pct | year = 1999", /no row/], ["result.pct | year = 2051", /no value/], ["result.nope | year = 2050", /no column nope/], ["gone.x", /step gone/], ["result.pct | year = 2050 | scenario other", /scenario other/]]) {
  assert.equal(f(x), MISSING, x);
  assert.match(missingIn(`{{${x}}}`, ctx)[0].why, why);
}
assert.equal(fillText("{{result.pct | year = 2050}}", { tables: () => null }), MISSING, "before a run");
assert.equal(valueOf(parseRef("result.pct | year = 2050"), ctx).value, 5.54321);

// ---- safe: everything of the file and of the data is escaped, nothing is run
const h = fillHTML("# <img src=x onerror=alert(1)>\n\n**{{two.a.v}}** {{result.pct | year = \"><script>}} \uE0009\uE001", ctx, mdToHTML);
assert.ok(!/<img|<script|<b>/.test(h), h);
assert.match(h, /<strong><span class="fig" title="two.a, v">&lt;b&gt;<\/span><\/strong>/);
assert.match(h, /class="fig none"/);

// ---- the file
const model = () => ({ qs_model: "1.0", id: "m", title: "M", version: 1, data: {}, scenarios: { more: { variants: [] } }, analyses: [], pipeline: { id: "p", steps: [{ id: "result", module: "data.sort", params: {} }, { id: "c", module: "viz.chart", params: {} }] } });
let m = model();
assert.deepEqual(checkStory(m), []);
assert.deepEqual(viewOf(m), { open: false, calculate: false, refresh: 0, dashboard: false, ask: false, hide: [] });
m.notebook = { view: { open: "yes", hide: ["pipeline", "log"] }, story: [{ type: "text", text: "Hi {{gone.x}} {{result.x | scenario none}} {{bad}}" }, { type: "video" }, { type: "chart", step: "result" }, "x", { type: "chart", step: "c" }] };
const probs = checkModel(m);
for (const re of [/open is true or false/, /does not know “log”/, /story 2 has type “video”/, /story 3 shows step 'result', which draws no chart/, /story 4 is not a block/, /names step 'gone'/, /names scenario 'none'/, /\{\{bad\}\} cannot be read/]) assert.ok(probs.some((p) => re.test(p)), `${re} in ${probs.join("; ")}`);
assert.deepEqual(storyBlocks(m).map((b) => b.n), [1, 5], "wrong blocks are left out, the others keep their number");
assert.deepEqual(viewOf(m), { open: false, calculate: false, refresh: 0, dashboard: false, ask: false, hide: ["pipeline"] });
for (const wrong of [{ view: 3, story: "x" }, { view: { hide: "run" }, story: { a: 1 } }]) { m.notebook = wrong; assert.equal(checkModel(m).length, 2); assert.deepEqual(storyBlocks(m), []); }
// Opening and saving keeps it, with unknown fields.
m = model(); m.notebook = { cells: [], view: { open: true, later: 1 }, story: [{ type: "text", text: "a", colour: "x" }] };
assert.deepEqual(parseModel(serializeModel(m)).model.notebook, m.notebook);

// ---- changing it
m = model();
assert.deepEqual(addStoryBlock(m, { text: "# Title" }), { n: 1, blocks: 1, type: "text", starts_with: "# Title" });
assert.equal(addStoryBlock(m, { step: "c", scenarios: true }).n, 2);
assert.equal(addStoryBlock(m, { after: 0, text: "first" }).n, 1);
assert.throws(() => addStoryBlock(m, { step: "result" }), /draws no chart/);
assert.throws(() => addStoryBlock(m, { text: " " }), /without text/);
assert.throws(() => addStoryBlock(m, { text: "x", after: 9 }), /from 0 to 3/);
assert.equal(editStoryBlock(m, 1, { to: 3 }).n, 3);
assert.deepEqual(m.notebook.story.map((b) => b.text ?? b.step), ["# Title", "c", "first"]);
editStoryBlock(m, 2, { scenarios: false });
assert.deepEqual(m.notebook.story[1], { type: "chart", step: "c" });
assert.throws(() => editStoryBlock(m, 9, { text: "x" }), /no story block 9/);
assert.equal(readText(m, "story.1.text"), "# Title");
editText(m, "story.1.text", "# New");
assert.equal(m.notebook.story[0].text, "# New");
assert.throws(() => editText(m, "story.2.text", "x"), /no text 2/);
assert.ok(editableTexts(m).some((x) => x.path === "story.1.text"));
assert.deepEqual(setView(m, { open: true, hide: ["run"] }), { open: true, calculate: false, refresh: 0, dashboard: false, ask: false, hide: ["run"] });
assert.throws(() => setView(m, { hide: ["log"] }), /not log/);
assert.deepEqual([setView(m, { ask: true }).ask, m.notebook.view.ask, setView(m, { ask: false }).ask, "ask" in m.notebook.view], [true, true, false, false], "the question field on the dashboard");
setView(m, { open: false, hide: [] });
assert.equal(m.notebook.view, undefined);
for (let i = 0; i < 3; i++) deleteStoryBlock(m, 1);
assert.equal(m.notebook.story, undefined);

// ---- a run keeps the tables its scenarios are read from
m = model(); addStoryBlock(m, { text: "{{result.pct | year = 2050 | scenario more}} {{result.pct | year = 2050}}" });
assert.deepEqual(Object.keys(scenarioFigures(m, "more", T)), ["result.data"]);
assert.deepEqual(scenarioFigures(m, "other", T), {});

// ---- the exports: the story first, notes with their figures, files without a story as before
const cells = [{ n: 1, kind: "text", text: "It is {{result.pct | year = 2050 | decimals 1}} <now>" }], fill = (t) => fillText(t, ctx);
const story = [{ md: "# T\n\n5.5%", html: "<h1>T</h1><p>5.5%</p>" }, { chart: "c", cell: { charts: [{ step: "c", x: "year", cols: ["pct"], rows: [[2050, 5]], labels: [] }] }, pictures: [{ title: "P<", size: "full", svg: "<svg></svg>" }] }];
const html = toHTML(cells, { title: "M", story, fill, pictures: {} });
assert.ok(html.indexOf("<h1>T</h1>") < html.indexOf("Runs and answers") && html.includes("It is 5.5 &lt;now&gt;") && html.includes("P&lt;"));
const md = toMarkdown(cells, { title: "M", story, fill });
assert.ok(md.includes("| 2050 | 5 |") && md.includes("It is 5.5 <now>"));
assert.ok(!toHTML(cells, { title: "M" }).includes("class=\"story\""));

// ---- the example: every figure names a step and a scenario of the model
const work = parseModel(readFileSync(new URL("../../../models/institutes/cbs-work-in-2050.qs", import.meta.url), "utf8")).model;
assert.deepEqual(checkModel(work), []);
assert.ok(storyBlocks(work).length >= 8 && viewOf(work).open);

// ---- questions and explanations of the maker
assert.equal(findQuestion(work, "  is this a FORECAST ").n, 4);
assert.equal(findQuestion(work, "Is this"), null);
const w = structuredClone(work);
assert.equal(addQuestion(w, { question: "New <one>?", answer: "{{result.extra_work_needed_pct | year = 2050}}" }).n, 5);
assert.throws(() => addQuestion(w, { question: "new one", answer: "x" }), /there already/);
assert.throws(() => addQuestion(w, { question: "x", answer: " " }), /needs its question/);
assert.equal(editQuestion(w, 5, { to: 1 }).n, 1);
editText(w, "question.1.answer", "Other"); assert.equal(questionsOf(w)[0].answer, "Other");
deleteQuestion(w, 1); assert.deepEqual(questionsOf(w), questionsOf(work));
setNote(w, "ages", "All ages"); assert.equal(notesOf(w).ages, "All ages");
setNote(w, "ages", ""); assert.deepEqual(notesOf(w), notesOf(work));
assert.throws(() => setNote(w, "nope", "x"), /no step/);
w.notebook.questions.push({ question: "no answer" }); w.notebook.story.find((b) => b.type === "calculation").notes.gone = "x";
assert.equal(checkModel(w).filter((e) => /left out/.test(e)).length, 2);
assert.equal(questionsOf(w).length, 4);

// ---- calculating when the story opens: read from the model itself, never from what it says
assert.equal(calcRefusal(work), null);
const no = (change, re) => { const x = structuredClone(work); change(x); assert.match(calcRefusal(x) ?? "allowed", re); assert.throws(() => setView(x, { calculate: true }), /cannot calculate/); assert.ok(checkModel(x).some((e) => /calculate does nothing/.test(e))); };
no((x) => x.pipeline.steps.push({ id: "free", module: "code.python", version: "1.0.0", params: { code: "1", approved: true } }), /free.*code\.python/);
no((x) => x.pipeline.steps.push({ id: "q", module: "data.sql", version: "1.0.0", inputs: { data: "result.data" }, params: {} }), /data\.sql/);
no((x) => { x.pipeline.steps[0].module = "my.module"; x.notebook.view.safe = true; x.safe = true; x.provenance.trusted = true; }, /my\.module/);
no((x) => { x.data.population.source = "https://example.org/x.csv"; }, /population/);
no((x) => { x.pipeline.steps[0].params.path = "https://example.org/x.csv"; }, /path/);
// A story with a map reads its sources by itself, with SQL, once the reader allowed every host.
{
  const x = structuredClone(work), url = "https://maps.example.org/zones.csv", yes = () => true;
  x.data.zones = { source: url }; x.pipeline.steps.push({ id: "zones_in", module: "io.csv_source", version: "1.0.1", params: { data: "zones" } }, { id: "q", module: "data.sql", version: "1.0.0", inputs: { data: "zones_in.data" }, params: { query: "SELECT 1 AS one" } });
  assert.match(calcRefusal(x, yes), /io\.csv_source/, "without a map nothing changes");
  x.notebook.story.push({ type: "map" });
  assert.equal(calcRefusal(x, yes), null); assert.match(calcRefusal(x, (u) => u !== url), /not allowed in this browser/); assert.match(calcRefusal(x), /io\.csv_source/, "on another website it waits");
  const but = (change, re) => { const y = structuredClone(x); change(y); assert.match(calcRefusal(y, yes) ?? "allowed", re); };
  but((y) => { y.data.zones.source = "http://maps.example.org/zones.csv"; }, /https/);
  but((y) => { y.data.zones.source = "data/zones.csv"; }, /https/);
  but((y) => { y.pipeline.steps.at(-2).params.path = url; }, /io\.csv_source/);
  but((y) => { y.pipeline.steps.at(-1).params.file = url; }, /data\.sql/);
  but((y) => y.pipeline.steps.push({ id: "free", module: "code.python", version: "1.0.0", params: { code: "1" } }), /code\.python/);
}
// ---- a run saved with the model
{
  const steps = [{ id: "a", module: "data.sql", params: { q: 1 } }], data = { t: { embedded: { columns: ["x"], rows: [[1]] }, columns: [{ name: "x" }] } };
  const run = (n, extra = {}) => ({ n, kind: "run", pipeline: "model", at: "15:50", errors: null, fingerprint: `f${n}`, wf: JSON.stringify({ steps }), tables: { "a.data": { columns: ["x"], rows: [[7]], num_rows: 1 }, "a.long": { columns: ["x"], rows: [[1]], num_rows: 900 } }, ...extra });
  const ask = (n) => ({ n, kind: "ask", question: "?" });
  const save = (cells, current) => { const m = { data: structuredClone(data), notebook: {} }; m.notebook.cells = cellsToSave(cells, m, current); return m; };
  const r = run(1), m = save([ask(2), r], r), shown = savedRun(m, m.notebook.cells, steps);
  assert.equal(shown.cell.n, 1);
  assert.equal(fillText("{{a.x}}", { tables: () => shown.res.tables }), "7");
  assert.deepEqual(Object.keys(shown.res.tables), ["a.data"], "a table that was cut off gives no figure");
  m.data.t.columns = []; m.data.t.fingerprint = "learned";
  assert.ok(savedRun(m, m.notebook.cells, steps), "what the app learned about the data is no change");
  assert.equal(savedRun(m, m.notebook.cells, [{ ...steps[0], params: { q: 2 } }]), null, "another pipeline");
  assert.equal(savedRun(m, [run(3, { errors: ["x"] }), ...m.notebook.cells], steps), null, "a newer run that failed");
  assert.equal(savedRun(m, [run(3), ...m.notebook.cells], steps), null, "a newer run that is not in the file");
  m.data.t.embedded.rows[0][0] = 2;
  assert.equal(savedRun(m, m.notebook.cells, steps), null, "other data");
  const stale = save([r], null);
  assert.equal(savedRun(stale, stale.notebook.cells, steps), null, "saved after a change, without a new run");
  const old = { data, notebook: { cells: [r] } };
  assert.ok(savedRun(old, old.notebook.cells, steps), "a file from before the mark: the steps decide");
  const many = cellsToSave([...Array.from({ length: 30 }, (_, i) => ask(40 - i)), r], { data }, r);
  assert.ok(many.length === 20 && many.at(-1).n === 1, "the run always goes along");
}
no((x) => { x.pipeline.refs = { a: { url: "https://example.org" } }; }, /addresses/);
no((x) => { Object.values(x.variants)[0].steps = [{ id: "free", module: "code.python" }]; }, /variant/);
no((x) => { x.data.live = { source: "https://example.org/x.csv" }; x.variants.v = { of: "live", changes: [] }; }, /variant 'v'/);
no((x) => { Object.values(x.scenarios)[0].params = { result: { expr: "1" } }; }, /scenario/);
console.log("story: notation, missing figures, escaping, checks, editing and exports ok");
