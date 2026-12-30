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
// Test cases of the recipe match_names: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "match_names", ask: ["match names with different spelling", "namen koppelen met een andere schrijfwijze"],
    data: () => ({
      customers: table(["customer_name", "revenue"], [["Jansen B.V.", 10], ["De Vries Transport", 20], ["Bakkerij Smit", 30], ["Pietersen & Zn", 40], ["Quantum Labs", 50]]),
      register: table(["company_name", "city"], [["Janssen BV", "Utrecht"], ["de vries transport", "Breda"], ["Bakkerij Smits", "Zwolle"], ["Pietersen & Zn.", "Ede"], ["Molenaar", "Tiel"]]),
    }),
    check: (get) => {
      const t = get("matched.data"), city = Object.fromEntries(t.rows.map((r) => [r[0], r[t.names.indexOf("city")]]));
      assert.deepEqual(city, { "Jansen B.V.": "Utrecht", "De Vries Transport": "Breda", "Bakkerij Smit": "Zwolle", "Pietersen & Zn": "Ede", "Quantum Labs": null });
      assert.deepEqual(get("no_match.data").col("customer_name"), ["Quantum Labs"]);
    },
  },
];
