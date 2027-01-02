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
// Which questions are shared, and what goes (share-questions.js, ADR-0051).   node workspace/tests/share-questions.test.mjs
import assert from "node:assert/strict";
globalThis.location = { href: "https://app.example.org/app/workspace.html" };
const { createSharing, exampleOf, shareable, SHARE_KEY } = await import("../share-questions.js");
import { helpText, helpTopicFor } from "../help.js";
import { SITE } from "../../config.js";

assert.equal(exampleOf("url models/physics/projectile-drag.qs"), "models/physics/projectile-drag.qs");
for (const s of ["file models/penguins.qs", "url shared/plan.qs", "url models/../shared/plan.qs", "url https://x.org/models/a.qs", "new (not saved yet)", "file x (relative data paths)", undefined]) assert.equal(exampleOf(s), null, String(s));

const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }, sent = [], tick = () => new Promise((r) => setTimeout(r, 5));
const S = { source: "url models/penguins.qs", model: {}, edited: false, dirty: false, site: { version: "9" } };
let offered = true, fails = false;
const sh = createSharing({ S, offered: () => offered, fileHash: async () => "ab".repeat(32), languageModel: () => "gemma", log: () => {}, store, send: async (u, o) => { if (fails) throw new Error("offline"); sent.push({ u: String(u), ...o, body: JSON.parse(o.body) }); return { ok: true }; } });
const cell = (q, more = {}) => ({ question: q, status: "Thinking…", ...more });
const play = async (c, own, between = () => {}) => { sh.begin(c, own); sh.settle(); between(); Object.assign(c, { status: "", text: c.text ?? "Gentoo." }); sh.settle(); sh.settle(); await tick(); return sent.splice(0); };

assert.ok(sh.asks() && !sh.on(), "not chosen yet: off, and the app may ask once");
assert.deepEqual(await play(cell("a")), [], "without a choice nothing goes");
sh.set(false); assert.ok(!sh.asks()); assert.deepEqual(await play(cell("a")), [], "no thanks");
sh.set(true); assert.equal(mem.get(SHARE_KEY), "1");
const c = cell("Which is heaviest?", { cost: { size: "S", seconds: 3, requests: 1 }, tables: { t: { rows: [[1]] } }, notes: ["n"], answer: { before: "Gentoo.", bad: ["7"] } }), [one, ...rest] = await play(c);
assert.equal(rest.length, 0, "once");
assert.equal(one.u, "https://app.example.org/questions"); assert.equal(one.credentials, "omit");
assert.deepEqual(one.body, { id: c.shared, model: "models/penguins.qs", model_sha256: "ab".repeat(32), question: "Which is heaviest?", answer: "Gentoo.", app: "9", size: "S", language_model: "gemma", cost: { seconds: 3, requests: 1 }, number_warning: true }, "these fields and no others");
assert.match(c.shared, /^[0-9a-f]{16}$/);
assert.equal((await play(cell("/formula"))).length, 0, "a command is no question");
assert.equal((await play(cell("What does this step do?"), false)).length, 0, "the app's own words");
for (const x of [{ edited: true }, { dirty: true }, { source: "file own.qs" }]) { Object.assign(S, x); assert.equal((await play(cell("mine"))).length, 0, JSON.stringify(x)); Object.assign(S, { edited: false, dirty: false, source: "url models/penguins.qs" }); }
const ch = await play(cell("Add a chart"), true, () => { S.edited = true; });
assert.ok(ch[0].body.changed_model && !("answer" in ch[0].body), "changed meanwhile: the question without the answer"); S.edited = false;
assert.equal((await play(cell("x"), true, () => { S.model = {}; })).length, 0, "another model opened meanwhile");
assert.equal((await play(cell("x"), true, () => sh.set(false))).length, 0, "turned off meanwhile"); sh.set(true);
offered = false; assert.ok(!sh.on() && /does not collect/.test(sh.state().text)); assert.equal((await play(cell("x"))).length, 0, "a site that takes none"); offered = true;
fails = true; const f = cell("x"); await play(f); assert.ok(!f.shared, "not sent: no code"); fails = false;
assert.ok(shareable({ question: "q", nameAsk: { choices: ["A"] }, text: "Which one?\n\n1. A" }, { id: "1", model: "m", version: "9" }).asked_back);

const off = helpText("privacy", SITE), on = helpText("privacy", { ...SITE, shareQuestions: true, owner: "Quopt" });
assert.ok(!/choose to share/.test(off) && /Questions you choose to share/.test(on) && /Claude by Anthropic/.test(on) && /30 days/.test(on));
assert.ok(!/choose to share/.test(helpText("terms", SITE)) && /choose to share/.test(helpText("terms", { ...SITE, shareQuestions: true })));
assert.equal(helpTopicFor("Do you share my questions?")?.id, "privacy");
console.log("share-questions tests passed");
