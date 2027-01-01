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
// Help and the legal pages (A28, A35): every topic has text, questions find
// the right topic, site facts are filled in and empty ones say so.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOPICS, topicOf, helpTopicFor, helpText, EXPERIMENTAL } from "../help.js";
import { SITE, APP_VERSION } from "../../config.js";
import { WEB_HOSTS } from "../web-search.js";

const site = { ...SITE, version: APP_VERSION };
const want = ["about", "start", "edit", "charts", "ai", "dashboard", "website", "keys", "faq", "requirements", "privacy", "terms", "imprint", "source", "licences", "changes", "support"];
assert.deepEqual(TOPICS.map((t) => t.id), want);
for (const t of TOPICS) assert.ok(helpText(t.id, site, { notices: [{ name: "Pyodide", version: "1", license: "MPL-2.0", source: "https://pyodide.org" }], changelog: "## 0.1.0\n\n- the first public version, with models, statistics, data, a notebook, reports, Help and an assistant" }).length > 120, t.id);
assert.ok(helpText("about", site).includes(EXPERIMENTAL) && helpText("terms", site).includes(EXPERIMENTAL), "the experimental notice is in About and the terms");
assert.ok(helpText("source", site).includes("https://github.com/Quopt/quopt-studio") && helpText("source", site).includes(APP_VERSION), "AGPL section 13: the source and its version");
assert.ok(helpText("support", { ...site, support: "" }).includes("not filled in yet"), "an empty support address says so");
assert.ok(helpText("support", { ...site, support: "help@example.org" }).includes("help@example.org"));
assert.ok(/Firefox \| 128 \| 141/.test(helpText("requirements", site)), "requirements from support.js");
assert.ok(helpText("licences", site, { notices: [{ name: "Pyodide", version: "1", license: "MPL-2.0", source: "https://pyodide.org" }], sources: [{ title: "Income", licence: "CC-BY-4.0", attribution: "CBS" }] }).includes("Income: CC-BY-4.0, CBS"));
assert.equal(topicOf("Privacy").id, "privacy");
assert.ok(/version 1\.0\.0[\s\S]*updated[\s\S]*### 0\.1\.0/.test(helpText("changes", { ...site, version: "1.0.0" }, { changelog: "<!-- c -->\n# Change log\n\nEach release: x\n\n## 0.1.0 — first\n\n- a", updatedFrom: "0.0.9" })), "What's new: the version, the update and the change log");
// The guide for a model that suits the assistant: the same text as on GitHub, without links that only work there.
const guide = readFileSync(new URL("../../MODEL_FOR_AI.md", import.meta.url), "utf8"), ai = helpText("ai", site, { modelForAi: guide }), aiShort = helpText("ai", site, { modelForAi: guide }, { short: true });
assert.ok(ai.startsWith("# Make your model easy for the AI\n\nThe assistant") && ai.includes("## What names cannot do") && !ai.includes("<!--") && !/\]\((?!https:)/.test(ai), "the whole guide, its links work in the app");
assert.ok(aiShort.includes("5. Ask your model ten questions") && !aiShort.includes("## ") && aiShort.length < 1500, "an answer in the notebook gives the short part");
assert.ok(/could not be loaded.*https:/.test(helpText("ai", site, { modelForAi: "" })), "without the file: where it is");
assert.equal(helpText("faq", site, {}, { short: true }), helpText("faq", site), "a topic without a short part stays whole");
const asks = { "How do I make my model easy for the assistant?": "ai", "How do I make my model suitable for AI?": "ai", "What does Chart only mean?": "ai", "How does a model refresh itself?": "dashboard", "What is automatic refresh?": "dashboard", "What are the system requirements?": "requirements", "Does it run in Safari?": "requirements", "Is my data sent anywhere?": "faq",
  "How do I contact support?": "support", "Where is the source code?": "source", "What are the keyboard shortcuts?": "keys", "What about privacy?": "privacy",
  "How do I get started?": "start", "Is there a warranty?": "terms", "Which licence do the included parts have?": "licences", "What's new in this version?": "changes" };
assert.equal(helpTopicFor("What does it cost?")?.id, "faq"); assert.equal(helpTopicFor("What does it cost to use Quopt Studio?")?.id, "faq");
assert.equal(helpTopicFor("How much does it cost to hire a boat for 3 hours?"), null, "a question about the data of a model");
for (const [q, id] of Object.entries(asks)) assert.equal(helpTopicFor(q)?.id, id, q);
for (const q of ["Refresh every 10 minutes", "Make a dashboard", "What is the mean of income?", "Why does the queue grow?", "Run the model", "Which group is highest and lowest?", "Compare the scenarios with the base", "Does the data support the claim?", "Show the chart only for Utrecht", "Is AI the largest sector?", "What does this model mean for the assistant professors?"])
  assert.equal(helpTopicFor(q), null, q);
// Privacy names every service the app can ask, and does not promise more than is true (owner, 2026-12-22).
const privacy = helpText("privacy", { ...site, webSearch: "" });
const trusted = JSON.parse(readFileSync(new URL("../../data/trusted_hosts.json", import.meta.url), "utf8")).hosts;
for (const h of [...trusted, ...WEB_HOSTS]) assert.ok(privacy.includes(h), `Help › Privacy does not name ${h}: add it to outsideServices in help.js`);
assert.ok(!/questions are not sent anywhere/.test(privacy) && /Web search\*\* is off until you turn it on/.test(privacy));
assert.ok(!privacy.includes("search engine of this website"), "no own search engine: not listed");
assert.ok(helpText("privacy", { ...site, webSearch: "https://search.example.org/search?q={q}" }).includes("| search.example.org |"), "the installation's own search engine is listed");
console.log("help tests passed");
