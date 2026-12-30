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
// Test cases of the recipe bought_together: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { generator, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "bought_together", ask: ["which products are bought together", "welke producten worden samen gekocht"],
    data: () => {
      const g = generator(51), rows = [];
      for (let o = 1; o <= 200; o++) {
        const has = new Set([g.pick(["milk", "bread", "eggs", "tea"]), g.pick(["milk", "bread", "eggs", "tea"])]);
        if (o % 5 === 0) { has.add("pasta"); has.add("sauce"); } // always together
        for (const p of has) rows.push([o, p, g.int(1, 3)]);
      }
      return { lines: table(["order_id", "product", "quantity"], rows) };
    },
    check: (get) => {
      const t = get("pairs.rules");
      assert.deepEqual(t.rows.slice(0, 2).map((r) => r.slice(0, 2).sort()), [["pasta", "sauce"], ["pasta", "sauce"]]);
      assert.deepEqual(t.rows[0].slice(2), [40, 0.2, 1, 5]);
      assert.equal(get("strong.data").n, 1, "a pair is listed once");
    },
  },
];
