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
// Test cases of the recipe predict_outcome: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { generator, near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "predict_outcome", ask: ["predict who will leave", "churn voorspellen"],
    data: () => {
      const g = generator(41), rows = [];
      for (let i = 1; i <= 240; i++) { const calls = g.int(0, 9), months = g.int(1, 60), plan = g.pick(["S", "M"]); rows.push([i, calls, months, plan, calls >= 5 && months < 40 ? "yes" : "no"]); }
      rows.push([241, 9, 3, "S", null], [242, 0, 50, "M", null]); // not known yet
      return { clients: table(["client_id", "calls", "months", "plan", "churned"], rows) };
    },
    check: (get) => {
      const t = get("predicted.data");
      assert.deepEqual(t.col("prediction"), ["yes", "no"]);
      const m = get("trained.metrics"), acc = m.rows.find((r) => r[0] === "test" && r[1] === "accuracy")[2];
      assert.ok(acc > 0.93, `accuracy on unseen rows ${acc}`);
      assert.equal(get("trained.predictions").n, 240);
    },
  },
  {
    recipe: "predict_outcome", name: "predict_outcome for new rows", ask: ["machine learning prediction"],
    data: () => {
      const rows = Array.from({ length: 100 }, (_, i) => [i % 25, (i * 7) % 11, 5 * (i % 25)]);
      return { sold: table(["floor_area", "door", "price"], rows), offered: table(["floor_area", "door"], [[4, 3], [20, 3]]) };
    },
    options: { algorithm: "linear" },
    check: (get) => { const p = get("predicted_new.data").col("prediction"); near(p[0], 20, 0.01); near(p[1], 100, 0.01); },
  },
];
