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
// node app/workspace/tests/column-names.test.mjs — readable names for difficult columns (ROADMAP A49).
import assert from "node:assert/strict";
import * as N from "../column-names.js";
import { checkModel, serializeModel, parseModel } from "../model-file.js";

const COL = "ALLSKY_SFC_SW_DWN", SUN = "Sunshine per day";
const model = () => ({ qs_model: "1.0", id: "m", title: "M", version: 1, data: {
  sun: { embedded: { columns: ["date", COL, "T2M", "place"], rows: [["2025-01-01", 1, 2, "a"]] }, column_names: { [COL]: { name: SUN, from: "user" }, T2M: { name: "Temperature", from: "source" }, gone: { name: "Old one", from: "user" } } },
  other: { embedded: { columns: ["place", COL, "value"], rows: [["a", 3, 4]] }, column_names: { value: { name: "People", from: "source" } } },
}, pipeline: { schema_version: "1.0", id: "p", title: "P", steps: [] } });
const m = model();
const src = { id: "src", module: "io.embedded_source", params: { data: "sun" } }, two = { id: "two", module: "io.embedded_source", params: { data: "other" } };
const names = (step, columns, mod = m) => N.readableNames(`${step.id}.${step.module === "viz.chart" ? "series" : "data"}`, columns, { wf: { steps: [src, two, ...(step === src ? [] : [step])] }, model: mod, mem: {}, defs: [] });
const st = (module, params = {}, inputs = { data: "src.data" }) => ({ id: "s", module, params, inputs });

// a source, and the steps that hand a column on as it is
assert.deepEqual(names(src, ["date", COL, "T2M"]), { [COL]: SUN, T2M: "Temperature" });
for (const x of ["data.filter", "data.sort", "data.missing", "data.head", "data.distinct", "data.cast", "viz.table", "viz.chart"]) assert.deepEqual(names(st(x), [COL]), { [COL]: SUN }, x);
// a column that is calculated, changed or renamed on the way has no name of the dataset any more
assert.deepEqual(names(st("data.compute", { name: COL, expr: "1" }), [COL, "T2M"]), { T2M: "Temperature" });
assert.deepEqual(names(st("data.recode", { column: COL }), [COL]), {});
assert.deepEqual(names(st("harm.unit", { columns: [COL], replace: true }), [COL, "T2M"]), { T2M: "Temperature" });
assert.deepEqual(names(st("data.select", { columns: [{ column: "T2M", rename: COL }, { column: COL, rename: "sun" }] }), [COL, "sun"]), {});
assert.deepEqual(names(st("data.select", { columns: [{ column: "date" }] }), [COL]), { [COL]: SUN });
assert.deepEqual(names(st("ts.forecast"), [COL]), {}); // a step that is not known to hand it on
assert.deepEqual(names(st("data.unpivot", { keep: ["T2M"] }), ["T2M", "value", COL]), { T2M: "Temperature" });
// a mean of a named column says so; a name of the person's own in the step stands
const agg = st("stats.aggregate", { group_by: ["T2M"], aggregates: [{ fn: "mean", column: COL }, { fn: "count", column: COL }, { fn: "max", column: COL, name: "top" }] });
assert.deepEqual(names(agg, ["T2M", `mean_${COL}`, `count_${COL}`, "top"]), { T2M: "Temperature", [`mean_${COL}`]: `${SUN}, average` });
assert.deepEqual(names(st("viz.chart", { x: "T2M", per: "value", calc: "mean", type: "band" }), ["T2M", COL, `${COL}_min`]), { T2M: "Temperature", [COL]: SUN, [`${COL}_min`]: `${SUN}, lowest` });
assert.deepEqual(names(st("viz.chart", { x: "T2M", per: "value", calc: "count" }), ["T2M", COL]), { T2M: "Temperature" });
// two tables: the second one's column has the suffix, and its own name (none here)
const both = { left: "src.data", right: "two.data" }, join = st("data.join", { on: ["place"] }, both);
assert.deepEqual(names(join, ["place", COL, `${COL}_right`, "value"]), { [COL]: SUN, value: "People" });
// stacked tables that do not agree about a column: the original name
assert.deepEqual(names(st("data.stack", {}, { data: "src.data", data2: "two.data" }), [COL, "T2M", "value"]), { T2M: "Temperature", value: "People" });
const agree = model(); agree.data.other.column_names[COL] = { name: SUN, from: "user" };
assert.deepEqual(names(st("data.stack", {}, { data: "src.data", data2: "two.data" }), [COL], agree), { [COL]: SUN });
agree.data.other.column_names[COL].name = "Something else";
assert.deepEqual(names(st("data.stack", {}, { data: "src.data", data2: "two.data" }), [COL], agree), {});
// steps in a circle and a dataset that is gone end without an error
assert.deepEqual(N.readableNames("a.data", ["x"], { wf: { steps: [{ id: "a", module: "data.sort", inputs: { data: "b.data" } }, { id: "b", module: "data.sort", inputs: { data: "a.data" } }] }, model: m, defs: [] }), {});
assert.deepEqual(N.readableNames("s.data", ["x"], { wf: { steps: [{ id: "s", module: "io.csv_source", params: { data: "nope" } }] }, model: m, defs: [] }), {});
// long and branching pipelines stay quick
const long = { steps: [src, ...Array.from({ length: 300 }, (_, i) => ({ id: `j${i}`, module: "data.join", params: { on: [COL] }, inputs: { left: i ? `j${i - 1}.data` : "src.data", right: i ? `j${i - 1}.data` : "src.data" } }))] }, t0 = Date.now();
assert.deepEqual(N.readableNames("j20.data", [COL], { wf: long, model: m, mem: {}, defs: [] }), { [COL]: SUN });
assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);

// the same readable name twice, or a readable name that is another column's own name
assert.deepEqual(N.tellApart({ a: "Rate", b: "rate", c: "Year", d: "e" }, ["a", "b", "c", "d", "e"]), { a: "Rate (a)", b: "rate (b)", c: "Year", d: "e (d)" });
assert.equal(N.columnNamed("sunshine per day", [COL, "T2M"], { [COL]: SUN }), COL);
assert.equal(N.columnNamed("t2m", [COL, "T2M"], {}), "T2M");
assert.equal(N.columnNamed("rate", ["a", "b"], { a: "Rate", b: "Rate" }), null);

// what the source says: not when it says no more than the column, and never over a person's name
const e = { source: "https://x", column_names: { A1: { name: "Mine", from: "user" }, B1: { name: "Was", from: "source" } } };
assert.equal(N.keepSourceNames(e, { A1: "Theirs", B1: " Now  <b>new</b> ", home_country: "Home country", C1: "" }), true);
assert.deepEqual(e.column_names, { A1: { name: "Mine", from: "user" }, B1: { name: "Now new", from: "source" } });
assert.equal(N.keepSourceNames(e, { B1: "Now new" }), false);
// a removed name of the source does not come back by itself, only when a person asks for the source's names
N.setName(e, "B1", ""); assert.equal(N.nameIn(e, "B1"), null); assert.equal(N.keepSourceNames(e, { B1: "Now new" }), false);
assert.equal(N.keepSourceNames(e, { A1: "Theirs", B1: "Now new" }, { again: true }), true); assert.equal(N.nameIn(e, "B1"), "Now new"); assert.equal(N.nameIn(e, "A1"), "Mine");
const own = { embedded: {} }; N.setName(own, "A1", "Mine"); N.setName(own, "A1", ""); assert.equal("column_names" in own, false);
assert.deepEqual(N.dimensionTitles([{ id: "Sex", title: "Sex" }, { id: "BoL", title: "Type of  house" }]), { BoL: "Type of house, code", BoL_title: "Type of house" });
assert.equal(N.withUnit("Life expectancy", "years"), "Life expectancy (years)");
assert.equal(N.withUnit("Life expectancy (years)", "years"), "Life expectancy (years)");
const odd = {}; N.setName(odd, "__proto__", "Odd"); assert.equal(N.nameIn(odd, "__proto__"), "Odd"); assert.equal(N.nameIn(odd, "toString"), null);

// the model file: kept when saved, checked, and nothing changes for a file without names
assert.deepEqual(checkModel(model()), []);
assert.deepEqual(parseModel(serializeModel(model())).model.data.sun.column_names, model().data.sun.column_names);
const bad = model(); bad.data.sun.column_names = { a: { name: "", from: "source" }, b: { name: "x", from: "guess" } };
assert.equal(checkModel(bad).filter((x) => /column_names/.test(x)).length, 2);
const old = model(); delete old.data.sun.column_names; delete old.data.other.column_names;
assert.deepEqual(checkModel(old), []); assert.ok(!serializeModel(old).includes("column_names")); assert.deepEqual(names(src, [COL], old), {});

// proposals of a language model
for (const c of [COL, "T2M", "value", "V12", "unempl_rt", "OBS_VALUE"]) assert.ok(N.isDifficult(c), c);
for (const c of ["date", "year", "home_country", "Population", "income"]) assert.ok(!N.isDifficult(c), c);
assert.deepEqual(N.readProposals({ names: [{ column: COL, name: SUN }, { column: "x", name: "Not asked" }, { column: "T2M", name: "" }] }, [COL, "T2M"]), { [COL]: SUN });
assert.deepEqual(N.readProposals(null, [COL]), {});
assert.ok(N.proposalMessages({ title: "Weather" }, [{ name: COL, type: "number", examples: [1, 2] }])[1].content.includes(COL));
// a simpler name where the source's own name is technical: never over a name of the person, and the unit stays
const NASA = "All Sky Surface Shortwave Downward Irradiance (kW-hr/m^2/day)";
const tech = { source: "https://x", column_names: { [COL]: { name: NASA, from: "source" }, A: { name: "Mine", from: "user" }, B: { name: "Chosen", from: "model" }, GONE: { name: "", from: "user" } } };
assert.deepEqual(N.toPropose(tech, [COL, "A", "B", "GONE", "T2M", "year"]), [COL, "T2M"]);
const ask = [{ name: COL, source: NASA }];
assert.ok(N.proposalMessages({ title: "Weather" }, ask)[1].content.includes(`the source describes it as: ${NASA}`));
const said = (name, list = ask) => N.readProposals({ names: [{ column: COL, name }] }, list)[COL];
assert.equal(said(SUN), `${SUN} (kW-hr/m^2/day)`); assert.equal(said(`${SUN} (kW-hr/m^2/day)`), `${SUN} (kW-hr/m^2/day)`); assert.equal(said(`${SUN} (kWh)`), `${SUN} (kW-hr/m^2/day)`);
assert.equal(said(NASA), undefined); assert.equal(said("All sky surface shortwave downward irradiance"), undefined); assert.equal(said(""), undefined);
// asking for the names of the source again: also in the place of an accepted proposal, not of a typed name
N.setName(tech, COL, SUN, "model"); assert.equal(N.keepSourceNames(tech, { [COL]: NASA, A: "Theirs" }), false);
assert.equal(N.keepSourceNames(tech, { [COL]: NASA, A: "Theirs" }, { again: true }), true); assert.equal(N.nameIn(tech, COL), NASA); assert.equal(N.nameIn(tech, "A"), "Mine");
console.log("column-names: all passed");
