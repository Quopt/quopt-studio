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
import { test } from "node:test";
import assert from "node:assert/strict";
import { STAGES, percentOf, lineOf, createStart } from "../start-progress.js";

test("the shares of the stages make one bar that only grows", () => {
  assert.equal(STAGES.reduce((n, s) => n + s.share, 0), 100);
  const seen = STAGES.flatMap((s) => [percentOf(s.id), percentOf(s.id, 1, 2), percentOf(s.id, 2, 2)]);
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
  assert.equal(percentOf("model", 9, 3), 100);
  assert.ok(percentOf("app", 10) > 5 && percentOf("app", 90) > percentOf("app", 30) && percentOf("app", 5000) <= percentOf("browser"));
  assert.equal(percentOf("no such stage"), 0);
});

test("the line says the stage, and a total only when it is known", () => {
  assert.equal(lineOf("model"), "Opening the model…");
  assert.equal(lineOf("app", 1), "Loading the app…");
  assert.equal(lineOf("app", 34), "Loading the app: 34 files");
  assert.equal(lineOf("steps", 57, 142), "Loading the step types: 57 of 142");
});

test("the report gives the time of each stage; nothing is shown after the end", () => {
  let t = 0;
  const shown = [];
  const s = createStart(() => t, (x) => shown.push(x.line));
  s.stage("app"); t = 300;
  s.stage("steps", 0, 2); t = 500;
  s.stage("steps", 2, 2); t = 1000;
  assert.equal(s.report().finished, false);
  s.end(); t = 5000;
  s.stage("steps", 1, 2); s.end();
  assert.equal(shown.length, 3);
  assert.deepEqual(s.report(), { finished: true, total_ms: 1000, stages_ms: { "Loading the app": 300, "Loading the step types": 700 } });
});
