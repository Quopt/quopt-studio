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
// Test cases of the recipe stack_files: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "stack_files", ask: ["put these monthly files in one file", "maandbestanden samenvoegen"],
    data: () => ({
      january: table(["date", "shop", "sales"], [["2025-01-03", "A", 10], ["2025-01-09", "B", 20]]),
      february: table(["date", "shop", "sales"], [["2025-02-01", "A", 30]]),
      march: table(["date", "shop", "sales", "note"], [["2025-03-01", "A", 5, "late"], ["2025-03-02", "B", 6, null], ["2025-03-02", "B", 6, null]]),
    }),
    options: { unique: true },
    check: (get) => {
      assert.deepEqual(get("stacked.data").names, ["date", "shop", "sales", "note", "file"]);
      const per = Object.fromEntries(get("per_file.data").rows);
      assert.deepEqual(per, { january: 2, february: 1, march: 2 });
    },
  },
];
