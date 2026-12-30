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
// Test cases of the recipe find_segments: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { generator, two, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "find_segments", ask: ["find groups of customers that are alike", "soortgelijke klanten clusteren"],
    data: () => {
      const g = generator(31), rows = [];
      for (let i = 0; i < 90; i++) { const [a, b] = [[10, 100], [50, 500], [90, 100]][i % 3]; rows.push([`C${i}`, two(a + 3 * g.normal()), two(b + 30 * g.normal())]); }
      return { customers: table(["name", "visits", "spend"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.roles["data.label"], "name");
      assert.deepEqual(get("sizes.data").col("n"), [30, 30, 30]);
      const t = get("clusters.data"), c = t.col("group_number");
      assert.ok(c.every((x, i) => x === c[i % 3]), "every planted group is one cluster");
    },
  },
];
