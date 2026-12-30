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
// Test cases of the recipe survey_report: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { near, table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "survey_report", ask: ["report the answers of a survey", "enquête rapporteren per vraag"],
    data: () => {
      const rows = [];
      // Women answer yes to q1 in 3 of 4, men in 1 of 4; women weigh 1, men 3.
      for (let i = 0; i < 80; i++) { const w = i % 2 === 0; rows.push([i + 1, w ? "woman" : "man", w ? 1 : 3, (i >> 1) % 4 < (w ? 3 : 1) ? "yes" : "no", i < 40 ? "yes" : "no"]); }
      return { survey: table(["respondent", "gender", "weight", "q1_satisfied", "q2_again"], rows) };
    },
    check: (get, run) => {
      assert.deepEqual(run.answers.roles["data.questions"], ["q1_satisfied", "q2_again"]);
      const t = get("percentages_w.table"), row = t.rows.find((r) => r[0] === "q1_satisfied");
      near(row[t.names.indexOf("yes")], 100 * (30 + 3 * 10) / 160, 1e-6, "weighted % yes");
      const g = get("by_group.data"), w = g.rows.find((r) => r[0] === "q1_satisfied" && r[1] === "woman");
      near(w[g.names.indexOf("yes")], 0.75, 1e-6);
    },
  },
  {
    recipe: "survey_report", name: "survey_report with averages", ambiguous: true, ask: ["survey with a likert scale"],
    data: () => ({ answers: table(["q1", "q2"], Array.from({ length: 40 }, (_, i) => [1 + (i % 5), 1 + (i % 2)])) }),
    options: { scale: true },
    check: (get) => assert.deepEqual(get("averages.data").rows, [["q1", 3], ["q2", 1.5]]),
  },
];
