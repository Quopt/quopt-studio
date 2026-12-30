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
// Test cases of the recipe reconcile: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "reconcile", ask: ["reconcile the ledger with the bank statement", "grootboek en bankafschrift afstemmen"],
    data: () => {
      const ledger = [], bank = [];
      for (let i = 1; i <= 40; i++) { ledger.push([`F${1000 + i}`, 10 * i]); bank.push([` f${1000 + i}`, 10 * i]); }
      ledger[4][1] = 55; // 5 more in the ledger
      ledger.push(["F2000", 70]); bank.push(["F3000", 80]);
      bank[9] = ["F1010", 60]; bank.push(["F1010", 40]); // paid in two parts: the same
      return { ledger: table(["invoice", "amount"], ledger), bank: table(["reference", "amount"], bank) };
    },
    check: (get) => {
      const t = get("open_items.data"), at = (n) => t.names.indexOf(n);
      assert.deepEqual(t.rows.map((r) => [r[at("reference")], r[at("status")], r[at("difference")]]).sort(), [["F1005", "different amount", 5], ["F2000", "only in ledger", 70], ["F3000", "only in bank", -80]]);
      assert.equal(get("compared.data").n, 42);
    },
  },
];
