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
// Test cases of the recipe process_times: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { day, near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "process_times", ask: ["where does the process wait", "doorlooptijd en bottleneck van een proces"],
    data: () => {
      const rows = [];
      for (let c = 1; c <= 30; c++) { // checking always takes 1 day, approval 10
        const d = c % 28;
        rows.push([`T${c}`, "received", day("2025-01-01", d)], [`T${c}`, "checked", day("2025-01-01", d + 1)], [`T${c}`, "approved", day("2025-01-01", d + 11)], [`T${c}`, "paid", day("2025-01-01", d + 13)]);
      }
      rows.reverse();
      return { tickets: table(["ticket", "status", "date"], rows) };
    },
    check: (get) => {
      const t = get("gaps.steps");
      assert.deepEqual(t.rows[0].slice(0, 5), ["checked", "approved", 30, 30, 300]);
      near(t.col("share_pct")[0], 1000 / 13);
      assert.deepEqual(get("gaps.paths").rows, [["received > checked > approved > paid", 30, 100, 13]]);
    },
  },
];
