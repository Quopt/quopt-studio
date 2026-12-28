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
// Run: node app/workspace/tests/data-query.test.mjs
import assert from "node:assert/strict";
import { findTable, findColumn, readFilter, valueMeant, joinTables, queryTable, describeTable, listTables, dataHints, countsGroups, groupsWith, columnsUsed, namedFigures, isStatement, readSql, sqlTables, emptyJoin, rowsCalled } from "../data-query.js";

const towns = { id: "breed.data", title: "Towns", columns: ["code", "gemeente", "provincie", "inkomen", "woz"], names: { woz: "Value of a home (1 000 euro)" },
  rows: [["G1", "Laren (NH.)", "Noord", 215.3, 886], ["G2", "Blaricum", "Noord", 154.1, 840], ["G3", "Urk", "Flevo", 60, 300], ["G4", "Pekela", "Oost", 44, null], ["G5", "Bergen (NH.)", "Noord", 80, 500], ["G6", "Bergen (L.)", "Zuid", 60, 250]] };
const kinds = { id: "typen.data", title: "Kinds", columns: ["code", "type"], names: {}, rows: [["G1", "rich"], ["G2", "rich"], ["G3", "young"], ["G4", "old"]] };
const twice = { id: "jaren.data", title: "Years", columns: ["code", "jaar"], names: {}, rows: [["G1", 1], ["G1", 2]] };
const says = (f, re) => assert.throws(f, (e) => { assert.match(e.message, re); assert.equal(e.cause, "ask"); return true; });

// names of tables and columns
assert.equal(findTable([towns, kinds], "breed").id, "breed.data");
assert.equal(findTable([towns, kinds], "Kinds").id, "typen.data", "the readable title");
says(() => findTable([towns, kinds], "bread"), /no table “bread”/);
assert.equal(findColumn(towns, "Inkomen"), "inkomen");
assert.equal(findColumn(towns, "value of a home"), "woz");
assert.equal(findColumn(towns, "price"), null);
says(() => queryTable(towns, { columns: ["inkomn"] }), /no column “inkomn”.*inkomen/);

// filters: as an object and as a text, a name as a person writes it
assert.deepEqual(readFilter("inkomen > 80"), { column: "inkomen", is: ">", value: 80 });
assert.deepEqual(readFilter({ column: "woz", is: "is empty" }), { column: "woz", is: "empty", value: undefined });
assert.deepEqual(readFilter("woz is empty"), { column: "woz", is: "empty", value: "" });
assert.deepEqual(readFilter("woz is not empty").is, "not empty");
assert.equal(queryTable(towns, { calculate: ["count"], where: ["inkomen > 70 and provincie = Noord"] }).rows[0][0], 3, "two conditions in one text");
assert.equal(queryTable(towns, { calculate: ["count"], where: ["gemeente = Laren or Urk"] }).rows[0][0], 2);
assert.deepEqual(valueMeant(["Laren (NH.)", "Urk"], "laren nh"), ["Laren (NH.)"]);
assert.deepEqual(valueMeant(["Laren (NH.)", "Urk"], "Laren"), ["Laren (NH.)"]);
assert.deepEqual(valueMeant(["Bergen (NH.)", "Bergen (L.)"], "Bergen"), ["Bergen (NH.)", "Bergen (L.)"]);
let r = queryTable(towns, { columns: ["inkomen"], where: [{ column: "gemeente", is: "=", value: "Laren" }] });
assert.deepEqual([r.columns, r.rows], [["gemeente", "inkomen"], [["Laren (NH.)", 215.3]]]);
assert.match(r.text, /only gemeente = Laren \(NH\.\)\): 1 of 6 rows/);
r = queryTable(towns, { columns: ["inkomen"], where: [{ column: "gemeente", is: "=", value: "Larne" }] }); // a slip of the finger is read, and said (name-slips.js)
assert.deepEqual([r.rows, /“Larne”.*read as “Laren/.test(r.notes.join(" "))], [[["Laren (NH.)", 215.3]], true]);
says(() => queryTable(towns, { where: [{ column: "gemeente", is: "=", value: "Lardena" }] }), /no row of breed\.data has “Lardena”.*Laren/);
says(() => queryTable(towns, { where: [{ column: "inkomen", is: ">", value: "much" }] }), /holds numbers/);
r = queryTable(towns, { where: ["inkomen > 1000"] });
assert.deepEqual([r.rows, /No row fits/.test(r.text)], [[], true]);
assert.equal(queryTable(towns, { where: [{ column: "woz", is: "empty" }] }).rows[0][0], "Pekela");

// calculations over all rows, groups, order
r = queryTable(towns, { columns: ["inkomen"], calculate: ["mean", "count"], where: ["provincie = Noord"] });
assert.ok(Math.abs(r.rows[0][0] - (215.3 + 154.1 + 80) / 3) < 1e-9 && r.rows[0][1] === 3);
r = queryTable(towns, { columns: ["woz"], calculate: "mean", group_by: ["provincie"], order: "highest", limit: 1 });
assert.deepEqual([r.columns, r.rows[0][0], r.total], [["provincie", "mean_woz", "rows"], "Noord", 4]);
assert.match(r.notes.join(), /Empty and not counted: 1 in woz/);
assert.deepEqual(queryTable(towns, { columns: ["inkomen"], order: "lowest", limit: 1 }).rows, [["Pekela", 44]]);
assert.deepEqual(queryTable(towns, { calculate: ["count"], where: ["inkomen >= 80"] }).rows, [[3]]);
says(() => queryTable(towns, { columns: ["gemeente"], calculate: ["mean"] }), /holds text/);
says(() => queryTable(towns, { columns: ["woz"], calculate: ["mode"] }), /calculate must be one of/);

assert.deepEqual(queryTable(towns, { calculate: ["max", "inkomen"] }).rows, [["Laren (NH.)", 215.3]], "a column among the statistics, and the row it stands in");
assert.deepEqual(queryTable(towns, { calculate: ["avg(woz)"], where: ["provincie = Zuid"] }).rows, [[250]]);

r = queryTable({ id: "g", title: "g", columns: ["town", "a", "b", "c"], names: {}, rows: [["Old", null, null, null], ["Isle", null, 2, 3], ["City", 1, 2, 3]] }, { where: ["a is empty"] });
assert.match(r.notes.join(), /1 of these rows have no figure at all.*Only a is missing in 1: Isle/); assert.equal(r.rows[0][0], "Isle");

// two tables: lost and added rows are said
let j = joinTables(towns, kinds);
assert.deepEqual([j.on, j.table.rows.length], ["code", 6]);
assert.match(j.notes.join(), /2 of 6 rows of breed\.data have no match in typen\.data/);
j = joinTables(towns, twice, "code");
assert.match(j.notes.join(), /The join added rows: 6 became 7/);
r = queryTable(towns, { columns: ["type", "inkomen"], order: "highest", sort: "inkomen", limit: 1 }, { other: kinds });
assert.deepEqual(r.rows, [["Laren (NH.)", "rich", 215.3]]);
says(() => joinTables({ ...towns, columns: ["a", "b", "c", "d", "e"] }, kinds), /no column with the same name/);
assert.deepEqual(columnsUsed(towns, { columns: ["woz"], where: ["provincie = Noord"] }), ["woz", "provincie"]);
assert.equal(columnsUsed(towns, {}), null);

// what is there
const d = describeTable(towns);
assert.match(d.text, /breed\.data “Towns”: 6 rows, 5 columns/);
assert.match(d.notes.join("\n"), /woz = Value of a home \(1 000 euro\): number, 250 to 886, 1 empty/);
assert.match(listTables([towns, kinds], "").text, /^2 tables/);
assert.match(listTables([towns, kinds], "Laren").notes[0], /^breed\.data.*has the row Laren \(NH\.\)/);
assert.match(listTables([towns, kinds], "which type").notes[0], /^typen\.data/, "a word of a column");
assert.match(listTables([towns, kinds], "hospital").text, /No table fits “hospital”.*breed\.data, typen\.data/);

// a row and a column that the question names, without a language model
assert.deepEqual(namedFigures("Welk type is Urk?", [towns, { ...kinds, columns: ["gemeente", "type"], rows: [["Urk", "young"], ["Laren (NH.)", "rich"]] }]), { table: "typen.data", columns: ["type"], where: [{ column: "gemeente", is: "=", value: "Urk" }], text: true });
assert.deepEqual(namedFigures("Wat is het inkomen van Laren?", [towns]).columns, ["inkomen"]);
assert.equal(namedFigures("Wat is het inkomen?", [towns]), null);

// SQL that only reads
assert.equal(readSql("SHOW TABLES;").kind, "tables");
assert.deepEqual([readSql("describe breed.data").kind, readSql("SUMMARIZE breed").table], ["describe", "breed"]);
assert.deepEqual(readSql("with x as (select * from breed) select count(*) from x join typen on true").names, ["breed", "typen"]);
assert.deepEqual(readSql("select extract(year from datum) from breed where naam = 'a; drop table b'").names, ["breed"]);
for (const bad of ["DROP TABLE breed", "insert into breed values (1)", "select 1; select 2", "with x as (select 1) insert into breed select * from x", "copy breed to 'x.csv'", "attach 'x.db'", "pragma version", "set threads = 1", "install httpfs"]) says(() => readSql(bad), /only reads|one statement/);
for (const bad of ["select * from read_csv('https://x.y/z.csv')", "select * from 'data.parquet'", "select * from glob('*')"]) says(() => readSql(bad), /cannot be read here/);
const two = sqlTables(readSql("select breed.data.gemeente, type from breed.data join typen using (code) where gemeente <> 'breed.data'"), [towns, kinds]);
assert.equal(two.sql, "select breed_data.gemeente, type from breed_data join typen using (code) where gemeente <> 'breed.data'");
assert.deepEqual(two.used.map((u) => [u.alias, u.table.id]), [["breed_data", "breed.data"], ["typen", "typen.data"]]);
says(() => sqlTables(readSql("select * from bred"), [towns]), /no table “bred”/);

// which question is for these tools
const tables = Object.fromEntries([towns, kinds].map((t) => [t.id, t])), app = [{ id: "steps", columns: ["step", "seconds"] }];
const pick = (q, o = {}) => dataHints(q, { tables, app, ...o })?.tools[0] ?? null;
assert.equal(pick("Why is Laren so unlike the others?"), "compare_row");
assert.equal(pick("What is the inkomen of Urk?"), "query_data");
assert.equal(pick("Which step took the longest?"), "query_data");
assert.equal(pick("Hello, who are you?"), null);
assert.equal(pick("Waarom lijkt Laren (NH) het minst op andere gemeentes?"), "compare_row");
// A town with the name of a province: the row that is called that, not every town in it.
const places = { id: "places", title: "", names: {}, columns: ["code", "town", "province", "people"], rows: [["GM1", "Amersfoort", "Utrecht", 160], ["GM2", "Utrecht", "Utrecht", 368], ["GM3", "Zeist", "Utrecht", 66], ["GM4", "Amsterdam", "Noord-Holland", 918], ["GM5", "Bergen (L.)", "Limburg", 13], ["GM6", "Bergen (NH.)", "Noord-Holland", 30]] };
assert.deepEqual(["Utrecht", "Amsterdam", "Bergen", "Bergen (L.)", "Noord-Holland", "Urk"].map((x) => rowsCalled(places, x)), [[1], [3], [4, 5], [4], [3, 5], []]);

console.log("data query tests passed");

// groups that are counted by their rows, and a statement for what a form cannot say
{
  const rows = Array.from({ length: 24 }, (_, i) => [`Town ${i}`, ["Noord", "Zuid", "Oost"][i % 3], 200 + i]), T = { "all.data": { columns: ["gemeente", "provincie", "woz"], rows }, "total.data": { columns: ["gemeenten"], rows: [[24]] } };
  assert.deepEqual(countsGroups("Hoeveel provincies hebben meer dan 5 gemeenten?", T), { id: "all.data", table: "all", column: "provincie", rows: 24, is: ">", than: 5 }); assert.deepEqual(groupsWith(T["all.data"], { column: "provincie", is: ">=", than: 8 }), [["Noord", 8], ["Zuid", 8], ["Oost", 8]]); assert.match(dataHints("Hoeveel provincies hebben meer dan 5 gemeenten?", { tables: T }).text, /SELECT provincie FROM all GROUP BY provincie HAVING count\(\*\) > 5/); assert.equal(countsGroups("Hoeveel provincies hebben minstens 5 gemeenten?", T).is, ">="); assert.ok(!countsGroups("Hoeveel gemeenten hebben meer dan 100.000 inwoners?", T));
  for (const q of ["Hoeveel gemeenten hebben een hogere woz dan het gemiddelde?", "Welke gemeente heeft per provincie de hoogste woz?", "What is the difference between the highest and the lowest woz?"]) { const h = dataHints(q, { tables: T }); assert.equal(h.tools[0], "query_sql", q); assert.match(h.text, /Tables: all \(gemeente, provincie, woz\)/); }
  assert.match(dataHints("What percentage of the towns is in Noord?", { tables: T }).text, /“Noord” is a value of the column provincie; query_data on all with where \["provincie = Noord"\]/);
  for (const q of ["Welke gemeente heeft de hoogste woz?", "Wat is de gemiddelde woz per provincie?", "Welke provincie heeft gemiddeld de hoogste woz?"]) assert.notEqual(dataHints(q, { tables: T })?.tools[0], "query_sql", q);
}
{
  const t = { id: "t", title: "t", names: {}, columns: ["town", "province", "woz"], rows: [["A", "N", 1], ["B", "N", 3], ["C", "Z", 9], ["D", "Z", 4]] };
  let r = queryTable(t, { columns: ["town", "woz"], group_by: ["province"], order: "highest" });
  assert.deepEqual(r.columns, ["province", "town", "max_woz", "rows"]); assert.deepEqual(r.rows, [["Z", "C", 9, 2], ["N", "B", 3, 2]]);
  r = queryTable(t, { columns: ["town", "woz"], group_by: ["province"], sort: "highest", limit: 1 }); assert.equal(r.rows.length, 2);
  r = queryTable(t, { columns: ["woz"], group_by: ["province"], calculate: ["min"] }); assert.deepEqual(r.rows, [["N", "A", 1, 2], ["Z", "D", 4, 2]]);
  r = queryTable(t, { columns: ["woz"], group_by: ["province"], calculate: ["mean"] }); assert.deepEqual(r.columns, ["province", "mean_woz", "rows"]);
}
{
  const t = { id: "t.data", title: "t", names: {}, columns: ["code", "town", "woz"], rows: [["a1", "A", 1], ["b1", "B", 3], ["c1", "C", 8]] };
  for (const v of ["average", "mean", "(SELECT avg(woz) FROM t)", "avg(woz)"]) { const r = queryTable(t, { where: [`woz > ${v}`], calculate: ["count"] }); assert.equal(r.rows[0][0], 1, v); assert.match(r.text, /woz > the mean 4\): 1 of 3 rows \(33\.33%\)/); }
  const u = { ...t, id: "u.data" }, used = [{ alias: "t", table: t }, { alias: "u", table: u }];
  assert.match(emptyJoin("SELECT count(*) FROM t AS a JOIN u b ON a.code = b.town", used), /No value of code in t\.data is a value of town in u\.data.*join on code/);
  assert.equal(emptyJoin("SELECT count(*) FROM t JOIN u ON t.code = u.code", used), null);
}
{
  const t = { id: "t", title: "t", names: {}, columns: ["town", "province", "woz"], rows: [["A", "N", 1], ["B", "N", 3], ["C", "Z", 9], ["D", "Z", null]] };
  let r = queryTable(t, { columns: ["woz", "town", "province"], group_by: ["province"], calculate: ["max"], sort: "woz", order: "highest" });
  assert.deepEqual(r.rows.map((x) => x.slice(0, 3)), [["Z", "C", 9], ["N", "B", 3]]);
  r = queryTable(t, { columns: ["woz"], calculate: ["max", "min"] }); assert.match(r.notes.join(" "), /highest woz minus the lowest: 8/);
  r = queryTable(t, { columns: ["woz", "town"], sort: "highest", limit: 1 }); assert.equal(r.rows[0][0], "C");
  r = queryTable(t, { where: ["woz > 2"], calculate: ["count"] }); assert.match(r.text, /2 of 4 rows \(66\.67% of the 3 with a value in woz\)/);
}
assert.equal(countsGroups("How many islands have more than 100 penguins?", { penguins: { columns: ["island", "mass"], rows: Array.from({ length: 20 }, (_, i) => ["AB"[i % 2], i]) } })?.column, "island");
{
  const r = queryTable({ id: "t", title: "t", names: {}, columns: ["town", "a"], rows: [["Old", null], ["New", 3], ["Far", 4]] }, { columns: ["a"] });
  assert.deepEqual(r.rows.map((x) => x[0]), ["New", "Far", "Old"]); assert.match(r.notes.join(), /2 rows have a value in a; the 1 without one come last/);
}
assert.equal(queryTable({ id: "t", title: "t", names: {}, columns: ["kind", "n"], rows: [["Gentoo", 1], ["Adelie", 2], ["Chinstrap", 3]] }, { where: ["kind = 'Gentoo'", "kind = 'Adelie'"] }).rows.length, 2);
{ // the data of the model itself, when no result has a row per penguin
  const penguins = { columns: ["species", "island", "body_mass_g"], rows: Array.from({ length: 40 }, (_, i) => ["AG"[i % 2], "XY"[i % 2], 4000 + i]) }, T = { "mass.data": { columns: ["species", "mean_mass_g"], rows: [["A", 1], ["G", 2]] } };
  assert.match(dataHints("Use SQL: what is the average body mass per island?", { tables: T, sources: { penguins } }).text, /Tables: penguins \(species, island, body_mass_g\)\..*GROUP BY island\.$/);
  assert.match(dataHints("How many islands have more than 100 penguins?", { tables: T, sources: { penguins } }).text, /SELECT island FROM penguins GROUP BY island HAVING count\(\*\) > 100/);
}
assert.equal(queryTable({ id: "t", title: "t", names: {}, columns: ["kind"], rows: [["a"], ["b"]] }, { columns: ["count"], calculate: ["count"] }).rows[0][0], 2);
// A refused statement is told why; a sentence that begins with such a word goes on as a question.
for (const q of ["SELECT * FROM pinguins", "DELETE FROM penguins", "DROP TABLE penguins;", "select * from read_csv('https://example.org/a.csv')", "drop table penguins", "UPDATE penguins SET species = 'x'", "COPY penguins TO 'a.csv'", "ATTACH 'a.db'", "select a from 'https://example.org/a.csv'", "INSERT INTO penguins VALUES (1)"]) assert.ok(isStatement(q), q);
for (const q of ["select the best from these", "Delete the step chart", "delete from the pipeline the step chart", "Drop the column species from penguins", "Update the chart and set the title to x", "Load the penguins example", "Explain this model", "Create a table of the averages", "Selecteer de rijen van Adelie", "Copy the step to the end", "Show tables of the model"]) assert.ok(!isStatement(q), q);
{
  const app = [{ id: "steps", columns: ["step", "seconds"], rows: [["mass", 1]] }], T = { "mass.data": { columns: ["species", "mean"], rows: [["A", 1], ["G", 2]] } };
  for (const q of ["En de stap mass ook", "And the step mass too.", "Now the step mass as well"]) assert.equal(dataHints(q, { tables: T, app }), null, q);
  assert.ok(dataHints("Which step is slow, and which table does it read too?", { tables: T, app })); assert.ok(dataHints("Welke stap duurde het langst?", { tables: T, app }));
}
{ // a series of years is read to its last year, a short table whole
  const years = (n) => ({ id: "s", title: "s", names: {}, columns: ["year", "years_of_income"], rows: Array.from({ length: n }, (_, i) => [2000 + i, i / 2]) });
  assert.equal(queryTable(years(14), { columns: ["year", "years_of_income"] }).rows.length, 14); assert.equal(queryTable(years(25), {}).rows.length, 25);
  assert.equal(queryTable(years(14), { limit: 3 }).rows.length, 3);
  assert.equal(queryTable({ id: "t", title: "t", names: {}, columns: ["town", "n"], rows: Array.from({ length: 20 }, (_, i) => [`T${i}`, i]) }, {}).rows.length, 10);
}
