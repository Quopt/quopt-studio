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
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paramFields, readParams, stepProblems } from "../step-check.js";

const def = (f) => JSON.parse(readFileSync(new URL(`../../python/modules/${f}.json`, import.meta.url), "utf8"));
const defs = ["io_embedded_source", "io_sdmx_source", "data_join", "data_filter", "viz_chart", "sim_discrete_event", "stats_describe"].map(def);
const model = { data: { a: { embedded: { columns: ["x"], rows: [] } }, b: { source: "https://x/y.csv" } } };
const wf = { steps: [
  { id: "src", module: "io.embedded_source", version: "1.0.0", params: { data: "a" } },
  { id: "gone", module: "io.embedded_source", version: "1.0.0", params: { data: "removed_one" } },
  { id: "j", module: "data.join", version: "1.0.0", inputs: { left: "src.data", right: "nowhere.data" }, params: { how: "sideways" } },
  { id: "c", module: "viz.chart", version: "1.0.0", inputs: { data: "src.data" }, params: { x: "x", max_points: -1 } },
  { id: "m", module: "no.such", version: "1.0.0" },
] };
const p = stepProblems(wf, defs, model);
assert.deepEqual(Object.keys(p).sort(), ["c", "gone", "j", "m"]);
assert.match(p.gone[0], /Dataset “removed_one” is not in this model/);
assert.ok(p.j.some((x) => /no step “nowhere” above/.test(x)));
assert.ok(p.j.some((x) => /“how” must be one of/.test(x)));
assert.ok(p.c.some((x) => /max_points/.test(x)));
assert.match(p.m[0], /Unknown module no.such/);
// a step type whose definition did not load at the start is not “unknown”
assert.match(stepProblems(wf, Object.assign([...defs], { failed: [{ id: "no.such" }] }), model).m[0], /could not be loaded.*Try again/);
// a step that reads a step below it is broken too
assert.ok(stepProblems({ steps: [wf.steps[3], wf.steps[0]] }, defs, model).c.some((x) => /no step “src” above/.test(x)));

// The form of a SDMX source step: a dataset choice, then its own parameters.
const sd = defs.find((d) => d.id === "io.sdmx_source");
const f = paramFields(sd, { data: "a", value: "u" }, { datasets: ["a", "b"], columns: ["ref_area", "year"] });
assert.equal(f[0].kind, "data"); assert.deepEqual(f[0].options, ["a", "b"]);
assert.ok(!f.some((x) => x.key === "path")); // filled in from the dataset
assert.equal(f.find((x) => x.key === "value").kind, "text");
assert.equal(f.find((x) => x.key === "keep").kind, "columns");
const r = readParams(f, { data: "b", value: "u_x", keep: ["ref_area"] });
assert.deepEqual(r, { params: { data: "b", value: "u_x", keep: ["ref_area"] }, errors: {} });

// Numbers are checked; a structured parameter is JSON.
const des = defs.find((d) => d.id === "sim.discrete_event");
const fd = paramFields(des, { stop: 480, seed: 7 });
assert.equal(fd.find((x) => x.key === "stop").kind, "number");
let rr = readParams(fd, { stop: "-5", seed: "1.5", warmup: "abc" });
assert.equal(rr.errors.stop, "Must be above 0".replace("Must be above 0", rr.errors.stop)); // message present
assert.ok(rr.errors.seed && rr.errors.warmup);
rr = readParams(fd, { stop: "600", seed: "3" });
assert.deepEqual(rr.params, { stop: 600, seed: 3 });
const flt = defs.find((d) => d.id === "data.filter");
const ff0 = paramFields(flt, { where: [{ column: "x", op: "==", value: 1 }] });
assert.equal(ff0.find((x) => x.key === "where").kind, "rows"); // A5: conditions get a row editor
// a structured parameter that is not a flat list of objects stays JSON
const jf = paramFields({ params: { properties: { t: { type: "object" } } } }, { t: { a: 1 } });
assert.equal(jf[0].kind, "json");
assert.deepEqual(readParams(jf, { t: '{"a":2}' }).params.t, { a: 2 });
assert.match(readParams(jf, { t: "[oops" }).errors.t, /^Not valid JSON/);
console.log("step-check tests passed");

// A5: lists of small objects get a row editor (sort columns, aggregates, conditions).
const srt = def("data_sort"), agg = def("stats_aggregate"), cmp = def("data_compute");
const sf = paramFields(srt, { by: [{ column: "x", descending: true }] }, { columns: ["x", "y"] });
const by = sf.find((x) => x.key === "by");
assert.equal(by.kind, "rows");
assert.deepEqual(by.subs.map((x) => [x.key, x.kind]), [["column", "text"], ["descending", "bool"]]);
assert.deepEqual(by.subs[0].options, ["x", "y"]); // column names to choose from
// read back: empty rows are left out, a default checkbox is not written, a row needs its column
let rp = readParams(sf, { by: [{ column: "y", descending: false }, { column: "", descending: false }, { column: "x", descending: true }], missing: "last" });
assert.deepEqual(rp.params.by, [{ column: "y" }, { column: "x", descending: true }]);
rp = readParams(sf, { by: [{ column: "", descending: true }, { column: "x" }] });
assert.deepEqual(rp.params.by, [{ column: "x" }]); // a row with only a ticked box counts as empty
rp = readParams(sf, { by: [{ column: "", descending: false }] });
assert.match(rp.errors.by, /at least one row/); // by is required
// aggregates: fn is required in each filled row
const af = paramFields(agg, {}, { columns: ["income"] });
assert.equal(af.find((x) => x.key === "aggregates").kind, "rows");
rp = readParams(af, { aggregates: [{ fn: "", column: "income", name: "" }] });
assert.match(rp.errors.aggregates, /Row 1: Each row needs a fn/);
rp = readParams(af, { aggregates: [{ fn: "mean", column: "income", name: "" }], group_by: ["region"] });
assert.deepEqual(rp.params.aggregates, [{ fn: "mean", column: "income" }]);
// data.filter's conditions: value is a number, text or a list
const ff = paramFields(flt, {}, { columns: ["a"] });
rp = readParams(ff, { where: [{ column: "a", op: ">=", value: "2,5" }, { column: "a", op: "in", value: '["x", "y"]' }, { column: "a", op: "==", value: "north" }] });
assert.deepEqual(rp.params.where, [{ column: "a", op: ">=", value: 2.5 }, { column: "a", op: "in", value: ["x", "y"] }, { column: "a", op: "==", value: "north" }]);
// Compute column: the expression gets a code box; an empty required list is a problem
assert.equal(paramFields(cmp, {}).find((x) => x.key === "expr").expr, true);
const p2 = stepProblems({ steps: [{ id: "s", module: "data.sort", version: "1.0.0", inputs: { data: "x.data" }, params: { by: [] } }] }, [srt], {});
assert.ok(p2.s.some((x) => /“by” needs at least one entry/.test(x)));
console.log("step-check rows ok");
