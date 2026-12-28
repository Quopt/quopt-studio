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
// Run: node app/workspace/tests/compare-row.test.mjs
import assert from "node:assert/strict";
import { mostlyCodes, measures, onePeriod, compareRows, mostUnlike, compareText } from "../compare-row.js";

const rows = Array.from({ length: 40 }, (_, i) => [i + 1, `T${i}`, 50.5 + (i % 7), 200.5 + (i % 5) * 10, i % 3]);
rows[4] = [5, "T4", 150, 205, 1];
const t = { columns: ["nr", "town", "income", "homes", "kind"], rows };
assert.deepEqual(measures(t).map((c) => c.name), ["income", "homes"], "no row number and no number of a group");
const c = compareRows(t, 4);
assert.deepEqual([c.rows[0].column, c.rows[0].rank, c.rows[0].value], ["income", 1, 150]);
const v = rows.map((r) => r[2]), m = v.reduce((a, b) => a + b) / 40, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / 39);
assert.ok(Math.abs(c.rows[0].sds - (150 - m) / sd) < 1e-9);
const text = compareText(c, { a: "T4", table: "towns.data", n: 40, show: (x) => String(Math.round(x * 10) / 10) });
assert.match(JSON.stringify(text), /T4 against all 40 rows of towns\.data/);
assert.match(JSON.stringify(text), /above the mean, the highest of 40/);
const two = compareRows(t, 4, 0);
assert.equal(two.rows[0].base, 50.5, "against another row: its own value");
assert.equal(mostUnlike(t, 1)[0].i, 4);
// a row per name and year: only one year is compared
const y = { columns: ["land", "year", "x"], rows: [["A", 2020, 1], ["B", 2020, 2], ["A", 2021, 3], ["B", 2021, 9]] }, when = (k) => k.name === "year";
const last = onePeriod(y, [0, 2], when);
assert.deepEqual([last.period, last.table.rows.length, last.rows], [2021, 2, [0]]);
assert.equal(onePeriod(y, [0, 2], when, 2020).period, 2020);
console.log("compare row tests passed");
assert.ok(mostlyCodes(["TOD285", "1050010_5", "M8413", "x"]) && !mostlyCodes(["TOD285", "1050010_5"], { TOD285: "WOZ", "1050010_5": "income" }) && !mostlyCodes(["2019", "2020", "2021"]) && !mostlyCodes(["income", "x1", "x2"]));
