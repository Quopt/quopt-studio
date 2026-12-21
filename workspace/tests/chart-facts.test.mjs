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
import { seriesShape, seriesFacts, categoryFacts, pointFacts, distributionFacts } from "../chart-facts.js";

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

console.log("chart-facts tests passed");
