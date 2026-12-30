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
// Test cases of the recipe dedupe: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "dedupe", ask: ["remove duplicate customers", "klanten ontdubbelen"],
    data: () => ({ people: table(["name", "street", "postcode"], [["Jansen BV", "Dorpsstraat 1", "1234AB"], ["JANSEN bv", "Dorpsstraat 1", "1234AB"], ["Janssen BV", "Dorpstraat 1", "1234AB"],
      ["Pietersen", "Kerkweg 4", "5678CD"], ["de Vries", "Laan 7", "1234AB"], ["De Vries", "Laan 7", "1234AB"], ["Bakker", "Markt 2", "9999ZZ"]]) }),
    check: (get) => assert.deepEqual(get("deduped.data").col("name"), ["Jansen BV", "Pietersen", "de Vries", "Bakker"]),
  },
];
