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
// Test data for the build recipes (SPEC-006), one or more cases per recipe:
// small tables with something planted in them, what a person would type to
// find the recipe (ambiguous: other recipes fit the data as well, so only the
// words decide), the answers that differ from the proposed ones (before:
// the pipeline that is already there), and a check that
// the built pipeline finds what was planted. Used by
// tests/recipe-cases.test.mjs (Node and CPython) and by
// test/browser/recipes_all.mjs (the page, with the assistant's tools).
// The cases of a recipe stand in its own folder, recipes/<id>/tests/cases.mjs; here they come
// together, in the order of the recipes.
import { existsSync, readFileSync } from "node:fs";

// The pipeline that is already there (c.before): it reads the data and does one
// step; the recipe works on that step's result, "earlier.data".
export const pipelineBefore = (c, source, versionOf) => (!c.before ? [] : [
  { id: c.before.data, module: source, version: versionOf(source), title: "Read", params: { data: c.before.data } },
  { id: "earlier", module: c.before.module, version: versionOf(c.before.module), title: "Earlier", inputs: { data: `${c.before.data}.data` }, params: c.before.params }]);

const RECIPES = new URL("../../recipes/", import.meta.url);
export const CASES = [];
for (const f of JSON.parse(readFileSync(new URL("index.json", RECIPES), "utf8")).recipes) {
  const file = new URL(`${f.split("/")[0]}/tests/cases.mjs`, RECIPES);
  if (existsSync(file)) CASES.push(...(await import(file)).CASES);
}
