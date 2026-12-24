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
// Refresh a stored table (ADR-0042): what may be refreshed, what changes, and replacing it.
//   node app/workspace/tests/refresh.test.mjs
import assert from "node:assert/strict";
import * as R from "../refresh.js";
import { checkModel, parseModel, serializeModel } from "../model-file.js";
import { calcRefusal } from "../story.js";

const recipe = () => ({ data: { raw: { title: "Raw", source: "https://example.org/raw.csv" } }, steps: [{ id: "a", module: "io.csv_source", version: "1.0.1", params: { data: "raw" } }, { id: "b", module: "data.head", version: "1.0.0", inputs: { data: "a.data" }, params: { n: 5 } }] });
const model = (over = {}) => ({ qs_model: "1.0", id: "m", title: "M", version: 1, data: { t: { title: "T", licence: "CC BY 4.0", embedded: { columns: ["area", "year", "v"], rows: [["N", 2025, 1], ["N", 2026, 2], ["S", 2025, 3]] }, refresh: recipe(), retrieved: "2026-01-02", ...over } },
  pipeline: { id: "m", steps: [{ id: "s", module: "io.embedded_source", version: "1.0.0", params: { data: "t" } }] } });
const errs = (over) => R.checkRefresh(model(over)).join(" | ");

// ---- what may be refreshed
assert.equal(errs(), ""); assert.deepEqual(checkModel(model()).filter((x) => /refresh|retrieved/.test(x)), []);
assert.deepEqual(R.refreshOf(model(), "t"), { name: "t", title: "T", can: true, from: ["Raw"], retrieved: "2026-01-02", recipe: true });
assert.throws(() => R.refreshOf(model(), "x"), /no data named 'x'/);
const no = (over) => R.refreshOf(model(over), "t").why;
assert.match(no({ refresh: undefined }), /no source or recipe/);
assert.match(no({ refresh: undefined, embedded_from: "upload:sales.csv" }), /the file sales\.csv on a computer/);
assert.match(no({ refresh: undefined, embedded_from: "https://x.org/a?b=1" }), /https:\/\/x\.org\/a, but the selection/);
const live = model({ embedded: undefined, refresh: undefined, source: "https://example.org/raw.csv" }); delete live.data.t.embedded; delete live.data.t.refresh;
assert.match(R.refreshOf(live, "t").why, /not stored/);
// wrong or unsafe: ignored, with a message; the table itself stays usable
for (const [change, says] of [
  [() => 3, /needs data and steps/], [() => [], /needs data and steps/], [(r) => ({ ...r, steps: [] }), /needs data and steps/],
  [(r) => { r.steps[1].module = "script.python"; return r; }, /may not use/], [(r) => { r.steps[1].module = "data.sql"; return r; }, /may not use/], [(r) => { r.steps[1] = null; return r; }, /may not use/],
  [(r) => { r.steps[0].params = { path: "https://evil.example/x.csv" }; return r; }, /setting 'path'/], [(r) => { r.steps[1].params.code = "x"; return r; }, /setting 'code'/],
  [(r) => { r.data.raw.source = "upload:a.csv"; return r; }, /file on a computer/], [(r) => { r.data = { raw: { embedded: { columns: ["a"], rows: [] } } }; return r; }, /names no source/],
  [(r) => { r.steps = Array.from({ length: 41 }, () => r.steps[0]); return r; }, /more than 40/], [(r) => { r.steps[0].params.data = "nope"; return r; }, /is not right/],
]) { const refresh = change(recipe()); assert.match(errs({ refresh }), says); assert.match(errs({ refresh }), /it is ignored/); assert.equal(R.refreshOf(model({ refresh }), "t").can, false); }
assert.match(errs({ retrieved: "yesterday" }), /retrieved must be a date/); assert.equal(R.refreshOf(model({ retrieved: "yesterday" }), "t").retrieved, null);
// kept by open and save; a recorded source is not a live source, so a story may still calculate by itself
const again = parseModel(serializeModel(model())).model; assert.deepEqual(again.data.t.refresh, recipe()); assert.equal(again.data.t.retrieved, "2026-01-02");
assert.equal(calcRefusal(model()), calcRefusal(model({ refresh: undefined })));

// ---- storing a table keeps the source and the selection
const kept = R.refreshFrom("h", { title: "H", source: "https://example.org/h.csv", bytes: 5, fingerprint: "x", columns: [{ name: "a" }], licence: "CC0-1.0" }, { module: "io.csv_source", version: "1.0.1", params: { data: "old", delimiter: ";" } });
assert.deepEqual(kept, { data: { h: { title: "H", source: "https://example.org/h.csv", licence: "CC0-1.0" } }, steps: [{ id: "read", module: "io.csv_source", version: "1.0.1", params: { data: "h", delimiter: ";" } }] });
assert.equal(R.refreshFrom("h", { title: "H", source: "upload:h.csv" }, { module: "io.csv_source", version: "1.0.1", params: {} }), null);

// ---- what changes
const old = model().data.t.embedded, cmp = (rows, columns = ["area", "year", "v"], o = {}) => R.compareTables(old, { columns, rows }, o);
let c = cmp([["S", 2025, 3], ["N", 2026, 2], ["N", 2025, 1]]);
assert.ok(R.isSame(c)); assert.deepEqual(c.embedded.rows, old.rows, "another order is no change and the order stays"); assert.deepEqual(c.key, ["area", "year"]);
c = cmp([[1.5, "N", 2025], [12, "N", 2026], [7, "E", 2025]], ["v", "area", "year"]);
assert.deepEqual([c.changed, c.added, c.removed, c.same, c.rows_now, c.rows_new], [2, 1, 1, 0, 3, 3]);
assert.deepEqual(c.largest[0], { row: { area: "N", year: 2026 }, column: "v", was: 2, becomes: 12, difference: 10 }); assert.equal(c.largest[1].difference, 0.5);
assert.deepEqual([c.examples_added, c.examples_removed], [[{ area: "E", year: 2025 }], [{ area: "S", year: 2025 }]]);
assert.deepEqual(c.embedded.rows, [["N", 2025, 1.5], ["N", 2026, 12], ["E", 2025, 7]], "columns in the order of the table, new rows last");
assert.equal(cmp([["N", 2025, 1 + 1e-13], ["N", 2026, 2], ["S", 2025, null]]).changed, 1, "a rounding hair is no change, a missing figure is");
assert.match(cmp([["N", 1]], ["area", "v"]).why, /other columns/); assert.match(cmp([]).why, /no rows/); assert.equal(R.isSame(cmp([])), false);
const twice = R.compareTables({ columns: ["a"], rows: [["x"], ["x"]] }, { columns: ["a"], rows: [["x"]] }); assert.deepEqual([twice.removed, twice.added, twice.changed], [1, 0, 0]);

// ---- replacing
let m = model(); c = cmp([["N", 2025, 9], ["N", 2026, 2], ["S", 2025, 3]]);
assert.deepEqual(R.replaceTable(m, "t", c, "2026-12-24"), { name: "t", rows: 3, added: 0, removed: 0, changed: 1, retrieved: "2026-12-24" });
assert.equal(m.data.t.embedded.rows[0][2], 9); assert.deepEqual([m.data.t.title, m.data.t.licence, m.data.t.retrieved], ["T", "CC BY 4.0", "2026-12-24"]); assert.deepEqual(m.data.t.refresh, recipe());
assert.throws(() => R.replaceTable(m, "t", cmp([]), "2026-12-24"), /no rows/);
// a variant on a row that goes away
const variants = { up: { of: "t", key: ["area", "year"], changes: [{ match: { area: "S", year: 2025 }, column: "v", was: 3, value: 4 }] } };
c = cmp([["N", 2025, 1], ["N", 2026, 2]], undefined, { variants, name: "t" });
assert.deepEqual(c.variants_lost, ["up"]); m = model(); assert.throws(() => R.replaceTable(m, "t", c, "2026-12-24"), /variant up/); assert.equal(m.data.t.embedded.rows.length, 3);
assert.equal(cmp([["N", 2025, 5], ["N", 2026, 2], ["S", 2025, 3]], undefined, { variants, name: "t" }).variants_lost, undefined);
console.log("refresh: what may be refreshed, what changes, replacing and variants ok");
