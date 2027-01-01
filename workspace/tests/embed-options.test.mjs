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
// The options of a model on another website (embed-options.js, ADR-0043; owner, 2026-12-26).
// Run: node app/workspace/tests/embed-options.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { closedPages, DEFAULTS, embedCode, ICONS, isBlocked, readOptions, VERSION } from "../embed-options.js";

assert.deepEqual(readOptions({ qs: "a.qs" }), { options: { ...DEFAULTS, hide: [] }, problems: [] }, "everything is on by default");
const r = readOptions({ start: "Pipeline", topbar: "off", "icon-log": "off", "icon-data": "on", "data-x": "1", class: "c" });
assert.deepEqual([r.options.start, r.options.topbar, r.options.hide, r.problems], ["pipeline", "off", ["log"], []]);
const w = readOptions({ start: "nowhere", run: "maybe", ai: "yes", "icon-lgo": "off", colour: "red", "icon-log": "no" });
assert.equal(w.problems.length, 6, "each mistake is named");
assert.deepEqual(w.options, { ...DEFAULTS, hide: [] }, "and keeps the default");
assert.deepEqual(readOptions({ ai: "off", "icon-assistant": "off" }).problems, []);
assert.deepEqual([readOptions({}).options.ai, readOptions({ ai: "on" }).options.ai, readOptions({ ai: "on" }).problems.length], ["off", "on", 0], "the question field only when the website asks for it");
assert.equal(readOptions({ start: "run", run: "off" }).options.start, "default");
assert.deepEqual(readOptions(null).problems, []);

assert.deepEqual([...closedPages()], ["prompt"], "the page of the assistant is always closed");
assert.deepEqual([...closedPages({ hide: ["pipeline", "notebook"], run: "off" })].sort(), ["analysis", "output", "pipeline", "prompt", "run"]);

assert.ok(isBlocked("bad.example.org", ["bad.example.org"]) && isBlocked("WWW.Bad.example.org.", ["bad.example.org"]) && isBlocked("a.b.example", ["*.b.example"]));
assert.ok(!isBlocked("notbad.example.org", ["bad.example.org"]) && !isBlocked("example.org", ["bad.example.org"]) && !isBlocked("x.example", ["", null]) && !isBlocked("x.example", undefined));

assert.deepEqual(["full", "both", "x"].map((view) => readOptions({ view }).options.view), ["full", "both", "reader"]);

assert.deepEqual(["15", "off", "0", "default"].map((refresh) => readOptions({ refresh }).options.refresh), ["15", "off", "off", "default"]);
assert.equal(readOptions({ refresh: "0.5" }).problems.length, 1);
assert.deepEqual([readOptions({ refresh: "5", run: "off" }).options.refresh, readOptions({ dashboard: "on", view: "full" }).options.dashboard], ["off", "default"]);

const S = "https://studio.example/app/q-studio.js";
assert.equal(embedCode({ qs: "m/a.qs" }, S), `<q-studio qs="m/a.qs"></q-studio>\n<script async src="${S}"></script>`, "only what differs is written");
assert.equal(embedCode({ qs: 'a"b.qs', hide: ["log"], run: "off", height: 500, topbar: undefined }, S).split("\n")[0], '<q-studio qs="a&quot;b.qs" run="off" icon-log="off" height="500"></q-studio>');
assert.equal(embedCode({ qs: "a", version: "1.0.0" }, S).split("\n")[0], '<q-studio qs="a" version="1.0.0"></q-studio>');
assert.ok(!embedCode({ qs: "a", version: "latest" }, S).includes("version") && !readOptions({ version: "1.0.0" }).problems.length);
assert.ok(readFileSync(new URL("../../q-studio.js", import.meta.url), "utf8").includes(String(VERSION)), "the same rule in q-studio.js");
for (const bad of [{ qs: "a", version: "../x" }, {}, { qs: "a", height: 10 }, { qs: "a", start: "x" }, { qs: "a", hide: ["x"] }]) assert.throws(() => embedCode(bad, S));

// The guide for site owners names every icon and every option.
const guide = readFileSync(new URL("../../EMBED.md", import.meta.url), "utf8");
for (const x of [...ICONS.map((i) => `icon-${i}`), ...Object.keys(DEFAULTS), "qs", "height", "title"]) assert.ok(guide.includes(`\`${x}\``), `EMBED.md explains ${x}`);
console.log("embed-options: all checks passed");
