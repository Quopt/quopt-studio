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
import { describeProcesses, scriptText, summaryFacts } from "../des.js";

const S = [
  ["source", "patient", "", "arrive", "", "", "exp(4)", "", "", "first at 0", "Walk-in patients"],
  ["resource", "desk", "", "", "", "1", "", "", "", "", "Reception"],
  ["resource", "doctor", "", "", "", "3", "", "", "", "", ""],
  ["step", "patient", "check_in", "seize", "desk", "1", "", "", "", "1", ""],
  ["step", "patient", "register", "hold", "", "", "uniform(1, 3)", "", "", "2", ""],
  ["step", "patient", "leave_desk", "release", "desk", "1", "", "", "", "3", ""],
  ["step", "patient", "triage", "branch", "", "", "", "see_nurse", "0.3", "4", ""],
  ["step", "patient", "done", "leave", "", "", "", "", "", "5", ""],
];
assert.equal(scriptText(S, "patient"), "check_in: wait for desk; register: take uniform(1, 3); leave_desk: free desk; triage: with 30% go to see_nurse; done: leave");
const d = describeProcesses(S, { timeUnit: "minute" });
assert.match(d.text, /^A discrete event model with 1 process\(es\), 2 resource\(s\) and 1 arrival stream\(s\); time in minutes\./);
assert.match(d.text, /patient every exp\(4\)/);
assert.match(d.text, /desk × 1, doctor × 3/);
assert.deepEqual(d.resources, [{ name: "desk", capacity: 1 }, { name: "doctor", capacity: 3 }]);

const cols = ["kind", "name", "capacity", "count", "utilisation", "mean_queue", "max_queue", "mean_wait", "p90_wait", "mean_time_in_system", "p90_time_in_system"];
const rows = [["resource", "desk", 1, 112, 0.47, 0.16, 2, 0.67, 2.31, NaN, NaN], ["resource", "doctor", 2, 81, 0.98, 6.1, 14, 25.4, 51, NaN, NaN],
  ["process", "patient", NaN, 112, NaN, NaN, NaN, 20.1, 44, 33.2, 60.5]];
const f = summaryFacts(cols, rows, { timeUnit: "minute", entity: "patients" });
assert.equal(f[0], "112 patients (patient) arrived; they spent on average 33.2 minutes in the system (90% within 60.5), of which 20.1 waiting.");
assert.equal(f[1], "The busiest resource is doctor: in use 98% of the time (capacity 2).");
assert.match(f[2], /^The longest waits: doctor 25.4 on average, 90% within 51, at most 14 waiting; desk 0.7/);
assert.match(f[3], /doctor is \(nearly\) always busy/);
console.log("des tests passed");
