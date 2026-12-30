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
// Test cases of the recipe abc_analysis: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "abc_analysis", ask: ["which products make 80/20 of the revenue", "belangrijkste producten abc analyse"],
    data: () => ({ sales: table(["product", "revenue"], [["P1", 30], ["P1", 20], ["P2", 30], ["P3", 10], ["P4", 5], ["P5", 3], ["P6", 2]]) }),
    check: (get) => {
      const t = get("sorted.data");
      assert.deepEqual(t.col("product"), ["P1", "P2", "P3", "P4", "P5", "P6"]);
      assert.deepEqual(t.col("class"), ["A", "A", "B", "B", "C", "C"]);
      near(t.col("running_pct")[5], 100, 1e-9);
    },
  },
];
