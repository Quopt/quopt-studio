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
// Test cases of the recipe renorm: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "renorm", ask: ["make a new norm table for a test", "hernormeren van een test"],
    data: () => {
      const rows = []; // women score 1 to 50, men 51 to 100, everyone four times
      for (let i = 0; i < 400; i++) rows.push([i + 1, i % 2 ? "m" : "f", (i % 2 ? 51 : 1) + ((i >> 1) % 50)]);
      return { sample: table(["person", "gender", "raw_score"], rows) };
    },
    check: (get) => {
      const g = get("norms.groups");
      assert.deepEqual(g.rows.map((r) => [r[0], r[1], r[3]]), [["f", 200, 25.5], ["m", 200, 75.5]]);
      const t = get("norms.norms"), at = (s, x) => t.rows.find((r) => r[0] === s && r[1] === x);
      assert.equal(t.n, 100);
      for (const [s, x] of [["f", 25], ["m", 75]]) { const r = at(s, x); near(r[t.names.indexOf("percentile")], 49, 1e-6); near(r[t.names.indexOf("T")], 49.749, 0.01); assert.equal(r[t.names.indexOf("stanine")], 5); }
    },
  },
];
