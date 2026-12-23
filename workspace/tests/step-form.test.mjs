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
// node app/workspace/tests/step-form.test.mjs — the form of a step as HTML (owner, 2026-12-23):
// every setting has a control, and what nobody touched stays as it was in the model.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { paramFields } from "../step-check.js";
import { layout } from "../step-options.js";
import { formHTML, fieldHTML, firstLine, keepUntouched, valueText } from "../step-form.js";

const dir = new URL("../../python/modules/", import.meta.url);
const defs = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"))).filter((d) => d.id && d.params);
for (const d of defs) for (const f of layout(d, paramFields(d, {}, { columns: ["a", "<b>"] })).main) {
  const h = fieldHTML(d, f, 0, { columns: [{ name: "a", type: "number" }, { name: "<b>", type: "text" }] });
  assert.ok(h.includes(`data-pf="${f.key}"`), `${d.id}.${f.key}: a control`);
  assert.ok(!/undefined|NaN|\[object/.test(h), `${d.id}.${f.key}: no loose undefined`);
  assert.ok(!/ style=/.test(h), `${d.id}.${f.key}: no inline style (CSP)`);
  assert.ok(!h.includes("ol\"><b>"), `${d.id}.${f.key}: names are escaped`);
}
assert.equal(typeof formHTML, "function");
assert.equal(valueText({ kind: "bool", value: true }), "Yes");

// The first sentence, not cut inside brackets.
assert.equal(firstLine("The rules (range: 0-120. or so) apply. More."), "The rules (range: 0-120. or so) apply.");

// Untouched settings: no default filled in, "03" stays text, the order stays.
const was = { into: "x", mapping: [{ from: "03", to: "Oslo" }, { from: "11", to: "R" }], base: 2013 };
const form = { base: "2013", mapping: [{ from: 3, to: "Oslo" }, { from: 11, to: "R" }], into: "x", factor: null };
const drawn = { form, params: was };
assert.equal(JSON.stringify(keepUntouched(structuredClone(form), drawn)), JSON.stringify(was));
// one row changed, added or taken away: the others keep what they had
assert.deepEqual(keepUntouched({ ...form, mapping: [{ from: 3, to: "OSLO" }, form.mapping[1]] }, drawn).mapping, [{ from: "03", to: "OSLO" }, was.mapping[1]]);
assert.deepEqual(keepUntouched({ ...form, mapping: [form.mapping[1]] }, drawn).mapping, [was.mapping[1]]);
assert.deepEqual(keepUntouched({ ...form, mapping: [...form.mapping, { from: 15, to: "Q" }] }, drawn).mapping, [...was.mapping, { from: 15, to: "Q" }]);
assert.equal(keepUntouched({ ...form, base: "2014" }, drawn).base, "2014");
assert.equal(keepUntouched({ ...form, factor: 2 }, drawn).factor, 2);
console.log(`step-form: the main settings of ${defs.length} steps have a control; untouched settings stay as they were`);
