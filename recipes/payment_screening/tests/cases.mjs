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
// Test cases of the recipe payment_screening: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  // The first five (2026-12-21), with column names that are not plain words
  // where a rule or a formula reads them.
  {
    recipe: "payment_screening", ask: ["screen these payments for fraud", "fraude in betalingen"],
    data: () => {
      const orders = [], payments = [];
      for (let i = 1; i <= 60; i++) { orders.push([`O${i}`, 50 + (i % 9), "NL"]); payments.push([`P${i}`, `O${i}`, 50 + (i % 9), `card ${i}`, `C${i}`, "NL"]); }
      payments[9][2] = 900; // too much for its order, and unusual
      payments[19][5] = "US"; // a card from another country
      payments.push(["P61", "O5", 55, "card 5", "C5", "NL"], ["P62", "O99", 52, "card 99", "C99", "NL"]); // paid twice; no such order
      return { payments: table(["Payment id", "Order number", "Amount paid", "Card id", "Customer id", "Card country"], payments), orders: table(["Order number", "Order amount", "Delivery country"], orders) };
    },
    check: (get) => {
      const t = get("screened.flagged"), why = Object.fromEntries(t.rows.map((r) => [r[0], r[t.names.indexOf("rule_reasons")]]));
      assert.deepEqual(Object.keys(why).sort(), ["P10", "P20", "P61", "P62"]);
      assert.match(why.P10, /paid 900 for an order of 51; unusual amount 900/);
      assert.equal(why.P20, "card from US, delivery to NL");
      assert.equal(why.P61, "payment 2 for the same order");
      assert.match(why.P62, /order O99 not found/);
    },
  },
];
