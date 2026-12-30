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
// Test cases of the recipe what_drives: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { generator, two, near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "what_drives", ask: ["what drives the price", "wat bepaalt de prijs, welke invloed heeft elke factor"],
    data: () => {
      const g = generator(21), rows = [];
      for (let i = 1; i <= 150; i++) { const m2 = g.int(50, 200), age = g.int(0, 60), town = g.pick(["Ede", "Tiel"]), noise = g.int(1, 9); rows.push([i, m2, age, town, noise, two(100 + 3 * m2 - 1 * age + (town === "Tiel" ? -40 : 0) + 4 * g.normal())]); }
      return { houses: table(["house_id", "floor_area", "age", "town", "door", "price"], rows) };
    },
    check: (get, run) => {
      assert.deepEqual(run.answers.roles["data.features"], ["floor_area", "age", "town", "door"], "the id is not a driver");
      const t = get("regression.coefficients"), b = Object.fromEntries(t.rows.map((r) => [r[0], r[1]]));
      near(b.floor_area, 3, 0.05); near(b.age, -1, 0.08); near(b[Object.keys(b).find((k) => /Tiel/.test(k))], -40, 3);
      assert.equal(get("forest.importance").col("feature")[0], "floor_area");
    },
  },
  {
    recipe: "what_drives", name: "what_drives yes or no", ask: ["what drives churn"],
    data: () => {
      const g = generator(22), rows = [];
      for (let i = 0; i < 300; i++) { const calls = g.int(0, 8), months = g.int(1, 60); rows.push([calls, months, g.rnd() < 1 / (1 + Math.exp(2 - 0.8 * calls + 0.03 * months)) ? "yes" : "no"]); }
      return { clients: table(["calls", "months", "churned"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.options.kind, "yesno"); assert.equal(run.answers.options.event, "yes");
      const t = get("logistic.coefficients"), b = Object.fromEntries(t.rows.map((r) => [r[0], r[1]]));
      near(b.calls, 0.8, 0.25); assert.ok(b.months < 0);
    },
  },
];
