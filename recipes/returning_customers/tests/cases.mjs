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
// Test cases of the recipe returning_customers: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "returning_customers", ask: ["how many customers come back", "hoeveel terugkerende klanten"],
    data: () => {
      const rows = [];
      // Ten start in November 2024: 5 back a month later, 2 after two months. Four in January 2025, 1 back.
      for (let c = 0; c < 10; c++) { rows.push([`A${c}`, "2024-11-04"]); rows.push([`A${c}`, "2024-11-20"]); if (c < 5) rows.push([`A${c}`, "2024-12-10"]); if (c < 2) rows.push([`A${c}`, "2025-01-10"]); }
      for (let c = 0; c < 4; c++) { rows.push([`B${c}`, "2025-01-31"]); if (c < 1) rows.push([`B${c}`, "2025-02-01"]); }
      return { visits: table(["customer_id", "date"], rows) };
    },
    check: (get) => {
      const t = get("cohorts.data");
      assert.deepEqual(t.names, ["started", "size", "0", "1", "2"]);
      assert.deepEqual(t.rows, [["2024-11", 10, 100, 50, 20], ["2025-01", 4, 100, 25, null]]);
      near(get("curve.data").col("back_pct")[1], 100 * 6 / 14, 1e-6, "average after a month");
    },
  },
  {
    recipe: "returning_customers", name: "returning_customers per quarter", ask: ["retention by cohort"],
    data: () => ({ visits: table(["client", "date"], [["a", "2024-12-31"], ["b", "2024-10-01"], ["a", "2025-01-01"], ["c", "2025-02-01"], ["c", "2025-09-01"]]) }),
    options: { period: "quarter" },
    check: (get) => assert.deepEqual(get("cohorts.data").rows, [["2024Q4", 2, 100, 50, null], ["2025Q1", 1, 100, null, 100]]),
  },
];
