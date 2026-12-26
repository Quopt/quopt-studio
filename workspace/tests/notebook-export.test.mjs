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
// Notebook export to Markdown and HTML. Run: node app/workspace/tests/notebook-export.test.mjs
import assert from "node:assert/strict";
import { toMarkdown, toHTML } from "../notebook-export.js";

// The first cell is saved in the fields of before A6c (voor, met_cijfers): it must still export.
const cells = [
  { n: 2, kind: "run", pipeline: "analysis", title: "Income per province", at: "16:30", seconds: 1.25, fingerprint: "sha256:abcdef0123456789abcdef0123",
    question: "Gemiddeld inkomen per provincie", answer: { kind: "met_cijfers", voor: "Utrecht is hoogst, 65.1.", na: "", bad: ["99"] },
    tables: { "stats.table": { columns: ["regio_naam", "mean"], rows: [["Utrecht", 65.1], ["Groningen", 48.4], ["A|B", null]], num_rows: 3 } }, charts: [], runbook: [] },
  { n: 1, kind: "run", pipeline: "model", title: "World3 <standard>", at: "16:20", seconds: 2.9, tables: {},
    charts: [{ step: "charts", title: "Main variables", x: "time", cols: ["pop", "le"], rows: [[1900, 1.65e9, 28], [1950, 2.5e9, 40], [2000, 6e9, 60]], labels: [["pop", "Population"]] }],
    runbook: [{ step: "s", label: "Sector", what: "output", sample: { columns: ["a"], rows: [[1]], num_rows: 10 } }] },
  { n: 0, kind: "run", pipeline: "model", title: "Broken", at: "16:10", seconds: 0.1, errors: ["step 'x': boom"], tables: {}, charts: [], runbook: [] },
];
const meta = { title: "Test notebook", model: "Test", version: 3, at: "2026-12-17 16:40" };

const md = toMarkdown(cells, meta);
assert.ok(md.startsWith("# Test notebook\n"));
assert.ok(md.indexOf("World3") < md.indexOf("Income per province"), "oldest first");
assert.ok(md.includes("| regio_naam | mean |"));
assert.ok(md.includes("| Utrecht | 65.1 |"));
assert.ok(md.includes("A\\|B"), "pipes in cells are escaped");
assert.ok(md.includes("> ✦ Gemiddeld inkomen per provincie"));
assert.ok(md.includes("⚠ Not in the result or the pipeline: 99."));
assert.ok(md.includes("❌ step 'x': boom"));
assert.ok(md.includes("*Chart: Main variables* (Population, le against time"));
assert.ok(md.includes("| time | Population | le |") && md.includes("Original names: Population is pop."), "readable names over the columns of a chart, the own names under it");
assert.ok(toMarkdown(cells, { ...meta, names: () => ({ time: "Year", le: "Life expectancy", pop: "People" }) }).includes("| Year | Population | Life expectancy |"), "the names of the model after the labels of the step");
assert.ok(md.includes("*After Sector* · 10 rows"));

const html = toHTML(cells, meta);
assert.ok(html.startsWith("<!DOCTYPE html>"));
assert.ok(!/<script/i.test(html), "no scripts");
assert.ok(html.includes("World3 &lt;standard&gt;"), "escaped");
assert.equal((html.match(/<svg /g) ?? []).length, 2, "one chart per variable");
{ // the pictures the page drew take the place of the plain lines; titles, notes and sources are escaped
  const n = cells.find((c) => c.charts?.length).n;
  const h = toHTML(cells, { ...meta, pictures: { [n]: [{ title: "Map <b>", size: "full", legend: '<div class="maplegend">L</div>', svg: '<svg class="mapsvg"></svg>', note: "a < b", source: "Source: X" }, { title: "T", size: '"><i>', svg: "<svg></svg>" }] } });
  assert.equal((h.match(/<figure /g) ?? []).length, 2);
  assert.ok(h.includes('<figure class="p-full"><figcaption>Map &lt;b&gt;</figcaption><div class="maplegend">L</div><svg class="mapsvg">'), "legend and drawing under the title");
  assert.ok(h.includes("a &lt; b") && h.includes("Source: X") && h.includes('class="p-medium"'), "notes, source and an unknown size");
}
assert.ok(html.includes("pop · Population"));
assert.ok(html.includes('<td class="r">65.1</td>'));
assert.ok(html.includes("step &#39;x&#39;: boom"));
{ // a sentence that was left out: every export says so, none has what was in it (owner, 2026-12-24)
  const { cellToKeep, LEFT_OUT, logWithoutRefused } = await import("../number-check.js");
  const ask = (answer) => ({ n: 5, kind: "ask", question: "How heavy are they?", answer: { kind: "agent", before: "The Gentoo is the heaviest.", after: "", bad: [], ...answer } });
  const old = ask({ left_out: ["It weighs 9999 g."] }), kept = cellToKeep(old);
  for (const c of [old, kept]) for (const out of [toMarkdown([c], meta), toHTML([c], meta)]) { assert.ok(out.includes(LEFT_OUT)); assert.ok(!out.includes("9999")); }
  assert.deepEqual(kept.answer.left_out, { count: 1, why: LEFT_OUT });
  assert.equal(cellToKeep(kept), kept, "once is enough");
  assert.ok(!JSON.stringify(cellToKeep(ask({ left_out: { count: 1, why: LEFT_OUT, text: "9999" } }))).includes("9999"));
  const plain = ask({});
  assert.equal(cellToKeep(plain), plain);
  assert.ok(!toMarkdown([plain], meta).includes(LEFT_OUT) && !toHTML([plain], meta).includes(LEFT_OUT));
  assert.equal(logWithoutRefused("tool loop: 1 tool call(s) (read_result); told that these numbers are not in the results: 9999; numbers not in the facts: 9999, 8.5; left out with their sentence: 9999"),
    "tool loop: 1 tool call(s) (read_result); told that these numbers are not in the results; numbers not in the facts; left out with their sentence");
}
console.log("notebook export tests passed");

// Scenarios against the base (ADR-0032).
{
  const { scenarioTable } = await import("../notebook-export.js");
  const c = { n: 5, kind: "run", pipeline: "model", title: "W", at: "21:00", tables: {}, runbook: [],
    charts: [{ step: "charts", title: "", x: "time", cols: ["pop", "le"], rows: [[1900, 100, 30], [2100, 200, 40]], labels: [] }],
    scenarios: [{ name: "hi", title: "high", variants: ["v1"], charts: [{ step: "charts", rows: [[1900, 100, 30], [2100, 250, 40]] }] }] };
  const t = scenarioTable(c);
  assert.deepEqual(t.columns, ["variable", "scenario", "at", "base", "value", "difference %"]);
  assert.deepEqual(t.rows, [["pop", "high", 2100, 200, 250, 25], ["le", "high", 2100, 40, 40, 0]]);
  assert.match(toMarkdown([c]), /Scenarios compared with the base\* \(high: v1\)/);
  assert.match(toHTML([c]), /Scenarios compared with the base/);
  console.log("scenario table ok");
}

// The report of a Build report step (A17): sections by template, items, no scripts.
{
  const { toReport, toReportMarkdown, reportSections } = await import("../notebook-export.js");
  const spec = { title: "Income & age", question: "Do older people earn more?", conclusions: "Yes, a little.", caveats: "A <small> sample.", template: "research" };
  const meta = { model: "Survey", version: 2, at: "2026-12-18 12:00", fingerprint: "sha256:0123456789abcdef0123456789",
    sources: [{ name: "survey", title: "Survey 2024", source: "https://example.org/s.csv", licence: "CC BY 4.0", attribution: "Source: Example" }],
    steps: [{ label: "src", title: "Read CSV" }, { label: "ols", title: "Linear regression" }] };
  const parts = [{ caption: "Coefficients", table: { columns: ["term", "B"], rows: [["age", 8.1], ["(constant)", 1200]], num_rows: 2 } },
    { caption: "Income per region", svg: '<svg class="minisvg"><path class="ln" d="M0,0L1,1"/></svg>', text: "Box plot. 80 values." },
    { caption: "Missing", error: "No result 'x' yet: run the pipeline first." }];
  assert.deepEqual(reportSections(spec, meta).map((s) => s.title), ["Question", "Data", "Method", "Results", "Conclusions", "Caveats", "How to reproduce"]);
  assert.deepEqual(reportSections({ ...spec, template: "plain" }, meta).map((s) => s.title), ["Introduction", "Results", "Conclusions"]);
  const html = toReport(spec, parts, meta);
  assert.match(html, /<title>Income &amp; age<\/title>/);
  assert.match(html, /Survey 2024 \(https:\/\/example.org\/s.csv\)\. Licence: CC BY 4\.0\. Source: Example/);
  assert.match(html, /<li>ols: Linear regression<\/li>/);
  assert.match(html, /<b>1\.<\/b> Coefficients<\/figcaption>.*<td class="r">8\.1<\/td>/s);
  assert.match(html, /Box plot\. 80 values\.<\/p><svg class="minisvg">/);
  assert.match(html, /A &lt;small&gt; sample\./);
  assert.match(html, /Result fingerprint sha256:0123456789abcdef/);
  assert.ok(!/<script/i.test(html), "no scripts in a report");
  const md = toReportMarkdown(spec, parts, meta);
  assert.match(md, /^# Income & age/);
  assert.match(md, /## Results\n\n\*\*1\. Coefficients\*\*\n\n\| term \| B \|\n\| --- \| --- \|\n\| age \| 8\.1 \|/);
  assert.match(md, /> No result 'x' yet/);
  // the legend of a chart with several series, before the chart (owner, 2026-12-22)
  const withLegend = [{ caption: "Lines", text: "Two lines.", legend: '<div class="chlegend"><span class="lg">a</span></div>', svg: "<svg></svg>" }];
  const { toPublication } = await import("../notebook-export.js");
  for (const f of [toReport, toPublication]) assert.match(f(spec, withLegend, meta), /<div class="chlegend"><span class="lg">a<\/span><\/div><svg>/);
  // which run the figures are from (owner, 2026-12-26)
  const ran = { ...meta, run: "The figures are from the base run, without a scenario." };
  assert.match(toReport(spec, parts, ran), /Results<\/h2><p>The figures are from the base run/);
  assert.match(toReportMarkdown(spec, parts, ran), /## Results\n\nThe figures are from the base run[^\n]*\n\n\*\*1\./);
  console.log("report ok");
}
