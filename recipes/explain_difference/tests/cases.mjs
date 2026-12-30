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
// Test cases of the recipe explain_difference: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "explain_difference", ask: ["explain the difference between budget and actual", "verschil tussen begroting en realisatie verklaren"],
    data: () => ({ costs: table(["department", "budget", "actual"], [["Sales", 100, 90], ["IT", 200, 260], ["HR", 50, 50], ["IT", 10, 20]]) }),
    check: (get) => {
      const t = get("why.contributions");
      assert.deepEqual(t.rows.map((r) => [r[0], r[3]]), [["IT", 70], ["Sales", -10], ["HR", 0]]);
      near(t.col("change").reduce((a, b) => a + b, 0), 60);
      assert.match(get("in_words.table").rows[0][0], /360.*420/);
    },
  },
  {
    recipe: "explain_difference", name: "explain_difference between years", ambiguous: true, ask: ["compare periods: why did it change"],
    data: () => ({ turnover: table(["year", "product", "sales"], [[2023, "A", 5], [2023, "B", 5], [2024, "A", 10], [2024, "B", 20], [2025, "A", 18], [2025, "B", 15]]) }),
    options: { from: 2024 },
    check: (get, run) => {
      assert.equal(run.answers.options.to, 2025);
      assert.deepEqual(get("why_periods.contributions").rows.map((r) => [r[0], r[3]]), [["A", 8], ["B", -5]]);
    },
  },
];
