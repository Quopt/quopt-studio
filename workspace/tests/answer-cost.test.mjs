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
//
// What an answer cost (answer-cost.js).   node workspace/tests/answer-cost.test.mjs
import assert from "node:assert/strict";
import { addRequest, costDetail, costOf, costText, noCost } from "../answer-cost.js";

const sum = noCost();
assert.equal(costOf(sum, 3, "S"), null, "answered without the language model");
addRequest(sum, { prompt_tokens: 1000, completion_tokens: 40, extra: { decode_tokens_per_s: 20 } });
addRequest(sum, { prompt_tokens: 1200, completion_tokens: 60, extra: { decode_tokens_per_s: 10 } });
addRequest(sum, null); // an engine that gives no numbers
const c = costOf(sum, 12.34, "S");
assert.deepEqual(c, { size: "S", seconds: 12.3, loading_seconds: 0, requests: 3, tokens_read: 2200, tokens_written: 100, tokens_per_second: 12.5 });
assert.equal(costText(c), "12 s · 100 tokens · 12.5 tokens/s");
assert.match(costDetail(c), /^Size S: 12 s .*3 request\(s\).*2200 tokens read and 100 written, 12\.5 tokens per second/);
sum.loading = 9.4;
assert.equal(costText(costOf(sum, 75.6, "M")), "1 min 16 s (9.4 s loading the language model) · 100 tokens · 12.5 tokens/s");
assert.equal(costText(costOf(sum, 119.7, "M")).slice(0, 9), "2 min 0 s");
assert.equal(costText(costOf(addRequest(noCost(), { completion_tokens: 5, extra: { decode_tokens_per_s: 0 } }), 2.04, "XS")), "2 s · 5 tokens");
for (const old of [undefined, null, {}]) { assert.equal(costText(old), ""); assert.equal(costDetail(old), ""); }
console.log("answer cost tests passed");
