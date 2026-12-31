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
// Reading, writing and working out formulas (workspace/formula.js).
import assert from "node:assert/strict";
import { parse, evaluate, toText, toMath, num, namesIn, canWorkOut, symbol, same } from "../formula.js";

const t = (s, values) => toText(parse(s), { values }), v = (s, x = {}) => evaluate(parse(s), x);
// the order of operations is that of the System dynamics step: a minus goes before a power
assert.equal(v("-z ^ 2", { z: 3 }), 9);
assert.equal(v("a - z ^ 2", { a: 1, z: 3 }), -8);
assert.equal(v("2 ^ 3 ^ 2"), 512);
assert.equal(v("8 / 4 / 2"), 1);
assert.equal(v("if a > 2 and not (a = 3) then 10 else 20", { a: 4 }), 10);
assert.equal(v("MAX(a, 2) + sqrt(9)", { a: 1 }), 5);
assert.throws(() => v("a + b", { a: 1 }), /no value for b/);
assert.throws(() => v("constructor", {}), /no value/);
assert.throws(() => parse("a +"), /ends too soon/);
assert.throws(() => parse("a ; b"), /cannot read/);
// brackets only where they matter
assert.equal(t("(a + b) * c"), "(a + b) × c");
assert.equal(t("a - (b - c)"), "a − (b − c)");
assert.equal(t("a - b - c"), "a − b − c");
assert.equal(t("a / (b * c)"), "a / (b × c)");
assert.equal(t("(-z) ^ 2"), "(−z)²");
assert.equal(t("sum((x - m) ^ 2)"), "Σ (x − m)²");
// numbers filled in: a negative one gets brackets, unless it stands first
assert.equal(t("a - b", { a: -1, b: -2.5 }), "−1 − (−2.5)");
assert.equal(t("a * b", { a: 2 }), "2 × b");
assert.equal(t("a ^ 2", { a: -3 }), "(−3)²");
assert.equal(num(14446845.656), "14,446,845.7");
assert.equal(num(0.68368684), "0.683687");
assert.equal(num(0.00000123), "1.23 × 10^−6");
assert.equal(num(0), "0");
assert.equal(num(NaN), "–");
// text read back gives the same value
const words = { a: 3.5, b: -2, c: 7 };
for (const s of ["a - (b - c)", "a / (b * c)", "a / b * c", "(a + b) ^ 2 / c", "-(a + b) * c", "a ^ (b + 1)", "(a / b) / (c / a)"]) assert.equal(v(toText(parse(s)).replaceAll("²", "^2").replaceAll("×", "*").replaceAll("−", "-"), words), v(s, words), s);
assert.match(toMath(parse("a / sqrt(b)")), /^<mfrac>.*<msqrt><mi>b<\/mi><\/msqrt>/);
assert.ok(!toMath(parse("x"), { name: () => symbol("<img>", { word: true }) }).includes("<img"));
assert.equal(symbol("S_xy").math, "<msub><mi>S</mi><mi>xy</mi></msub>");
assert.deepEqual([...namesIn(parse("a + f(b, 2)"))], ["a", "b"]);
assert.equal(canWorkOut(parse("smooth(a, 2) + b")), false);
assert.ok(same(1, 1 + 1e-9) && !same(1, 1.001) && same(0, 1e-9, 1e3));
console.log("formula ok");
