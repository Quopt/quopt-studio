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
// The time bar of the notebook (ADR-0041): its moments, the chosen moment in a text, charts per moment.
//   node app/workspace/tests/time.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../time.js";
import * as C from "../charts.js";
import { fillText, missingIn, checkStory } from "../story.js";
import { parseModel, checkModel, serializeModel } from "../model-file.js";

const model = () => ({ pipeline: { steps: [{ id: "r", module: "data.compute", params: {} }, { id: "c", module: "viz.chart", params: { x: "year", title: "Chart" } }, { id: "d", module: "viz.chart", params: { x: "age", moment: "year" } }] }, notebook: {} });
const tables = { "r.data": { columns: ["year", "y"], rows: [[2030, 3], [2027, 1], [2027, null], [null, 9], [2028, 2]] }, "c.series": { schema: [{ name: "year" }, { name: "y" }], rows: [[2027, 1], [2028, 2]] }, "d.series": { columns: ["age", "year"], rows: [["a", 2027], ["b", 2027], ["a", 2028]] } };
// ---- set, checked, ignored when wrong
const m = model();
assert.equal(T.timeOf(m), null); assert.deepEqual(T.checkTime(m), []);
assert.deepEqual(T.setTime(m, { step: "r", column: "year", label: " Year ", start: "2028" }), { step: "r", column: "year", label: "Year", start: 2028 });
assert.deepEqual(T.timeOf(m), { step: "r", column: "year", label: "Year", start: 2028 });
T.setTime(m, { start: "", label: "" }); assert.deepEqual(m.notebook.time, { step: "r", column: "year" }); assert.equal(T.timeOf(m).label, "year");
assert.throws(() => T.setTime(m, { step: "zz" }), /not in the pipeline/); assert.throws(() => T.setTime(model(), {}), /needs step and column/);
for (const bad of [[], "x", { step: "r" }, { step: "zz", column: "year" }, { step: "r", column: "year", label: 3 }, { step: "r", column: "year", start: {} }]) { const x = { ...model(), notebook: { time: bad } }; assert.equal(T.timeOf(x), null); assert.match(T.checkTime(x)[0], /it is ignored/); }
// ---- the moments
const t = T.timeOf(m);
assert.deepEqual(T.moments(tables, t), [2027, 2028, 2030]); assert.deepEqual(T.moments(null, t), []); assert.deepEqual(T.moments(tables, { step: "r", column: "no" }), []);
assert.deepEqual(T.moments({ "r.data": { columns: ["year"], rows: [[1], [1]] } }, t), []);
assert.equal(T.findMoment([2027, 2028], "2028"), 1); assert.equal(T.findMoment(["2025-01", "2025-02"], "Feb 2025"), 1); assert.equal(T.findMoment([1], null), -1);
assert.equal(T.momentText("2025-02"), "Feb 2025"); assert.equal(T.momentText(2025), "2025");
assert.deepEqual(T.timeTargets(m, tables).map((x) => `${x.step}.${x.column}`), ["c.year", "d.year"]);
T.deleteTime(m); assert.throws(() => T.deleteTime(m), /no time bar/);
// ---- year = chosen
const ctx = { tables: () => tables, chosen: (c) => (c === "year" ? 2028 : null) };
assert.equal(fillText("{{r.y | year = chosen}} in {{r.year | year = chosen}}", ctx), "2 in 2028");
assert.match(missingIn("{{r.y | year = chosen}}", { tables: () => tables })[0].why, /no time bar over year/);
assert.match(checkStory({ ...model(), notebook: { story: [{ type: "text", text: "{{r.y | year = chosen}}" }] } })[0], /no time bar over that column/);
// ---- a chart of one moment
const year = [2027, 2027, 2050, 2050], ys = { men: [4, 2, 3, 5], women: [4, 1, 3, 6], year };
const opt = (at, params = {}) => ({ xs: ["0-75", "75+", "0-75", "75+"], series: ["men", "women"].map((n) => ({ name: n, title: n, ys: ys[n] })), params: { moment: "year", ...params }, col: (n) => ys[n], has: (n) => n in ys, at });
const last = C.render("pyramid", opt(null, { outline: "first", colours: [{ name: "75+", colour: "purple" }] }));
assert.equal(last.moment, "2050"); assert.deepEqual(last.series[0].ys, [3, 5]); assert.match(last.text, /^In 2050: A pyramid of 2 groups.*outline shows 2027/);
assert.equal((last.svg.match(/class="outl"/g) ?? []).length, 2); assert.equal((last.svg.match(/bm kf3/g) ?? []).length, 2);
const first = C.render("pyramid", opt("2027", { outline: "first" }));
assert.deepEqual(first.xs, ["0-75", "75+"]); assert.ok(!first.svg.includes("outl"));
const wide = (s) => Number(/width="([\d.]+)"/.exec(s.svg)[1]);
assert.ok(Math.abs(wide(first) / wide(last) - 4 / 3) < 0.01, "the axis is the same for every moment");
assert.deepEqual(C.render("column", opt(2027)).series[1].ys, [4, 1]);
assert.deepEqual(C.auxColumns("pyramid", { moment: "year" }, ["age", "men", "women", "year"], ["men", "women"]), ["year"]);
assert.deepEqual(C.auxColumns("pictogram", { moment: "year" }, ["year", "a"], ["a"]), []);
assert.equal(C.scenarioView({ type: "pyramid", params: { moment: "year" }, cols: ["men"], rows: [[1, 2]] }, [[[1, 3]]]), "own");
// ---- little figures add up to the whole
const crowd = (vals, xs = [1], moment) => C.render("pictogram", { xs, series: vals.map((v, i) => ({ name: `s${i}`, title: `S${i}`, ys: [v].flat() })), params: moment ? { moment: "year" } : {}, at: moment }), count = (r) => (r.svg.match(/<path/g) ?? []).length;
assert.equal(count(crowd([54.6, 35.2, 10.2])), 100); assert.match(crowd([54.6, 35.2, 10.2]).text, /S0 55, S1 35, S2 10/); assert.equal(count(crowd([33.33, 33.33, 33.34])), 100);
assert.match(crowd([17000, 1000]).text, /180 little figures, each for 100/); assert.match(crowd([0]).text, /no values/); assert.match(crowd([[1, 50], [2, 50]], [2027, 2050], "2027").text, /^In 2027: /);
// ---- the line at the chosen moment
const line = (mark, xs = [2027, 2050]) => C.render("lines", { xs, series: [{ name: "a", title: "A", ys: [1, 2] }], mark }).svg;
assert.ok(line(2030).includes("tmark") && !line(null).includes("tmark") && !line(1990).includes("tmark") && line("2025-02", ["2025-01", "2025-03"]).includes("tmark"));
// ---- the example, through save and open
const work = parseModel(readFileSync(new URL("../../../models/institutes/cbs-work-in-2050.qs", import.meta.url), "utf8")).model;
assert.deepEqual(checkModel(work), []); assert.equal(T.timeOf(work).start, 2027); assert.deepEqual(parseModel(serializeModel(work)).model.notebook.time, work.notebook.time);
console.log("time: the bar, the chosen moment in texts, charts per moment and little figures ok");
