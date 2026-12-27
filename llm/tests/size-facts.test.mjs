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
// Tests for what app/config.js says of the sizes (owner, 2026-12-27). Run: node --test app/llm/tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { llmConfig, abilityOf, scoreOf, factsOf } from "../../config.js";

test("only a size with every tool says that it changes the model", () => {
  for (const m of llmConfig.models.filter((x) => x.tier)) assert.equal(/changes your model/.test(abilityOf(m)), m.tools === true, m.label);
  assert.match(abilityOf({ tools: "internet" }), /For changes .* choose S or M/);
});
test("the score with its questions and month, or not measured yet", () => {
  assert.equal(scoreOf({ test: { right: 86, questions: 293, date: "2026-12-26" } }), "Right answers in our test: 86% (293 questions, December 2026)");
  assert.match(scoreOf({}), /not measured yet/);
  assert.equal(factsOf({ tools: "internet", test: { right: 78, questions: 293, date: "2026-12-26" } }), "questions and internet, no changes to the model; 78% right of 293 test questions, December 2026");
  assert.match(factsOf({ tools: true }), /changes the model; not measured yet/);
  assert.match(scoreOf(undefined), /not measured yet/);
});
