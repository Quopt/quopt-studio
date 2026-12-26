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
// Run: node app/workspace/tests/step-types.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { loadStepTypes, notLoadedText, typeOfFile } from "../step-types.js";

// the id of every definition file can be told from its name, for when the file cannot be read
const dir = new URL("../../python/modules/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
assert.ok(files.length > 100);
for (const f of files) assert.equal(typeOfFile(`app/python/modules/${f}`), JSON.parse(readFileSync(new URL(f, dir), "utf8")).id);

// a file refused twice loads at the third try; a file that stays away is named, the others stay
const tries = {};
const get = (down) => async (f) => { tries[f] = (tries[f] ?? 0) + 1; if (tries[f] <= (down[f] ?? 0)) throw new Error("Failed to fetch"); return { id: typeOfFile(f) }; };
const list = ["m/data_sort.json", "m/viz_chart.json", "m/sim_monte_carlo.json"];
const one = await loadStepTypes(list, get({ "m/data_sort.json": 2, "m/viz_chart.json": 99 }), new Map(), [1, 1, 1]);
assert.deepEqual([...one.byFile.values()].map((d) => d.id), ["data.sort", "sim.monte_carlo"]);
assert.deepEqual(one.failed, [{ id: "viz.chart", file: "m/viz_chart.json", error: "Failed to fetch" }]);
assert.deepEqual([tries["m/data_sort.json"], tries["m/viz_chart.json"], tries["m/sim_monte_carlo.json"]], [3, 4, 1]);
assert.match(notLoadedText(one.failed), /^This step type could not be loaded: viz\.chart \(Failed to fetch\)\. Steps of this type cannot run/);
assert.match(notLoadedText(list.map((f) => ({ id: typeOfFile(f), error: "HTTP 503" }))), /^3 step types could not be loaded: data\.sort, viz\.chart, sim\.monte_carlo/);

// trying again asks only for what is missing, and keeps the order of the files
const two = await loadStepTypes(list, get({}), one.byFile, [1]);
assert.deepEqual([...two.byFile.values()].map((d) => d.id), ["data.sort", "viz.chart", "sim.monte_carlo"]);
assert.equal(two.failed.length, 0);
assert.equal(tries["m/data_sort.json"], 3);

// the one file the page reads holds exactly the definition files (run tools/bundle_step_types.py after a change)
const read = (f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"));
assert.deepEqual(read("../step-types.json").files, Object.fromEntries(files.map((f) => [f, read(f)])), "python/step-types.json is behind: run python app/tools/bundle_step_types.py");
// every step type has one short sentence for the lists (owner, 2026-12-26)
for (const f of files) { const t = read(f).summary; assert.ok(t && t.length <= 70 && /[.?]$/.test(t), `${f}: summary, one sentence of at most 70 characters: ${t}`); }
console.log("step type tests passed");
