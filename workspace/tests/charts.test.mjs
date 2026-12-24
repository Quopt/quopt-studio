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
// node app/workspace/tests/charts.test.mjs — the chart types of charts.js (owner,
// 2026-12-20): every type draws an SVG with a text line, no NaN, every mark has a
// <title> for hover, and the columns a type reads travel with a notebook cell.
import assert from "node:assert/strict";
import * as C from "../charts.js";

const xsN = [2000, 2001, 2002, 2003, 2004], xsT = ["0-9", "10-19", "20-29", "30-39", "40-49"];
const cols = { a: [1, 3, 2, 5, 4], b: [2, 2, 3, 1, 2], c: [-1, 2, -3, 4, 1], a_p5: [0, 1, 1, 3, 2], a_p95: [2, 5, 4, 8, 7], a_p25: [0.5, 2, 1.5, 4, 3], a_p75: [1.5, 4, 3, 6, 5], lo: [1, 2, 0, 3, 1], hi: [4, 6, 5, 7, 3] };
const opts = (xs, shown, params = {}) => ({ xs, series: shown.map((n) => ({ name: n, title: n.toUpperCase(), ys: cols[n] })), params, col: (n) => cols[n] ?? [], has: (n) => n in cols });
const CASES = {
  lines: [xsN, ["a", "b"], { y2: ["b"] }], stacked_area: [xsN, ["a", "b"]], band: [xsN, ["a"]], bubble: [xsN, ["a"], { size: "b" }],
  column: [xsT, ["a", "b"]], stacked_bar: [xsT, ["a", "c"]], combo: [xsT, ["a", "b"], { bars: ["a"], y2: ["b"] }], floating_bar: [xsT, [], { low: "lo", high: "hi" }],
  pyramid: [xsT, ["a", "b"]], waterfall: [xsT, ["c"]], pictogram: [xsT, ["a", "b", "hi"]], heatmap: [xsT, ["a", "b", "c"]], radar: [xsT, ["a", "b"]], pie: [xsT, ["a"]], doughnut: [xsT, ["a"]], polar: [xsT, ["a"]],
};
for (const t of C.TYPES.filter((x) => !C.SMALL.has(x))) assert.ok(CASES[t], `a test case for ${t}`);
for (const [type, [xs, shown, params]] of Object.entries(CASES)) {
  const r = C.render(type, opts(xs, shown, params));
  assert.match(r.svg, /^<svg viewBox="0 0 \d+ \d+" class="minisvg combosvg/, `${type}: an svg`);
  assert.ok(!/NaN|undefined|Infinity/.test(r.svg), `${type}: no NaN in the svg`);
  assert.ok(r.text.length > 30 && !/NaN|undefined/.test(r.text), `${type}: a text line (${r.text})`);
  assert.ok((r.svg.match(/<title>/g) ?? []).length >= 3, `${type}: marks have a title for hover`);
  assert.ok(r.legend.includes("chlegend"), `${type}: a legend`);
}
// what the text says
assert.match(C.render("band", opts(xsN, ["a"])).text, /band from 2 to 7 \(a_p5 to a_p95\) and 1 narrower band/);
assert.match(C.render("waterfall", opts(xsT, ["c"])).text, /3 up and 2 down, total 3/);
assert.match(C.render("pie", opts(xsT, ["a"])).text, /total 15: 0-9 7 %/);
assert.match(C.render("stacked_bar", opts(xsT, ["a", "b"])).text, /largest total is 6 in 30-39/);
assert.match(C.render("heatmap", opts(xsT, ["a", "c"])).text, /red below zero and blue above/);
assert.match(C.render("pyramid", opts(xsT, ["a", "b"])).text, /A on the left and B on the right/);
// a pie with many parts groups the smallest and advises bars
const many = { xs: [..."abcdefghijk"], series: [{ name: "v", title: "V", ys: [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1] }] };
const pr = C.render("pie", many);
assert.match(pr.text, /other \(4\)/); assert.match(pr.text, /a bar chart reads better/);
// missing options say what is needed
assert.match(C.render("bubble", opts(xsN, ["a"])).text, /needs size/);
assert.match(C.render("floating_bar", opts(xsT, [])).text, /needs low and high/);
// the columns a cell must keep
assert.deepEqual(C.auxColumns("band", {}, [...Object.keys(cols), "a_p50"], ["a_p50"]).sort(), ["a_p25", "a_p5", "a_p75", "a_p95"]);
assert.deepEqual(C.auxColumns("bubble", { size: "b" }, Object.keys(cols), ["a"]), ["b"]);
assert.deepEqual(C.auxColumns("combo", { y2: ["c"], bars: ["a"] }, Object.keys(cols), ["a", "b"]), ["c"]);
assert.deepEqual(C.columnsFor("pyramid", ["a", "b", "c"], []), ["a", "b"]);
assert.deepEqual(C.columnsFor("pie", ["a", "b"], []), ["a"]);
// a stepped line
assert.equal(C.linePath([0, 1, 2], [1, 2, null], (v) => v * 10, (v) => v, true), "M0.0,1.0H10.0V2.0");
assert.deepEqual(C.ticks(0, 7), [0, 2, 4, 6]);
// dates along the bottom (owner, 2026-12-23): whole dates, months, weeks; not codes that look like one
const days = ["2025-01-01", "2025-06-15", "2025-12-31"];
assert.equal(C.dateAxis(days).nums.length, 3); assert.ok(C.dateAxis(["2025-01", "2025-02"])); assert.ok(C.dateAxis(["2025-W05", "2025-W06"]));
assert.equal(C.dateAxis(["0-9", "10-19"]), null); assert.equal(C.dateAxis(["North", "2025-01-01"]), null);
const dated = C.render("lines", { ...opts(days, ["a", "b"]), xs: days });
assert.ok(!/NaN|undefined/.test(dated.svg + dated.text));
// a run with scenarios (owner, 2026-12-24): over time lines, as before; age groups keep a chart of names
const run = (type, xs, d = 0) => ({ type, cols: ["a"], rows: xs.map((x, i) => [x, cols.a[i] + d]) });
for (const type of ["line", "lines", "bar", "column"]) assert.equal(C.scenarioView(run(type, xsN), [run(type, xsN, 1).rows]), "lines", `${type} over years: lines`);
assert.equal(C.scenarioView(run("line", ["2020", "2021"]), [run("line", ["2020", "2021"], 1).rows]), "lines"); // years written as text
assert.equal(C.scenarioView(run("line", days), [run("line", days, 1).rows]), "lines");
assert.equal(C.scenarioView(run("column", xsT), [run("column", xsT).rows, run("column", xsT, 1).rows]), "columns");
assert.equal(C.scenarioView(run("bar", xsT), [run("bar", xsT, 1).rows]), "columns");
assert.equal(C.scenarioView(run("column", xsT), [run("column", xsT).rows]), "own"); // the scenarios change nothing here
assert.equal(C.scenarioView(run("pyramid", xsT), [run("pyramid", xsT, 1).rows]), "own");
// an own colour, a legend that is off
assert.equal(C.colourMap([{ name: "a", colour: "pink" }]).size, 1);
assert.equal(C.render("lines", opts(xsN, ["a", "b"], { legend: "hide" })).legend, "");
for (let i = 0; i < 8; i++) assert.ok(C.EXPORT_CSS.includes(`.ln.ks${i}{`), "own colours of small charts in an exported file");
console.log(`charts: ${Object.keys(CASES).length} combined chart types draw an svg, a text line, a legend and hover titles`);
