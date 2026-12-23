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
// A charted variable as facts from the run (chart-facts.js): the assistant's
// answer to "Why does <chart> change like this?" in a model without a
// why-analysis, such as the walk-in clinic (discrete event). Run:
// node app/workspace/tests/chart-facts.test.mjs
import assert from "node:assert/strict";
import { seriesShape, seriesFacts, categoryFacts, pointFacts, distributionFacts, seriesPeriods, sourceSeriesFacts, yearStatus, peersOf, isSourceData, passesOn } from "../chart-facts.js";

const xs = [0, 60, 120, 180, 240, 300, 360, 420, 480];
const base = [0, 1, 0, 2, 1, 0, 1, 0, 0];
const ill = [0, 1, 2, 3, 5, 6, 9, 12, 15];

const s = seriesShape(xs, base);
assert.deepEqual(s.first, [0, 0]);
assert.deepEqual(s.last, [480, 0]);
assert.deepEqual(s.max, [180, 2]);
assert.equal(seriesShape(xs, xs.map(() => null)), null);

const f = seriesFacts({ title: "Waiting for doctor [patients]", xName: "time", xs, ys: base }, [{ title: "one doctor ill", ys: ill }]);
assert.match(f.text, /Waiting for doctor \[patients\] starts at 0 at time 0/);
assert.match(f.text, /highest at 2 at time 180/);
assert.equal(f.notes.length, 1);
assert.match(f.notes[0], /one doctor ill.*ends at 15 at time 480 against 0 in the base/);
assert.match(f.notes[0], /higher than the base's/);
const t = f.tables.series;
assert.equal(t.rows.length, 2);
const col = (name) => t.columns.indexOf(name);
assert.equal(t.rows[1][col("end")], 15, "end of the scenario");
assert.equal(t.rows[1][col("end time")], 480, "where the end is, so a language model can name it");
assert.equal(t.rows[1][col("end vs base %")], null, "no percentage against a base of 0");
assert.doesNotMatch(`${f.text} ${f.notes.join(" ")}`, /data source/i, "the answer is about the run, not about a data source");

const g = seriesFacts({ title: "Patients", xs: [0, 1, 2], ys: [3, 4, 6] }, [{ title: "more", ys: [3, 5, 9] }]);
assert.equal(g.tables.series.rows[1].at(-1), 50, "+50% at the end");
// Without scenarios there is no "end vs base %" column; years are written plainly
const y = seriesFacts({ title: "Income", xName: "year", xs: [2011, 2024], ys: [36.6, 60.2] });
assert.ok(!y.tables.series.columns.includes("end vs base %"));
assert.deepEqual(y.tables.series.rows[0].slice(0, 5), ["base", 2011, 36.6, 2024, 60.2]);
assert.match(y.text, /at year 2011 .*at year 2024/);
assert.doesNotMatch(y.text, /2,0/);
assert.match(seriesFacts({ title: "Flat", xs: [0, 1], ys: [2, 2] }).text, /stays at 2/);
assert.match(seriesFacts({ title: "Empty", xs: [0], ys: [null] }).text, /no values/);

// A chart without a time axis answers from its categories (owner, 2026-12-21).
const cat = categoryFacts({ title: "error", xName: "method", xs: ["a", "b", "c"], ys: [2.766, 0.4239, null] }, [{ title: "other", xs: ["b", "a"], ys: [0.5, 2.766] }]);
assert.match(cat.text, /highest for a \(2\.77\), lowest for b \(0\.424\)/);
assert.doesNotMatch(cat.text, /starts|\?/);
assert.match(cat.notes[0], /b 0\.5 against 0\.424/, "scenario rows are matched on the category, not on their place");
assert.equal(cat.tables.categories.num_rows, 2);
assert.match(categoryFacts({ title: "share", xs: ["x", "y"], ys: [3, 1], share: true }).text, /highest for x \(3, 75%\).*x 3 \(75%\), y 1 \(25%\)/);
assert.match(categoryFacts({ title: "same", xs: ["x", "y"], ys: [1, 1] }).text, /is 1 for all 2/);
assert.match(categoryFacts({ title: "none", xs: ["x"], ys: [null] }).text, /no values/);
const pt = pointFacts({ title: "y", xName: "x", xs: [1, 2, 3, 4], ys: [2, 4, 6, 8] });
assert.match(pt.text, /4 points, x from 1 to 4; highest 8 at x 4, lowest 2 at x 1, on average 5/);
assert.match(pt.notes[0], /: 1 \(a strong relation: a higher x goes with a higher y/);
const box = [{ group: "m", n: 4, min: 1, max: 9, median: 2, q1: 1, q3: 4, mean: 3.5, sd: 3, outliers: 1 }, { group: "f", n: 4, min: 1, max: 3, median: 2, q1: 1, q3: 3, mean: 2, sd: 1, outliers: 0 }];
const dis = distributionFacts({ title: "age · m", column: "age", group: "m" }, box);
assert.match(dis.text, /median 2.*mean 3\.5.*above the median.*1 outlier\./);
assert.match(dis.notes[0], /f median 2, mean 2/);

// A series straight from a source (owner, 2026-12-22): turning points, periods, and how it
// relates to the other series and groups; missing years are no zeros; no cause is named.
const yrs = [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021];
const rate = [6.1, 6, 6.8, 8.2, 8.4, 7.9, 7, 5.9, 4.9, 4.4, null, null], model = rate.map((v, i) => (v === null ? 4 + i / 100 : Math.round(v * 90) / 100));
const per = seriesPeriods(yrs, rate);
assert.deepEqual(per.map((p) => [p.from, p.to, p.direction]), [[2010, 2011, "about level"], [2011, 2014, "rises"], [2014, 2019, "falls"]]);
assert.equal(per[2].change, -4);
assert.deepEqual(seriesPeriods([1, 2, 3], [5, 5, 5]).map((p) => p.direction), ["level"]);
assert.ok(seriesPeriods(yrs.concat(yrs.map((x) => x + 12)), Array.from({ length: 24 }, (_, i) => i % 2)).length <= 24);
const src = sourceSeriesFacts({ title: "Rate A [%]", xName: "year", xs: yrs, ys: rate, year: 2015,
  others: [{ title: "Rate B [%]", xs: yrs, ys: model, relation: "The sources A and B: Approximate." }, { title: "People [persons]", xs: yrs, ys: rate.map((v) => (v === null ? null : v * 1000)), relation: "" }],
  peers: { by: "country", name: "Netherlands", rows: [{ name: "Spain", xs: yrs, ys: rate.map((v) => (v === null ? null : 3 * v)) }, { name: "Up", xs: yrs, ys: yrs.map((x) => x - 2000) }] } });
assert.match(src.text, /rises from 6 in 2011 to 8\.4 in 2014 \(\+2\.4\), then falls from 8\.4 in 2014 to 4\.4 in 2019 \(-4\)/);
assert.match(src.text, /After 2015 it goes from 7\.9 to 4\.4 in 2019 \(-3\.5\)/, "from the year the question names");
assert.match(src.text, /Rate B \[%\] falls from 7\.11 in 2015 to 3\.96 in 2019.*the same direction; Rate A \[%\] is on average [\d.]+ higher/);
assert.doesNotMatch(src.text, /People[^.]*on average/, "no gap between different units");
assert.match(src.text, /1 of 2 goes the same direction as Netherlands/);
assert.doesNotMatch(src.text, /2020|2021/, "a year without a value is left out");
assert.match(src.notes.join(" "), /same way in 9 of 9 steps\. The sources A and B: Approximate/);
assert.equal(src.tables.other_groups.rows[0][0], "Netherlands");
const aheadOf = (now) => sourceSeriesFacts({ title: "M", xs: yrs, ys: model, now }).text;
assert.match(aheadOf(2020), /M has values for 2020 \(year not over yet\) and 2021 \(future year, not a measurement\)\./);
assert.match(aheadOf(2019), /and 2020 to 2021 \(future years, not measurements\)\./);
assert.doesNotMatch(aheadOf(2022), /M has values for/);
assert.deepEqual([yearStatus(2029, 2026), yearStatus(2026, 2026), yearStatus(2025, 2026), yearStatus(2029, null)], ["future year, not a measurement", "year not over yet", "", ""]);
const table = { columns: ["area", "year", "v", "note"], rows: [["NLD", 2010, 1, "x"], ["NLD", 2011, 2, "x"], ["DEU", 2010, 3, "x"], ["DEU", 2011, 4, "x"]] };
assert.deepEqual(peersOf(table, "year", "v", [2010, 2011], [1, 2]), { by: "area", name: "NLD", rows: [{ name: "DEU", xs: [2010, 2011], ys: [3, 4] }] });
assert.equal(peersOf(table, "year", "v", [2010, 2011], [1, 9]), null, "a charted series that is no group of the table");
// Which charts show a source as it is: decided from the steps, not per model.
const st = (id, module, params = {}) => ({ id, module, params }), io = st("a", "io.sdmx_source"), join = st("j", "data.join"), filt = st("f", "data.filter");
assert.ok(isSourceData([filt, join, io], [io], "v"));
assert.ok(isSourceData([filt, st("c", "data.compute", { name: "v", expr: "Value" }), io], [io], "v"), "a column passed on under another name");
assert.ok(!isSourceData([st("c", "data.compute", { name: "v", expr: "x / 1000" }), io], [io], "v"));
assert.ok(isSourceData([st("c", "data.compute", { name: "w", expr: "x / 1000" }), io], [io], "v"), "another computed column does not make this one computed");
for (const mod of ["stats.aggregate", "ts.forecast", "sim.system_dynamics", "ml.score", "harm.seasonal_adjust", "data.window", "data.sql", "code.python"]) assert.ok(!isSourceData([st("s", mod), io], [io], "v"), mod);
assert.ok(passesOn("number(substr(Perioden, 1, 4))") && passesOn("\"15-74\"") && passesOn("`Mean-income`") && !passesOn("round(x, 1)") && !passesOn("a - b"));

// a date on the x axis is told as it is (owner, 2026-12-23)
assert.match(seriesFacts({ title: "Sun", xName: "date", xs: ["2025-01-01", "2025-06-15"], ys: [1, 5] }).text, /highest at 5 at date 2025-06-15/);
console.log("chart-facts tests passed");
