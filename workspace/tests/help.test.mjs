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
import { TOPICS, topicOf, helpTopicFor, helpText, EXPERIMENTAL } from "../help.js";
import { SITE, APP_VERSION } from "../../config.js";

const site = { ...SITE, version: APP_VERSION };
const want = ["about", "start", "edit", "keys", "faq", "requirements", "privacy", "terms", "imprint", "source", "licences", "changes", "support"];
assert.deepEqual(TOPICS.map((t) => t.id), want);
for (const t of TOPICS) assert.ok(helpText(t.id, site, { notices: [{ name: "Pyodide", version: "1", license: "MPL-2.0", source: "https://pyodide.org" }], changelog: "## 0.1.0\n\n- the first public version, with models, statistics, data, a notebook, reports, Help and an assistant" }).length > 120, t.id);
assert.ok(helpText("about", site).includes(EXPERIMENTAL) && helpText("terms", site).includes(EXPERIMENTAL), "the experimental notice is in About and the terms");
assert.ok(helpText("source", site).includes("https://github.com/Quopt/quopt-studio") && helpText("source", site).includes(APP_VERSION), "AGPL section 13: the source and its version");
assert.ok(helpText("support", { ...site, support: "" }).includes("not filled in yet"), "an empty support address says so");
assert.ok(helpText("support", { ...site, support: "help@example.org" }).includes("help@example.org"));
assert.ok(/Firefox \| 128 \| 141/.test(helpText("requirements", site)), "requirements from support.js");
assert.ok(helpText("licences", site, { notices: [{ name: "Pyodide", version: "1", license: "MPL-2.0", source: "https://pyodide.org" }], sources: [{ title: "Income", licence: "CC-BY-4.0", attribution: "CBS" }] }).includes("Income: CC-BY-4.0, CBS"));
assert.equal(topicOf("Privacy").id, "privacy");
assert.ok(/version 1\.0\.0[\s\S]*updated[\s\S]*### 0\.1\.0/.test(helpText("changes", site, { changelog: "<!-- c -->\n# Change log\n\nEach release: x\n\n## 0.1.0 — first\n\n- a", updatedFrom: "0.0.9" })), "What's new: the version, the update and the change log");
const asks = { "What are the system requirements?": "requirements", "Does it run in Safari?": "requirements", "Is my data sent anywhere?": "faq",
  "How do I contact support?": "support", "Where is the source code?": "source", "What are the keyboard shortcuts?": "keys", "What about privacy?": "privacy",
  "How do I get started?": "start", "Is there a warranty?": "terms", "Which licence do the included parts have?": "licences", "What's new in this version?": "changes" };
for (const [q, id] of Object.entries(asks)) assert.equal(helpTopicFor(q)?.id, id, q);
for (const q of ["What is the mean of income?", "Why does the queue grow?", "Run the model", "Which group is highest and lowest?", "Compare the scenarios with the base", "Does the data support the claim?"])
  assert.equal(helpTopicFor(q), null, q);
console.log("help tests passed");
