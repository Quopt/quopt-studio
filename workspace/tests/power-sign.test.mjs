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
// node app/workspace/tests/power-sign.test.mjs — a minus before a power without brackets: found in
// the formula, not in names, texts or subtractions, and said with both spellings (owner, 2026-12-25).
import assert from "node:assert/strict";
import { signedPowers, powerWarnings, formulaWarnings } from "../power-sign.js";

const found = (t, lang) => signedPowers(t, lang).map((p) => [p.text, p.first, p.after]);
assert.deepEqual(powerWarnings("-z ^ 2", "sd"), ["-z ^ 2 is read here as (-z) ^ 2. Write (-z) ^ 2 or -(z ^ 2)."]);
assert.deepEqual(powerWarnings("np.exp(-x**2 / 2)", "python"), ["-x**2 is read here as -(x**2). Write (-x)**2 or -(x**2)."]);
assert.deepEqual(found("a * -MAX(b, c)^2 + 1", "sd"), [["-MAX(b, c)^2", "(-MAX(b, c))^2", "-(MAX(b, c)^2)"]]);
assert.deepEqual(found("IF -x^2 < 1 THEN -y^4 ELSE 0", "sd").map((x) => x[0]), ["-x^2", "-y^4"]);
assert.deepEqual(found("2 ^ -z ^ 2", "sd").map((x) => x[0]), ["-z ^ 2"]);
// No warning where there is one reading, or both give the same.
for (const t of ["2 ^ -1", "a - b ^ 2", "(-z) ^ 2", "-(z ^ 2)", "-z ^ 3", "f(a) - 2 ^ b", "x ^ 2 - y", "", "-z"]) assert.deepEqual(found(t, "sd"), [], t);
// SQL: words, texts, comments, casts and windows.
assert.deepEqual(found(`SELECT -x ^ 2, a - b ^ 2, '-t ^ 2', "odd -n ^ 2" -- -c ^ 2
FROM t /* -d ^ 2 */ WHERE -sum(v) OVER (ORDER BY i) ** 2 < 0`, "sql").map((x) => x[1]), ["(-x) ^ 2", "(-sum(v) OVER (ORDER BY i)) ** 2"]);
assert.deepEqual(found("-x::DOUBLE ^ 2", "sql").map((x) => x[1]), ["(-x::DOUBLE) ^ 2"]);
// Python: arguments, texts, comments, lines, attributes and column names in backticks.
assert.deepEqual(found("f(**kw)\nf(-1, **kw)\nprint(*a, -1)\ns = '-a ** 2'  # -b ** 2\nt = f\"\"\"-c ** 2\"\"\"\ny = a - b ** 2\nz -= 2 ** 2\n", "python"), []);
assert.deepEqual(found("y = a\n-m.w[0](1) ** 2\nreturn -k ** 2", "python").map((x) => x[0]), ["-m.w[0](1) ** 2", "-k ** 2"]);
assert.deepEqual(found("-`Mean income` ** 2", "python").map((x) => x[1]), ["(-`Mean income`) ** 2"]);
// Per step: what its type marks as a formula, the rows of rules, a query and the equations.
const expr = { params: { properties: { expr: { type: "string", format: "expression" }, name: { type: "string" } } } };
assert.deepEqual(formulaWarnings({ module: "data.compute", params: { expr: "-a ** 2", name: "-b ** 2" } }, expr), ["expr: -a ** 2 is read here as -(a ** 2). Write (-a) ** 2 or -(a ** 2)."]);
const rules = { params: { properties: { rules: { type: "array", items: { properties: { name: { type: "string" }, when: { type: "string", format: "expression" } } } } } } };
assert.deepEqual(formulaWarnings({ module: "data.rules", params: { rules: [{ name: "low", when: "-a ** 2 < -4" }, { when: "a > 1" }] } }, rules).length, 1);
assert.match(formulaWarnings({ module: "data.sql", params: { query: "select -a ^ 2 from a" } }, { params: { properties: { query: { type: "string" } } } })[0], /^query: .*read here as \(-a\) \^ 2/);
assert.deepEqual(formulaWarnings({ module: "sim.system_dynamics", params: {} }, {}, [{ name: "f", equation: "-z ^ 2" }, { name: "k", equation: 3 }]), ["f: -z ^ 2 is read here as (-z) ^ 2. Write (-z) ^ 2 or -(z ^ 2)."]);
console.log("a minus before a power: all checks passed");
