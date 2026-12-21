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
// node app/workspace/tests/run-plan.test.mjs
import assert from "node:assert/strict";
import { planStops, stopWorkflow, maxGap } from "../run-plan.js";

const defs = {
  "io.embedded_source": { kind: "source", params: { properties: {} } },
  "sim.world3": { kind: "simulation", params: { properties: { year_min: { default: 1900 }, year_max: { default: 2100 } } } },
  "data.head": { kind: "streaming", params: { properties: {} } },
};
const find = (id) => defs[id];
const wf = { id: "w", steps: [{ id: "c", module: "io.embedded_source" }, { id: "t", module: "io.embedded_source" }, { id: "w3", module: "sim.world3", params: { year_max: 2100 } }, { id: "h", module: "data.head" }] };
const stops = planStops(wf.steps, find);
assert.deepEqual(stops.map((s) => s.key), ["c", "t", "w3@1925", "w3@1950", "w3@1975", "w3@2000", "w3@2025", "w3@2050", "w3@2075", "w3@2100", "h"]);
const one = stopWorkflow(wf, stops[4]);
assert.equal(one.steps.length, 3);
assert.equal(one.steps[2].params.year_max, 1975);
assert.equal(wf.steps[2].params.year_max, 2100, "the model is not changed");
assert.deepEqual(planStops([{ id: "w", module: "sim.world3", params: { year_min: 1900, year_max: 1930 } }], find).map((s) => s.year), [1925, 1930]);
assert.equal(maxGap([0, 16, 32, 140, 156], 1000), 108);
assert.equal(maxGap([0, 500, 1700, 1716], 2000), 1200, "a gap that ends inside the window counts");
assert.equal(maxGap([0, 500, 900, 2500, 2516], 3000), 1600);
console.log("run-plan tests passed");
