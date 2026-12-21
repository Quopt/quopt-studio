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
// System dynamics helpers (ROADMAP 7i). Run: node app/workspace/tests/sd.test.mjs
import assert from "node:assert/strict";
import { influenceGraph, feedbackLoops, describeModel } from "../sd.js";

// name, kind, group, units, reads
const rows = [
  ["susceptible", "stock", "", "", "infection"], ["infected", "stock", "", "", "infection, recovery"], ["recovered", "stock", "", "", "recovery"],
  ["infection", "flow", "", "", "contact_effect, infected, population, susceptible"], ["recovery", "flow", "", "", "infected"],
  ["infected_fraction", "aux", "", "", "infected, population"], ["perceived", "smooth", "", "", "infected_fraction"],
  ["contact_effect", "table", "", "", "perceived"], ["population", "constant", "", "", ""],
];
const g = influenceGraph(rows);
assert.deepEqual([...g.get("infection")].sort(), ["infected", "susceptible"]);
const loops = feedbackLoops(rows);
const keys = loops.map((l) => l.variables.join(">"));
assert.ok(keys.includes("infected>infection"));           // reinforcing: more ill, more infections
assert.ok(keys.includes("infected>recovery"));            // balancing: more ill, more recoveries
assert.ok(keys.includes("infection>susceptible"));        // balancing: depletion
assert.ok(keys.includes("contact_effect>infection>infected>infected_fraction>perceived")); // behavioural response
assert.equal(new Set(keys).size, keys.length);
assert.deepEqual(loops.find((l) => l.variables.length === 5).stocks, ["infected"]);
const d = describeModel(rows);
assert.match(d.text, /3 stocks, 2 flows, 1 auxiliary, 1 table, 1 smooth, 1 constant/);
assert.match(d.text, /4 feedback loop/);
assert.equal(feedbackLoops([["a", "aux", "", "", ""]]).length, 0);
console.log("sd tests passed");
