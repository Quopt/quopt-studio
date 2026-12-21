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
// node app/workspace/tests/markdown.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { mdToHTML, mdToText, mdSections, inline } from "../markdown.js";

assert.equal(inline("a **b** *c* `d<e>`"), "a <strong>b</strong> <em>c</em> <code>d&lt;e&gt;</code>");
assert.equal(inline("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
assert.equal(inline("[x](javascript:void)"), "x");
assert.equal(inline("[x](https://a.org/p)"), '<a href="https://a.org/p" target="_blank" rel="noopener">x</a>');
assert.equal(inline("2 * 3 * 4"), "2 * 3 * 4");

const html = mdToHTML("# T\n\nSome *text*\nmore.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n  x = y / 2\n\n```\n<b>\n```");
assert.ok(html.includes("<h1>T</h1>"));
assert.ok(html.includes("<p>Some <em>text</em> more.</p>"));
assert.ok(html.includes("<ul><li>one</li><li>two</li></ul>"));
assert.ok(html.includes("<th>a</th>") && html.includes("<td>2</td>"));
assert.ok(html.includes('<p class="formula">x = y / 2</p>'));
assert.ok(html.includes("<pre><code>&lt;b&gt;</code></pre>"));
assert.ok(!/<script/i.test(mdToHTML("<script>x</script>")));

assert.equal(mdToText("## A\n**b** `c`"), "A\nb c");
assert.deepEqual(mdSections("# T\nintro\n## One\nx\n## Two\ny").map((s) => s.title), ["T", "One", "Two"]);

// Every module has an explanation page with the sections of STEP_CATALOGUE §7.4.
const dir = new URL("../../python/modules/", import.meta.url);
const jsons = readdirSync(dir).filter((f) => f.endsWith(".json"));
for (const f of jsons) {
  const md = readFileSync(new URL(f.replace(/\.json$/, ".md"), dir), "utf8");
  const titles = mdSections(md).map((s) => s.title);
  assert.ok(titles.some((t) => /theory|one step or sectors/i.test(t)), `${f}: no theory section`);
  assert.ok(titles.includes("References"), `${f}: no references`);
  assert.ok(!/<script|javascript:/i.test(mdToHTML(md)), f);
}
// a code span in double backticks may hold a backtick (column names in data.compute)
assert.equal(inline("`` `Mean income` * 2 ``"), "<code>`Mean income` * 2</code>");
console.log(`markdown tests passed (${jsons.length} explanation pages)`);
