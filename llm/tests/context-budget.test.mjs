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
// node app/llm/tests/context-budget.test.mjs — the context budget (owner, 2026-12-20).
import assert from "node:assert/strict";
import { TokenCounter, promptLimit, ANSWER_RESERVE, shortenLines, shortenText, digest, shrinkTable, fitMessages, toolText, historyLimit } from "../context-budget.js";

// 1. One counter, calibrated on WebLLM's own count.
const c = new TokenCounter();
assert.equal(c.text("x".repeat(320)), 100);
c.calibrate(3000, 1000);
assert.ok(c.ratio < 3.2 && c.ratio > 2.9, `moves towards 3.0: ${c.ratio}`);
const r0 = c.ratio;
c.calibrate(3000, 100000); // implausible: ignored
assert.equal(c.ratio, r0);
c.calibrate(10, 5); // too small to learn from
assert.equal(c.ratio, r0);

// Every digit is a token of its own: a table of long numbers is far longer than its length says.
{
  const d = new TokenCounter();
  assert.equal(d.text("1234567890"), 10);
  const rows = Array.from({ length: 400 }, (_, i) => `${i} | 0.0480871${i} | 18250.5`).join("\n");
  assert.ok(d.text(rows) > rows.length / 2, "digits are counted one by one");
  assert.ok(d.text(shortenText(rows, 200, d)) <= 215, "a table of numbers is cut to its real length");
  d.calibrate(3000, 1600, 1000); // 1,000 digits and 2,000 other characters in 600 tokens
  assert.ok(d.ratio > 3.2 && d.ratio < 3.4, `learns from the other characters only: ${d.ratio}`);
}

// One tool result is cut by its length: a table of numbers keeps its rows.
assert.equal(toolText({ text: "1234567890".repeat(80) }, 300), "1234567890".repeat(80));

// 3. Room for the answer per task.
assert.ok(promptLimit("choose") > promptLimit("form"), "a tool choice leaves more room for the prompt than a form");
assert.equal(promptLimit("tool", 4096), Math.floor((4096 - ANSWER_RESERVE.tool) * 0.95));
assert.ok(promptLimit("tool", 8192) > promptLimit("tool", 4096));

// A fresh conversation at the same share of every context: 3200 of 4096 (XS, S, M), 2400 of 3072 (L).
assert.equal(historyLimit(3200, 4096), 3200);
assert.equal(historyLimit(3200), 3200);
assert.equal(historyLimit(3200, 3072), 2400);

// 2. Shortening, never refusing.
const long = Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n");
const s = shortenLines(long, 10);
assert.ok(s.startsWith("line 0") && s.includes("left out") && s.endsWith("line 49"));
assert.equal(shortenLines("a\nb", 10), "a\nb");
assert.ok(c.text(shortenText("word ".repeat(2000), 100, c)) <= 115);
assert.equal(digest("First line\nsecond\nthird"), "First line (+2 line(s), shortened)");
const t = { schema: [{ name: "region" }, { name: "income" }], rows: Array.from({ length: 40 }, (_, i) => [`r${i}`, i === 33 ? 999 : i === 21 ? -5 : i]), num_rows: 40 };
const st = shrinkTable(t, 8);
assert.equal(st.rows.length, 8);
assert.ok(st.rows.some((r) => r[1] === 999) && st.rows.some((r) => r[1] === -5), "the extremes stay");
assert.match(st.note, /8 of 40 rows shown, with the lowest and highest income/);
assert.equal(shrinkTable({ columns: ["a"], rows: [[1]] }, 8).rows.length, 1);

const msgs = [
  { role: "system", content: "rules ".repeat(200) },
  { role: "user", content: "old question\n" + "old detail ".repeat(400) },
  { role: "assistant", content: "old answer\n" + "x ".repeat(300) },
  { role: "user", content: "Question: why?\n" + Array.from({ length: 300 }, (_, i) => `row ${i} | ${i * 3}`).join("\n") },
];
const fit = fitMessages(msgs, 1500, new TokenCounter());
assert.ok(fit.trimmed && fit.fits, `fits: ${fit.tokens}`);
assert.equal(fit.msgs[0].content, msgs[0].content, "the system message stays");
assert.match(fit.msgs[1].content, /^old question \(\+1 line\(s\), shortened\)$/, "an older turn becomes one line");
assert.ok(fit.msgs[3].content.startsWith("Question: why?"), "the question itself stays");
assert.deepEqual(fitMessages([{ role: "user", content: "short" }], 100).trimmed, false);

// 4. A tool's answer as short text.
const tt = toolText({ text: "The pipeline has 3 steps.", notes: ["It ran in 1.2 s."], tables: { pipeline: { columns: ["step", "seconds"], rows: [["a", 0.5], ["b", 0.7]], num_rows: 2 } } });
assert.equal(tt, "The pipeline has 3 steps.\n- It ran in 1.2 s.\nTable pipeline (2 rows):\nstep | seconds\na | 0.5\nb | 0.7");
const arr = toolText(Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, title: `Step ${i}` })));
assert.match(arr, /^- id: s0; title: Step 0/);
assert.match(arr, /\(18 more; ask with offset 12\)/);
assert.match(toolText({ step: "x", params: { n: 5 }, problems: [] }), /step: x\nparams:\nn: 5/);
assert.ok(c.text(toolText({ text: "y ".repeat(5000) }, 300, c)) <= 320, "bounded");
console.log("context-budget: counter, reserves, shortening, fitting and tool text ok");
