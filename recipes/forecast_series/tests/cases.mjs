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
// Test cases of the recipe forecast_series: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "forecast_series", ask: ["forecast the sales of the coming months", "prognose van de omzet"],
    data: () => {
      const rows = [];
      for (let m = 0; m < 48; m++) rows.push([`${2022 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-15`, 100 + 2 * m + (m % 12 === 11 ? 50 : 0)]);
      rows.push(["2026-01-02", 1]); // a month that has only begun
      return { sales: table(["date", "revenue"], rows) };
    },
    options: { horizon: 12 }, // the proposal leaves out the month that has only begun
    check: (get) => {
      const t = get("coming.data"), v = t.col("revenue");
      assert.deepEqual([t.n, t.col("clean_date")[0], t.col("clean_date")[11]], [12, "2026-01", "2026-12"]);
      near(v[0], 196, 6, "the trend goes on"); near(v[11], 100 + 2 * 59 + 50, 8, "and December peaks");
      near(get("on_line.data").col("year")[1], 2022 + 1 / 12, 1e-9);
      assert.ok(get("backtest.accuracy").n >= 3);
    },
  },
  {
    recipe: "forecast_series", name: "forecast_series of years", ask: ["time series forecast"],
    data: () => ({ people: table(["year", "population"], Array.from({ length: 20 }, (_, i) => [2005 + i, 1000 + 10 * i])) }),
    options: { to: "year", horizon: 3 },
    check: (get) => { const t = get("coming.data"); assert.deepEqual(t.col("clean_date"), ["2025", "2026", "2027"]); near(t.col("population")[2], 1220, 5); },
  },
];
