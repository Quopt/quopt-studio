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
// node app/workspace/tests/code-steps.test.mjs — going through the code of a Python step line
// by line (owner, 2026-12-23); the Worker's side is in python/tests/test_steptrace.py.
import assert from "node:assert/strict";
import { varsAt, startAt, whatHappened, traceHTML, traceFacts } from "../code-steps.js";

const v = (text, kind = "number") => ({ kind, text });
const trace = { code: "t = 0\ndef f(a):\n    return a\nfor i in data['x']:\n    t = t + f(i)\n# end\nresult = {'t': [t], 'b': data['<b>']}", times: { 1: 1, 2: 1, 3: 30, 4: 31, 5: 30, 7: 1 }, cut: true, printed: "",
  lines: [{ line: 1, part: null, nth: 1, set: { t: v("0") } }, { line: 3, part: "f", nth: 1, set: { a: v("4") } }, { line: 5, part: null, nth: 1, set: { t: v("4") } }, { line: 7, part: null, nth: 1, since: { t: v("90") }, set: {}, error: "KeyError: '<b>'" }],
  error: { line: 7, text: "KeyError: '<b>'" }, inputs: { data: { schema: [{ name: "x", type: "number" }], rows: [[4], [1 / 3]], num_rows: 30 } } };
assert.equal(startAt(trace), 3); assert.equal(startAt({ ...trace, error: null }), 0);
assert.deepEqual(varsAt(trace, 0), { t: { ...v("0"), now: true } });
assert.deepEqual(Object.keys(varsAt(trace, 1)), ["a"]); // a function sees its own variables
assert.equal(varsAt(trace, 3).t.text, "90"); // what the rest of the loop did
assert.match(whatHappened(trace, 2), /Line 5 \(time 1 of 30\) made or changed t\./);
assert.equal(whatHappened(trace, 3), "Line 7 went wrong.");
const h = traceHTML(trace, 3);
assert.ok(h.includes("KeyError: &#39;&lt;b&gt;&#39;") && !h.includes("<b>']"), "escaped");
assert.ok(h.includes("0.33333333<") && !/ style=|undefined|NaN/.test(h));
assert.ok(traceHTML({ ...trace, lines: [], times: {} }, 0).includes("The code did not start."));
const f = traceFacts(trace);
assert.equal(f.error.line, 7); assert.match(f.error.code, /^result = /); assert.deepEqual(f.never_ran, []); assert.deepEqual(f.inputs.data, { columns: ["x (number)"], num_rows: 30 });
console.log("code-steps: a trace as a picture of one moment and as facts for the assistant");
