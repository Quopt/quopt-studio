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
// Where the language models come from (config.js weightsURL, ADR-0045; owner, 2026-12-26): this
// server, or Hugging Face for a site on GitHub Pages. Run: node app/llm/tests/weights-source.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { llmConfig, SITE, VENDOR_URL, weightsURL } from "../../config.js";
import { helpText } from "../../workspace/help.js";

const fetched = readFileSync(new URL("../../tools/fetch_vendor.py", import.meta.url), "utf8");
const models = llmConfig.models.filter((m) => m.litert);
assert.equal(models.length, 3);
for (const m of models) {
  assert.equal(weightsURL(m), `${VENDOR_URL}models/${m.id}/${m.litert.file}`, "this server, unless the site says otherwise");
  assert.equal(weightsURL(m, "elsewhere"), weightsURL(m), "no other place");
  assert.equal(weightsURL(m, "huggingface"), `https://huggingface.co/${m.litert.repo}/resolve/${m.litert.revision}/${m.litert.file}`);
  assert.match(m.litert.revision, /^[0-9a-f]{40}$/, "a commit, not a branch");
  assert.equal(m.litert.repo.split("/")[1], m.id, "weights-cache.js finds the model by the name of its repository");
  assert.ok(fetched.includes(`"repo": "${m.litert.repo}",\n         "revision": "${m.litert.revision}", "file": "${m.litert.file}"`.replaceAll("\n", fetched.includes("\r\n") ? "\r\n" : "\n")), `${m.id}: the same file as fetch_vendor.py`);
}
const text = (site) => helpText("privacy", { ...SITE, ...site }, { notices: [], sources: [], changelog: "" });
assert.ok(/come from this website too/.test(text({})) && /The web server that serves the app logs the IP address without its last part/.test(text({})) && !/come from Hugging Face/.test(text({})));
assert.ok(/come from Hugging Face/.test(text({ weights: "huggingface", host: "github" })) && /GitHub serves the app/.test(text({ weights: "huggingface", host: "github" })) && !/come from this website too|The web server that serves the app logs/.test(text({ weights: "huggingface", host: "github" })));
console.log("weights-source: all checks passed");
