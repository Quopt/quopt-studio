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
// node app/workspace/tests/step-options.test.mjs — the names and the order of the settings of
// a step (owner, 2026-12-23): no setting of any step may be missing from its page.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { paramFields } from "../step-check.js";
import { layout, GOALS, goalOf, chartSlots, chartStart, MAIN, CHOICES } from "../step-options.js";

const dir = new URL("../../python/modules/", import.meta.url);
const defs = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"))).filter((d) => d.id && d.params);
let n = 0;
for (const d of defs) {
  const fields = paramFields(d, {}), l = layout(d, fields), placed = [...l.main, ...l.groups.flatMap((g) => g.fields)];
  assert.deepEqual(placed.map((f) => f.key).sort(), fields.map((f) => f.key).sort(), `${d.id}: every setting has one place`);
  assert.equal(new Set(placed.map((f) => f.name)).size, placed.length, `${d.id}: no two settings with the same name`);
  for (const k of MAIN[d.id] ?? []) assert.ok(k in d.params.properties, `${d.id}: the main setting ${k} exists`);
  n += placed.length;
}
// plain words only for choices that exist, all different
for (const [id, keys] of Object.entries(CHOICES)) for (const [k, names] of Object.entries(keys)) {
  const e = defs.find((d) => d.id === id).params.properties[k].enum;
  assert.ok(Object.keys(names).every((o) => e.includes(o)), `${id}.${k}: choices that exist`);
  assert.equal(new Set(Object.values(names)).size, Object.keys(names).length, `${id}.${k}: different names`);
}
// every chart type can be chosen, under one goal
for (const id of ["viz.chart", "viz.distribution"]) {
  const types = defs.find((d) => d.id === id).params.properties.type.enum, offered = GOALS.filter((g) => g.module === id).flatMap((g) => g.types.map(([t]) => t));
  assert.deepEqual([...offered].sort(), [...types].sort(), `${id}: every type once`);
  for (const t of types) assert.equal(goalOf(id, t).module, id);
}
assert.ok(chartSlots("line", { per: "month" }).some((s) => s.key === "calc"));
assert.ok(!chartSlots("line").some((s) => s.key === "calc"));
assert.deepEqual(chartSlots("band").slice(-2).map((s) => s.key), ["low", "high"]);
// a new chart takes the date along the bottom
const st = chartStart([{ name: "latitude", type: "number" }, { name: "date", type: "date" }, { name: "rain", type: "number" }]);
assert.equal(st.x, "date"); assert.ok(st.primary.length);
console.log(`step-options: ${n} settings of ${defs.length} steps, each in one place with its own name`);
