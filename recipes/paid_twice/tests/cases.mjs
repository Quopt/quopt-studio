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
// Test cases of the recipe paid_twice: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { generator, day, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "paid_twice", ask: ["find invoices paid twice", "dubbel betaalde facturen"],
    data: () => {
      const { int, pick } = generator(5), rows = [];
      for (let i = 1; i <= 120; i++) rows.push([`2025-${String(i).padStart(3, "0")}`, pick(["Acme", "Bolt", "Cor"]), 100 + i * 3 + int(0, 2), day("2025-01-01", i)]);
      rows.push(["2025010", rows[9][1], rows[9][2], day(rows[9][3], 60)]); // the same invoice, written differently
      rows.push(["X-77", rows[29][1], rows[29][2], day(rows[29][3], 4)]); // the same amount after 4 days
      rows.push(["X-78", rows[49][1], rows[49][2], day(rows[49][3], 40)]); // after 40 days: fine
      return { payments: table(["invoice_number", "supplier", "amount", "payment_date"], rows) };
    },
    check: (get) => {
      const t = get("screened.flagged");
      assert.deepEqual(t.col("invoice_number"), ["2025010", "X-77"]);
      assert.match(t.col("rule_reasons")[1], /4 days before/);
      assert.equal(get("together_sorted.data").n, 4);
    },
  },
];
