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
// Test cases of the recipe pivot: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

const SALES = [["North", "2024", 10], ["North", "2025", 12], ["South", "2024", 5], ["South", "2025", 4], ["North", "2025", 3]];
const checkPivot = (t) => {
  assert.deepEqual(t.names, ["Region", "2024", "2025", "Total"]);
  assert.deepEqual(t.rows, [["North", 10, 15, 25], ["South", 5, 4, 9], ["Total", 15, 19, 34]]);
};

export const CASES = [
  {
    // On the data itself; the person chooses the rows, the columns and the values.
    recipe: "pivot", ambiguous: true, ask: ["make a pivot table", "draaitabel maken"],
    data: () => ({ sales: table(["Region", "Year", "Net revenue"], SALES) }),
    roles: { "data.rows": ["Region"], "data.key": "Year", "data.values": ["Net revenue"] },
    check: (get) => checkPivot(get("pivot.data")),
  },
  {
    // On the result of a step that adds up, in a pipeline that is already there.
    recipe: "pivot", name: "pivot of a result", ambiguous: true, ask: ["draaitabel"],
    before: { module: "stats.aggregate", data: "sales", params: { group_by: ["Region", "Year"], aggregates: [{ fn: "sum", column: "Net revenue", name: "Net revenue" }] } },
    data: () => ({ sales: table(["Region", "Year", "Net revenue"], SALES) }),
    roles: { "data.rows": ["Region"], "data.key": "Year", "data.values": ["Net revenue"] },
    check: (get) => checkPivot(get("pivot.data")),
  },
  {
    // On a step that works row by row: the run keeps its columns and first rows only.
    recipe: "pivot", name: "pivot of a row step", ambiguous: true, ask: ["cross table"],
    before: { module: "data.select", data: "sales", params: { columns: [{ column: "Region" }, { column: "Year" }, { column: "Net revenue" }] } },
    data: () => ({ sales: table(["Region", "Year", "Net revenue"], SALES) }),
    roles: { "data.rows": ["Region"], "data.key": "Year", "data.values": ["Net revenue"] },
    check: (get) => checkPivot(get("pivot.data")),
  },
];
