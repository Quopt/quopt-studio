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
// Test cases of the recipe overdue_invoices: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "overdue_invoices", ask: ["overdue invoices by age", "openstaande facturen per debiteur"],
    options: { today: "2025-12-31" },
    data: () => ({ invoices: table(["invoice", "customer", "due_date", "amount", "paid"], [["1", "Acme", "2025-12-31", 10, 0], ["2", "Acme", "2025-12-30", 20, null], ["3", "Acme", "2025-12-01", 40, 0], ["4", "Bolt", "2025-11-30", 80, 30], ["5", "Bolt", "2025-10-02", 160, 0], ["6", "Bolt", "2025-10-01", 320, 0], ["7", "Bolt", "2025-01-01", 640, 640]]) }),
    check: (get) => {
      const t = get("per_customer.data");
      assert.deepEqual(t.names, ["customer", "0 not due yet", "1-30 days", "31-60 days", "61-90 days", "91+ days", "Total"]);
      assert.deepEqual(t.rows.find((r) => r[0] === "Acme"), ["Acme", 10, 60, null, null, null, 70]);
      assert.deepEqual(t.rows.find((r) => r[0] === "Bolt"), ["Bolt", null, null, 50, 160, 320, 530]);
      assert.deepEqual(get("overdue_sorted.data").col("days_overdue"), [91, 90, 31, 30, 1]);
    },
  },
];
