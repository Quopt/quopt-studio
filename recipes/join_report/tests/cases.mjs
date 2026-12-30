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
// Test cases of the recipe join_report: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "join_report", ask: ["combine two files into a report", "twee bestanden koppelen tot een rapport"],
    data: () => ({
      sales: table(["Sale", "Product code", "Region", "Net revenue"], [[1, "A1", "North", 10], [2, "A2", "South", 5], [3, "B1", "North", 7], [4, "A1", "North", 3], [5, "Z9", "South", 1]]),
      products: table(["Product code", "Category"], [["A1", "Fruit"], ["A2", "Fruit"], ["B1", "Bread"]]),
    }),
    roles: { "main.key": "Product code", "main.group": "Region", "main.value": ["Net revenue"], "other.key": "Product code", "other.group": "Category" },
    check: (get) => {
      assert.equal(get("combined.data").n, 5, "the sale without a product stays");
      const t = get("totals.data"), total = Object.fromEntries(t.rows.map((r) => [`${r[0]} ${r[1]}`, [r[2], r[3]]]));
      assert.deepEqual(t.names, ["Region", "Category", "rows", "total_Net revenue"]);
      assert.deepEqual([total["North Fruit"], total["North Bread"], total["South Fruit"]], [[2, 13], [1, 7], [1, 5]]);
    },
  },
];
