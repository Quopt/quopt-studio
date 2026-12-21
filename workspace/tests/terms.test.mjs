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
// Tests of terms.js (A11): terms found in English and Dutch, linked once, explained from the pages.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PACKS } from "../../locales/index.js";
import { TERM_PAGES, termMatcher, linkTerms, termExplanation } from "../terms.js";
import { mdSections } from "../markdown.js";

const m = termMatcher(PACKS);
const used = new Set();
const html = linkTerms("A balancing loop slows growth; the balancing loop &amp; a delay. Mean &gt; median.", m, used);
assert.equal((html.match(/data-term="balancing_loop"/g) ?? []).length, 1, "a term is linked once per answer");
assert.match(html, /data-term="delay"/);
assert.match(html, /data-term="mean"[^>]*>Mean</);
assert.match(html, /&amp; a/, "entities stay intact");
assert.doesNotMatch(linkTerms("meanwhile streaming joined", m), /data-term/, "no match inside longer words");
assert.match(linkTerms("De balancerende lus remt de groei, met een vertraging.", m), /data-term="balancing_loop".*data-term="delay"/);
assert.equal(linkTerms("", m), "");

// Every term points at a page and a section that exist, and both packs name every term.
const dir = new URL("../../python/modules/", import.meta.url);
const pages = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => [f.replace(/\.md$/, "").replace("_", "."), readFileSync(new URL(f, dir), "utf8")]));
for (const id of Object.keys(TERM_PAGES)) {
  const e = termExplanation(id, pages, mdSections);
  assert.ok(e?.section && e.text.length > 80, `term ${id}: no section found on ${TERM_PAGES[id][0]}`);
  for (const p of PACKS) assert.ok(p.terms?.[id]?.length, `term ${id} has no words in a phrase pack`);
}
console.log(`terms: ${Object.keys(TERM_PAGES).length} terms in English and Dutch, linked once per answer, each explained by a section of a step page`);
