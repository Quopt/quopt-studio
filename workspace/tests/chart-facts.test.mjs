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
import { seriesShape, seriesFacts } from "../chart-facts.js";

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

console.log("chart-facts tests passed");
