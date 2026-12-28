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
// node app/workspace/tests/run-estimate.test.mjs
import assert from "node:assert/strict";
import { durationText, estimateRun, learnRates, sharesOf } from "../run-estimate.js";

const steps = [{ id: "a", module: "io.csv_source" }, { id: "f", module: "data.filter", inputs: { data: "a.data" } }, { id: "j", module: "data.join", inputs: { left: "f.data", right: "a.data" } }];
const rows = () => 2e6;
assert.deepEqual(estimateRun(steps, rows).steps.map((s) => s.seconds), [6, 6, 12]);
assert.deepEqual(estimateRun(steps, rows, { "data.join": 10 }, { f: 0.5 }).steps.map((s) => s.seconds), [6, 6, 30]);
assert.equal(estimateRun(steps, () => null), null, "no estimate without the number of rows");
assert.deepEqual(learnRates({ x: 2 }, [{ module: "x", rows_in: 1e6, seconds: 4 }, { module: "y", rows_in: 100, seconds: 1 }, { module: "z", rows_in: 0, rows_out: 5e5, seconds: 1 }]), { x: 3, z: 2 });
assert.deepEqual(sharesOf([{ id: "f", rows_in: 10, rows_out: 5 }, { id: "s", rows_in: 0, rows_out: 9 }]), { f: 0.5 });
assert.deepEqual([70, 200, 7300, 90000].map(durationText), ["about a minute", "about 3 minutes", "about 2 hours", "about 25 hours"]);
console.log("run-estimate tests passed");
