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
// Test cases of the recipe period_report: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "period_report", ask: ["revenue per month with a trend", "omzet per maand"],
    data: () => {
      const rows = [];
      // 100 per month in 2024 and 150 in 2025, in two rows a month; Dutch dates.
      for (let m = 0; m < 24; m++) for (const d of [5, 20]) rows.push([`${d}-${(m % 12) + 1}-${2024 + Math.floor(m / 12)}`, m < 12 ? 50 : 75, d === 5 ? "North" : "South"]);
      return { sales: table(["order_date", "revenue", "region"], rows) };
    },
    roles: { "data.group": undefined },
    check: (get) => {
      const t = get("year_change_m.data");
      assert.equal(t.n, 24);
      assert.deepEqual([t.col("period")[0], t.col("period")[23]], ["2024-01", "2025-12"]);
      assert.deepEqual([t.col("revenue")[0], t.col("revenue")[23]], [100, 150]);
      assert.equal(t.col("change_pct")[12], 50);
      assert.equal(t.col("change_year_pct")[11], null);
      assert.equal(t.col("change_year_pct")[12], 50);
    },
  },
  {
    recipe: "period_report", name: "period_report per group", ask: ["quarterly report over time"],
    data: () => ({ hours: table(["day", "hours", "department"], [["2025-01-10", 8, "Care"], ["2025-02-10", 4, "Care"], ["2025-02-11", 6, "Office"], ["2025-05-01", 9, "Care"], ["2025-05-02", 3, "Office"], [null, 99, "Care"]]) }),
    options: { to: "quarter", fn: "mean" },
    check: (get) => {
      assert.deepEqual(get("by_group.data").rows, [["2025Q1", 6, 6], ["2025Q2", 9, 3]]);
      assert.deepEqual(get("by_group.data").names, ["period", "Care", "Office"]);
    },
  },
];
