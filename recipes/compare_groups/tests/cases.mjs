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
// Test cases of the recipe compare_groups: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { generator, two, near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "compare_groups", ask: ["is the difference between groups significant", "groepen vergelijken"],
    data: () => {
      const g = generator(11), rows = [];
      for (let i = 0; i < 60; i++) rows.push([i % 2 ? "new" : "old", two(50 + (i % 2 ? 8 : 0) + 5 * g.normal())]);
      return { test: table(["variant", "score"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.options.groups, "two");
      const t = get("t_test.result"), p = t.rows.map((r) => r[t.names.indexOf("p")]);
      assert.ok(p.every((x) => x < 0.001), `the planted difference of 8 is found: ${JSON.stringify(t.rows)}`);
      assert.equal(get("described.table").n, 2);
    },
  },
  {
    recipe: "compare_groups", name: "compare_groups of three", ask: ["anova"],
    data: () => {
      const g = generator(12), rows = [];
      for (let i = 0; i < 90; i++) rows.push([["A", "B", "C"][i % 3], two(20 + (i % 3 === 2 ? 6 : 0) + 3 * g.normal())]);
      return { test: table(["treatment", "weight"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.options.groups, "more");
      const t = get("anova.posthoc"), at = (n) => t.names.indexOf(n), p = Object.fromEntries(t.rows.map((r) => [`${r[at("group_a")]}${r[at("group_b")]}`, r[at("p")]]));
      assert.ok(p.AB > 0.05 && p.AC < 0.001 && p.BC < 0.001, JSON.stringify(p));
    },
  },
  {
    recipe: "compare_groups", name: "compare_groups by rank", ask: ["compare groups"],
    data: () => ({ waits: table(["team", "waiting_time"], [["a", 1], ["a", 2], ["a", 3], ["b", 4], ["b", 5], ["b", 600], ["c", 7000], ["c", 8000], ["c", 9000]]) }),
    options: { test: "ranks" },
    check: (get) => { const t = get("kruskal.result"); near(Number(t.rows.flat().find((x) => typeof x === "number" && Math.abs(x - 7.2) < 0.01)), 7.2, 0.01, "Kruskal-Wallis H by hand"); },
  },
];
