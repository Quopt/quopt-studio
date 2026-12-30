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
// Test cases of the recipe quality_check: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { generator, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "quality_check", ask: ["check the quality of this file", "controleer de kwaliteit van dit bestand"],
    data: () => {
      const { int } = generator(3), rows = [];
      for (let i = 1; i <= 80; i++) rows.push([i, `Client ${i}`, `client${i}@example.org`, int(20, 60)]);
      rows[9][1] = null; rows[19][2] = "client20.example.org"; rows[29][3] = 900; rows[39][0] = 39; // four planted errors
      rows.push([...rows[0]]); // and a row that is there twice
      return { clients: table(["client_id", "name", "email", "age"], rows) };
    },
    roles: { "data.key": "client_id", "data.email": "email", "data.numbers": ["age"], "data.required": ["name", "email", "age"] },
    check: (get) => {
      const issues = get("checked.issues").rows.map((r) => `${r[2]}:${r[3]}`).sort();
      assert.deepEqual(issues, ["client_id:40", "client_id:81", "email:20", "name:10"]);
      assert.deepEqual(get("strange.outliers").col("value"), [900]);
      assert.equal(get("repeated.groups").n, 2);
    },
  },
];
