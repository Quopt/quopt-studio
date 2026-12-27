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
// node app/workspace/tests/next-steps.test.mjs — "What next?" (ROADMAP A47): three proposals from
// the columns of any table, each a step that is filled in and ready to run.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { stepProblems } from "../step-check.js";
import { clean } from "../propose.js";
import { candidates, nextSteps, nextMessages, nextSchema, readIds } from "../next-steps.js";

const dir = new URL("../../python/modules/", import.meta.url);
const defs = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"))).filter((d) => d.id);
const num = (name, more) => ({ name, type: "number", ...more }), txt = (name, more) => ({ name, type: "text", ...more }), day = (name, more) => ({ name, type: "date", ...more });
const again = (list, n) => Array.from({ length: n }, (_, i) => list[i % list.length]);
const days = (n) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10));
const ids = (cols, more) => nextSteps(cols, more).map((x) => x.id);

const shop = [num("order_id"), day("date", { values: days(300) }), txt("region", { values: again(["North", "South"], 300) }), num("sales"), num("unit_price")];
assert.deepEqual(ids(shop), ["over_time", "per_group", "relation"]);
const [line, group] = nextSteps(shop);
assert.deepEqual(line.params, { x: "date", primary: ["sales"], type: "line", chart_size: "full", per: "month", calc: "sum" });
assert.deepEqual(group.params, { group_by: ["region"], aggregates: [{ fn: "sum", column: "sales" }] });
assert.equal(group.title, "Total sales per region");
// a price, a rate or a share is averaged, never added up
assert.deepEqual(nextSteps([txt("region"), num("unit_price")])[0].params.aggregates, [{ fn: "mean", column: "unit_price" }]);
// one row per year needs no putting together; several rows per year do
assert.equal(nextSteps([num("year", { values: [2000, 2001, 2002] }), num("population", { values: [1, 2, 3] })])[0].params.per, undefined);
assert.equal(nextSteps([num("year", { values: [2000, 2000, 2001] }), num("population", { values: [1, 2, 3] })])[0].params.per, "value");
// a code is no number to add up, a name that never comes back no group
assert.ok(!candidates([num("customer_id"), txt("name", { values: again(["a", "b", "c", "d", "e", "f", "g", "h", "i"], 9) }), num("age")]).some((x) => x.id === "per_group" || JSON.stringify(x.params).includes("customer_id")));
// empty values are said; readable names in the words, the column's own name in the step
assert.ok(candidates([num("a", { missing: 2 }), txt("b")]).some((x) => x.id === "empty" && x.params.columns[0] === "a"));
{ const x = nextSteps([txt("STN", { label: "Weather station" }), num("ALLSKY", { label: "Sunshine" })])[0]; assert.match(x.title, /Sunshine per Weather station/); assert.deepEqual(x.params.group_by, ["STN"]); }

// a table of a statistics office: the figures are drawn, not the title of the year; months beside their quarters and
// years are one point per month; an index is never added up; two regions get a column each
{
  const cbs = (time, titles, value, more = []) => [day("Perioden", { values: time }), { name: "Perioden_title", type: typeof titles[0] === "number" ? "number" : "text", values: titles }, ...more, txt("Measure", { values: time.map(() => "M1") }), txt("Measure_title", { values: time.map(() => "x") }), txt("Unit", { values: time.map(() => "aantal") }), num("Value", { values: time.map((_, i) => i), ...value })];
  const [year] = nextSteps(cbs(["2015JJ00", "2016JJ00", "2017JJ00"], [2015, 2016, 2017], {}));
  assert.deepEqual([year.id, year.params.primary, year.params.per], ["over_time", ["Value"], "year"]);
  assert.deepEqual(nextSteps(cbs(["2025MM01", "2025JJ00"], ["2025 januari", "2025"], {})).map((x) => x.id), ["over_time", "per_year", "table"]);
  const mixed = nextSteps(cbs(["2025MM01", "2025KW01", "2025JJ00"], ["2025 januari", "2025 1e kwartaal", "2025"], { label: "CPI (2025=100)" }))[0];
  assert.deepEqual([mixed.params.per, mixed.params.calc], ["month", "mean"]);
  const two = candidates(cbs(["2015JJ00", "2015JJ00", "2016JJ00", "2016JJ00"], [2015, 2015, 2016, 2016], {}, [num("Regio", { values: [10000, 10001, 10000, 10001] }), txt("Regio_title", { values: ["Nederland", "Utrecht", "Nederland", "Utrecht"] })]));
  assert.deepEqual([two[0].id, two[0].params.key], ["columns", "Regio_title"]);
  assert.ok(!two.some((x) => x.id === "over_time" || /"(Regio|Perioden_title)"/.test(JSON.stringify(x.params)) || JSON.stringify(x.params).includes('"sum"')));
}

// every table gives three different steps, filled in and ready to run
const tables = { shop, one_text: [txt("a")], one_number: [num("a")], one_date: [day("d")], unknown: [{ name: "x" }], codes: [num("id"), txt("code")], odd: [num("__proto__"), txt("constructor"), num("\"; drop")], wide: Array.from({ length: 200 }, (_, i) => num(`v${i}`)), numbers: [num("a"), num("b")], year: [num("year"), txt("country"), num("value")] };
for (const [name, cols] of Object.entries(tables)) {
  assert.equal(new Set(ids(cols)).size, 3, `${name}: three proposals`);
  for (const x of candidates(cols)) {
    const d = defs.find((y) => y.id === x.module);
    assert.ok(d, x.module);
    assert.deepEqual(clean(d, x.params, { columns: cols }), { params: x.params, dropped: [] }, `${name}: ${x.id}`);
    const probs = (stepProblems({ steps: [{ id: "s", module: d.id, version: d.version, params: x.params, inputs: { data: "a.data" } }] }, defs, { data: {} }).s ?? []).filter((m) => /Parameter/.test(m));
    assert.deepEqual(probs, [], `${name}: ${x.id}`);
    assert.ok(x.title && x.why.endsWith("."), x.id);
  }
}
assert.deepEqual(nextSteps([]), []);

// a language model only chooses from the list
const all = candidates(shop);
assert.deepEqual(readIds(all, { ids: ["spread", "spread", "delete_all", "count"] }), ["spread", "count"]);
assert.deepEqual(readIds(all, null), []);
assert.deepEqual(nextSteps(shop, {}, ["spread", "count"]).map((x) => x.id), ["spread", "count", "over_time"]);
assert.deepEqual(nextSchema(all).properties.ids.items.enum, all.map((x) => x.id));
assert.ok(nextMessages(all, shop, { title: "Sales" })[1].content.length < 3000);
console.log(`next-steps.test OK (${Object.keys(tables).length} tables)`);
