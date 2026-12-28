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
// node app/workspace/tests/result-lookup.test.mjs — a figure in the results by the names a person uses.
import assert from "node:assert/strict";
import { findResult, labelsOf, lookUp, resultCard, rowHint, rowInQuestion } from "../result-lookup.js";

const T = (columns, rows, num_rows = rows.length) => ({ schema: columns.map((name) => ({ name })), rows, num_rows });
const tables = {
  "per.data": T(["shop", "city", "sales_eur"], [["North", "Oslo", 10], ["South", "Rome", 30], ["South West", "Rome", 20]]),
  "sim.data": T(["time", "pop", "k"], [[0, 1, 0.5], [10, 4, 0.5], [20, 3, 0.5]]),
  "sim.structure": T(["name", "kind"], [["pop", "stock"]]),
  "chart.series": T(["time", "pop"], [[0, 1], [10, 4], [20, 3]]),
  "chart.labels": T(["name", "label"], [["pop", "Population [persons]"]]),
  "years.data": T(["year", "ppm"], [[2023, 419.5], [2024, 423], [2025, 427.25]]),
  "long.data": T(["name", "v"], [["a", 1], ["b", 2]], 500),
};
const at = (ask) => lookUp(tables, ask);

// a row by name and a column by its name in other words
assert.match(at({ row: "North", column: "sales eur" }).text, /^sales_eur is 10 at shop North, in result per\.data\.$/);
assert.match(at({ row: "South", column: "sales_eur" }).text, /is 30 at shop South/, "the exact name wins from a longer one");
// a column by its label, with and without the unit, at the end of the run
for (const column of ["pop", "Population [persons]", "population"]) assert.match(at({ row: "last", column }).text, /Population \[persons\] \(pop\) is 3 at time 20/, column);
assert.match(at({ row: "the end of the run", column: "population" }).text, /is 3 at time 20/);
assert.match(at({ row: "first", column: "pop" }).text, /is 1 at time 0/);
// a year, as a number and as text
for (const row of [2025, "2025"]) assert.match(at({ row, column: "ppm" }).text, /ppm is 427\.25 at year 2025/);
// a column alone: the first, the last and the extremes
assert.match(at({ column: "pop" }).text, /1 in the first row \(time 0\), 3 in the last row \(time 20\); lowest 1 \(time 0\), highest 4 \(time 10\)/);
// a column alone in a table of names: says that the row is missing
const many = { "c.data": T(["customer", "spent"], Array.from({ length: 12 }, (_, i) => [`C${i}`, 100 + i])) };
assert.match(lookUp(many, { column: "spent" }).text, /^No row was given: .* call read_result again with column “spent” and row, the name of that customer\. Over all rows the lowest is 100 \(customer C0\)/);
// the row is left out, but the question names it
assert.match(lookUp(many, { column: "spent" }, { question: "How much did customer C7 spend in total?" }).text, /^spent is 107 at customer C7/);
assert.equal(rowInQuestion(many["c.data"], "Who is the best customer?"), null);
assert.equal(rowInQuestion(many["c.data"], "Compare C1 and C2"), null, "two names: the call must say which");
assert.equal(rowInQuestion(tables["per.data"], "What are the sales of South West?"), "South West", "the longer name");
assert.match(lookUp(many, { column: "spent", row: "C3" }, { question: "and C7?" }).text, /is 103 at customer C3/, "a given row wins");
// a row alone, and more rows that hold the name
assert.match(at({ row: "North" }).text, /Result per\.data, shop North: city Oslo, sales_eur 10/);
const rome = at({ row: "Rome" });
assert.match(rome.text, /2 of 3 rows of result per\.data hold “Rome”/);
assert.deepEqual(rome.tables["per.data"].rows.map((r) => r[0]), ["South", "South West"]);
// within one step, and nothing invented
assert.equal(findResult(tables, { step: "years", column: "pop" }), null);
assert.equal(at({ row: "East", column: "sales_eur" }), null);
assert.equal(at({ row: 2030, column: "ppm" }), null);
assert.equal(at({ column: "profit" }), null);
// a row that is not there: what can be asked
assert.equal(rowHint(tables, { row: "shop", column: "sales_eur" }), "“shop” is a column of per.data, not a row. Give one of its values as row: North, South, South West.");
assert.match(rowHint(tables, { step: "per", output: "data", row: "shop", column: "sales_eur" }), /is a column of per\.data/);
assert.equal(rowHint(tables, { row: "East", column: "sales_eur" }), "per.data has the rows (shop): North, South, South West.");
assert.equal(rowHint(tables, { row: 2030, column: "ppm" }), "years.data has the rows (year): 2023, 2024, 2025.");
assert.equal(rowHint(tables, { row: "East", column: "profit" }), "");
assert.equal(rowHint(tables, { column: "pop" }), "");
// a table of which only the first rows were kept says so
assert.match(at({ step: "long", row: "last", column: "v" }).notes[0], /Only the first 2 of 500 rows were kept/);
// labels and the structure hold no figures
assert.ok(!/labels|structure/.test(resultCard(tables)));
assert.match(resultCard(tables, { max: 1, maxCols: 2 }), /per\.data \(3 rows: shop, city, … 1 more columns, found by name\); … 4 more\.$/);
assert.match(resultCard(tables), /sim\.data \(3 rows, time 0 to 20: time, pop, k\)/);
assert.equal(resultCard({}), "");
assert.deepEqual(labelsOf(tables, { k: "Rate", pop: "Population [persons]" }), { k: ["Rate"], pop: ["Population [persons]"] });
// A town with the name of a province: its own row, not every town in the province (owner, 2026-12-28).
const places = { "types.data": { schema: ["code", "town", "province", "type"].map((name) => ({ name })), num_rows: 4, rows: [["GM1", "Amersfoort", "Utrecht", "Rich"], ["GM2", "Utrecht", "Utrecht", "Student"], ["GM3", "Amsterdam", "Noord-Holland", "Student"], ["GM4", "Bergen (NH.)", "Noord-Holland", "Village"]] } };
assert.deepEqual(findResult(places, { row: "Utrecht", column: "type" }).rows, [1]);
assert.match(lookUp(places, { row: "Utrecht", column: "type" }).text, /^type is Student at /);
assert.match(lookUp(places, { column: "type" }, { question: "Welk type is Utrecht?" }).text, /^type is Student at /);
assert.deepEqual(findResult(places, { row: "Noord-Holland", column: "type" }).rows, [2, 3]);

console.log("result lookup tests passed");
