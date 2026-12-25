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
// node app/workspace/tests/propose.test.mjs — "Help me choose" (ROADMAP A46): settings from a
// person's own words, by fixed rules, in English and Dutch, for every step type; and what a
// language model gives, checked.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { stepProblems } from "../step-check.js";
import { proposeSettings, clean, readProposal, proposeSchema, proposeMessages, withSettings, settingChanges, changesHTML, shownName, readWish, averaged } from "../propose.js";

const dir = new URL("../../python/modules/", import.meta.url);
const defs = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"))).filter((d) => d.id && d.params);
const D = (id) => defs.find((d) => d.id === id);
const columns = [{ name: "date", type: "date", ex: "2024-01-03" }, { name: "region", type: "text", values: ["North", "South", "East"] }, { name: "product", type: "text", values: ["Tea", "Green tea", "Coffee"] },
  { name: "sales", type: "number", ex: 12 }, { name: "unit_price", type: "number", ex: 3.5 }, { name: "costs", type: "number", ex: 4 }, { name: "customer_id", type: "number", ex: 1 }, { name: "year", type: "number", ex: 2024 }];
const of = (id, words, more = {}) => proposeSettings(D(id), { words, columns, params: {}, ...more });
const gives = (id, words, params) => assert.deepEqual(of(id, words).params, params, `${id}: ${words}`);

// ---- what people ask, and the settings it gives
const per = { group_by: ["region"], aggregates: [{ fn: "mean", column: "sales" }] };
gives("stats.aggregate", "average sales per region", per);
gives("stats.aggregate", "gemiddelde sales per region", per);
gives("stats.aggregate", "how many rows per region", { group_by: ["region"], aggregates: [{ fn: "count" }] });
gives("stats.aggregate", "average unit price and total sales per region and product", { group_by: ["region", "product"], aggregates: [{ fn: "mean", column: "unit_price" }, { fn: "sum", column: "sales" }] });
gives("data.filter", "only North and South with sales more than 100", { where: [{ column: "region", op: "in", value: ["North", "South"] }, { column: "sales", op: ">", value: 100 }] });
gives("data.filter", "sales groter dan 100", { where: [{ column: "sales", op: ">", value: 100 }] });
gives("data.filter", "from 2010 to 2020", { where: [{ column: "year", op: ">=", value: 2010 }, { column: "year", op: "<=", value: 2020 }] });
gives("data.filter", "remove rows with empty sales", { where: [{ column: "sales", op: "not_missing" }] });
gives("data.filter", "without Green tea", { where: [{ column: "product", op: "!=", value: "Green tea" }] });
gives("data.sort", "highest sales first", { by: [{ column: "sales", descending: true }] });
gives("data.sort", "by region, then sales descending", { by: [{ column: "region", descending: false }, { column: "sales", descending: true }] });
gives("data.compute", "margin = (sales - costs) * 1.21", { name: "margin", expr: "(sales - costs) * 1.21" });
gives("data.compute", "difference between sales and costs", { expr: "sales - costs", name: "sales_minus_costs" });
gives("viz.chart", "line chart of sales per month", { x: "date", primary: ["sales"], type: "line", per: "month", calc: "sum" });
gives("viz.chart", "average unit price over time", { x: "date", primary: ["unit_price"], calc: "mean", per: "month" });
gives("data.dates", "year and month of date", { parts: ["year", "month"], column: "date" });
gives("data.sample", "random 10%", { method: "share", share: 0.1 });
gives("stats.t_test", "compare sales between two regions", { value: "sales", group: "region" });
gives("harm.unit", "divide costs by 1000", { conversion: "units_to_thousands", columns: ["costs"] });
gives("out.export", "excel file name report", { format: "xlsx", filename: "report" });
// what is not understood is said, and nothing is made up
assert.deepEqual([of("stats.aggregate", "blorp the frobnicator").params, of("stats.aggregate", "blorp the frobnicator").left], [{}, ["blorp", "frobnicator"]]);
assert.ok(of("stats.aggregate", "gemiddelde prijs per regio").left.includes("prijs"));
assert.equal(of("stats.aggregate", "gemiddelde prijs per regio").params.aggregates, undefined, "no count when an average was asked");
assert.deepEqual(of("sim.sensitivity", "tap_flow between 5 and 15, output volume").params, { constants: [{ name: "tap_flow", min: 5, max: 15 }] }, "a model has no columns to guess from");
// without words: what the step cannot do without, marked as chosen by the app
{ const r = of("ts.forecast", ""); assert.deepEqual([r.params, r.guessed.sort()], [{ time: "date", value: "sales" }, ["time", "value"]]); }

// ---- readable names (A49): a person may type them; the step gets the column's own name
const odd = [{ name: "ALLSKY_SFC_SW_DWN", type: "number", ex: 4.1, label: "Sunshine per day" }, { name: "YEAR", type: "number", ex: 2020 }, { name: "STN", type: "text", label: "Weather station", values: ["De Bilt", "Vlissingen"] }];
assert.deepEqual(proposeSettings(D("stats.aggregate"), { words: "highest sunshine per day per weather station", columns: odd, params: {} }).params, { group_by: ["STN"], aggregates: [{ fn: "max", column: "ALLSKY_SFC_SW_DWN" }] });
assert.equal(shownName("STN", { STN: "Weather station" }), "Weather station (STN)");
assert.equal(shownName("STN"), "STN");
assert.equal(shownName("constructor", {}), "constructor");

// ---- every step type, with plain words of every kind: settings the step has and takes
const words = ["", "sales per region", "total sales per month, the 5 highest", "sales and costs by region and product", "gemiddelde sales per region, zonder North", "3", "between 5 and 15", "named result", "()[]{}\"'\\ = == % 1e999 -", "de", "constructor __proto__ toString"];
let n = 0;
for (const d of defs) for (const w of words) for (const cols of [columns, []]) {
  const r = proposeSettings(d, { words: w, columns: cols, params: {} }), again = clean(d, r.params, { columns: cols });
  assert.deepEqual(again.dropped, [], `${d.id}: "${w}": ${again.dropped}`);
  assert.deepEqual(again.params, r.params, `${d.id}: "${w}" is stable`);
  assert.ok(!("approved" in r.params) && !("code" in r.params), `${d.id}: no code and no approval`);
  const step = { id: "s", module: d.id, version: d.version, params: r.params, inputs: {} }, probs = (stepProblems({ steps: [step] }, defs, { data: {} }).s ?? []).filter((m) => /Parameter/.test(m) && !/is required|at least one entry/.test(m));
  assert.deepEqual(probs, [], `${d.id}: "${w}"`);
  n++;
}

// ---- what a language model gives is checked
const ctx = { words: "x", columns, params: {} };
{ const r = readProposal(D("stats.aggregate"), ctx, { settings: { group_by: ["Region"], aggregates: [{ fn: "mean", column: "sales" }, { fn: "sum", column: "profit" }], nonsense: 1 } });
  assert.deepEqual(r.params, { group_by: ["region"], aggregates: [{ fn: "mean", column: "sales" }] });
  assert.equal(r.dropped.length, 2); }
assert.deepEqual(readProposal(D("stats.aggregate"), ctx, null).params, {});
assert.deepEqual(readProposal(D("stats.aggregate"), ctx, { settings: { constructor: "x" } }).params, {});
for (const d of defs) { const s = proposeSchema(d, ctx), t = proposeMessages(d, ctx); assert.ok(!/anyOf|oneOf/.test(JSON.stringify(s)), d.id); assert.ok(t[1].content.length < 9000, `${d.id}: the request stays short (${t[1].content.length})`); }

// a calculation that is there already keeps its own name; another one is new
{ const now = { group_by: ["region"], aggregates: [{ fn: "mean", column: "sales", name: "avg" }] };
  assert.deepEqual(readProposal(D("stats.aggregate"), { ...ctx, params: now }, { settings: { aggregates: [{ fn: "mean", column: "sales" }, { fn: "max", column: "sales" }] } }).params.aggregates, [now.aggregates[0], { fn: "max", column: "sales" }]);
  assert.match(settingChanges(D("stats.aggregate"), now, { ...now, aggregates: [{ fn: "mean", column: "sales" }] })[0].from, /called avg/, "a name that goes is seen"); }
// every column kept is what an empty setting means already
assert.deepEqual(readProposal(D("data.filter"), ctx, { settings: { where: [{ column: "sales", op: ">", value: 1 }], columns: columns.map((c) => c.name) } }).params, { where: [{ column: "sales", op: ">", value: 1 }] });

// ---- what a proposal changes, for a person
const f = D("stats.aggregate"), before = { group_by: ["product"], aggregates: [{ fn: "count" }] }, after = withSettings(before, { group_by: ["region"] });
assert.deepEqual(before.group_by, ["product"], "the settings of the step stay as they are");
const ch = settingChanges(f, before, after);
assert.equal(ch.length, 1);
assert.deepEqual([ch[0].key, ch[0].from, ch[0].to], ["group_by", "product", "region"]);
assert.deepEqual(settingChanges(f, before, before), []);
assert.ok(changesHTML([{ key: "a", name: "<b>", from: "<i>", to: "\"&" }]).includes("&lt;b&gt;"), "names stay text");
assert.ok(changesHTML(ch, ["group_by"]).includes("chosen by the app"));
assert.ok(averaged("unit_price") && !averaged("sales"));
assert.ok(Array.isArray(readWish("average sales", columns)));
console.log(`propose.test OK (${n} proposals over ${defs.length} step types)`);
