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
// Test cases of the recipe rfm: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { day, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "rfm", ask: ["which customers are at risk (rfm)", "klanten indelen in segmenten"],
    data: () => {
      const rows = [];
      // Five kinds of customers, ten of each: how long ago the last order was, how many, how much.
      const kinds = [["BEST", 3, 12, 200], ["NEW", 5, 1, 40], ["RISK", 200, 10, 150], ["LOST", 300, 1, 20], ["MID", 90, 4, 60]];
      for (const [k, ago, n, amount] of kinds) for (let c = 0; c < 10; c++) for (let i = 0; i < n; i++) rows.push([`${k}${c}`, day("2025-06-30", -(ago + c / 2 | 0) - i * 7), amount + c]);
      rows.push(["BEST0", "2025-06-30", 1]);
      return { orders: table(["customer", "order_date", "amount"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.options.today, "2025-06-30");
      const t = get("segments.data"), at = (n) => t.names.indexOf(n), seg = Object.fromEntries(t.rows.map((r) => [r[0], r[at("segment")]]));
      assert.equal(t.n, 50);
      const share = (k, s) => Object.entries(seg).filter(([c, x]) => c.startsWith(k) && x === s).length;
      assert.equal(share("BEST", "best"), 10); assert.equal(share("NEW", "new"), 10); assert.equal(share("RISK", "at risk"), 10); assert.equal(share("LOST", "lost"), 10);
      assert.equal(t.rows.find((r) => r[0] === "BEST0")[at("spent")], 2401);
    },
  },
];
