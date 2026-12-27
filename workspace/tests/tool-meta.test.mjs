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
// Every intent of the registry carries the fields of the AI tools catalogue
// (Docs/01-architecture/AI_TOOLS.md, owner 2026-12-20): category, kind, a
// description; a changing tool asks the person first (ADR-0038); a reading
// tool the loop does not offer names the loop tool that gives the same facts.
import assert from "node:assert/strict";
import { INTENTS } from "../intents.js";
import { META, CATEGORIES, loopAllows, catalogueRow, LOOKUPS, DATA_TOOLS, mustLookUp } from "../tool-meta.js";

for (const it of INTENTS) {
  const x = META[it.id];
  assert.ok(x, `${it.id}: no META entry`);
  assert.ok(CATEGORIES.includes(x.category), `${it.id}: unknown category ${x.category}`);
  assert.ok(["L", "R", "W", "U"].includes(x.kind), `${it.id}: kind ${x.kind}`);
  assert.ok(String(it.description ?? "").trim(), `${it.id}: no description`);
  if (x.kind === "W" && !["undo", "redo"].includes(it.id)) assert.ok(it.changes, `${it.id}: W without changes: true`);
  if (x.kind === "L" && !x.loop && !x.fixed) assert.ok(x.via && META[x.via]?.loop, `${it.id}: needs via a loop tool`);
  if (x.via) assert.ok(META[x.via], `${it.id}: via ${x.via} is no intent`);
  assert.equal(catalogueRow(it).id, it.id);
}
for (const id of Object.keys(META)) assert.ok(INTENTS.some((it) => it.id === id), `${id}: META without intent`);
// XS and S get no tool loop except the workspace card; M and L get the loop tools.
assert.ok(["S", "M"].every((z) => loopAllows("read_variable", z)) && !loopAllows("read_variable", "XS"));
assert.ok(["write_code_step", "build_pipeline"].every((t) => loopAllows(t, "M") && !loopAllows(t, "S")), "what only M has stays with M");
assert.ok(!loopAllows("theme_dark", "M"), "screen-only commands stay out of the loop");
// A language model that may only look things up on the internet (XS): those tools, and every other is refused where it runs.
assert.deepEqual(INTENTS.map((it) => it.id).filter((id) => loopAllows(id, "XS")).sort(), [...LOOKUPS, ...DATA_TOOLS].sort());
for (const it of INTENTS) {
  if (LOOKUPS.includes(it.id)) { mustLookUp(it.id); assert.ok(!it.changes && META[it.id].kind === "L" && META[it.id].category === "Web search", it.id); }
  else if (DATA_TOOLS.includes(it.id)) { mustLookUp(it.id); assert.ok(!it.changes, it.id); } // reads the data, for every size
  else assert.throws(() => mustLookUp(it.id), /was not run/, it.id);
}
assert.throws(() => mustLookUp("no_such_tool"), /was not run/);
console.log(`tool-meta: ${INTENTS.length} intents with category, kind and description; ${INTENTS.filter((it) => META[it.id].loop).length} in the loop`);
