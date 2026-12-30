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
// Test cases of the recipe region_map: workspace/tests/recipe-cases.mjs says what a case holds.
import assert from "node:assert/strict";
import { table } from "../../../workspace/tests/recipe-data.mjs";

export const CASES = [
  {
    recipe: "region_map", ask: ["show it on a map", "op de kaart per gemeente"],
    data: () => ({ towns: table(["gemeente", "inwoners"], [["GM0344", 370], ["GM0363", 930], ["GM0363", 5], ["GM0599", 670], ["GM0518", 560], ["GM0772", 245], ["GM0014", 240]]) }),
    check: (get, run) => {
      assert.equal(run.answers.options.level, "municipality");
      const t = get("map.map"), i = t.rows.find((r) => r.includes("GM0363"));
      assert.ok(i.includes(935), "the two rows of Amsterdam are added up");
      assert.equal(get("map.classes").n, 5);
    },
  },
  {
    recipe: "region_map", name: "region_map of countries", ask: ["a map of countries"],
    data: () => ({ eu: table(["country", "rate"], [["NL", 3.5], ["DE", 3.1], ["FR", 7.3], ["ES", 11.9], ["BE", 5.6], ["IT", 7.7]]) }),
    options: { fn: "mean" },
    check: (get, run) => { assert.equal(run.answers.options.level, "country"); assert.equal(get("world_map.map").n, 6); },
  },
  {
    recipe: "region_map", name: "region_map of provinces", ask: ["kaart per provincie"],
    data: () => ({ prov: table(["provincie", "aantal"], [["Utrecht", 3], ["Groningen", 4], ["Fryslân", 5], ["Zeeland", 6]]) }),
    check: (get, run) => { assert.equal(run.answers.options.level, "province"); assert.equal(get("map.map").n, 4); },
  },
];
