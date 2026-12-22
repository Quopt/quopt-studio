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
// node app/workspace/tests/drafts.test.mjs — drafts keep unsaved work (A30).
import assert from "node:assert/strict";
import { createDrafts, localStore, draftId } from "../drafts.js";

const mem = () => { const m = new Map(); return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const d = createDrafts(localStore(mem()));
assert.equal(draftId("url models/a.qs"), draftId("url models/a.qs"));
assert.notEqual(draftId("url models/a.qs"), draftId("url models/b.qs"));
assert.deepEqual(await d.save("url models/a.qs", { text: "A1", title: "A", at: "2026-12-18T10:00:00Z" }), { ok: true });
await d.save("url models/b.qs", { text: "B1", title: "B", at: "2026-12-18T11:00:00Z" });
await d.save("url models/a.qs", { text: "A2", title: "A", at: "2026-12-18T12:00:00Z" });
assert.equal((await d.load("url models/a.qs")).text, "A2", "the newest text per source");
assert.deepEqual((await d.list()).map((x) => [x.title, x.dirty]), [["A", true], ["B", true]], "newest first");
await d.drop("url models/a.qs");
assert.equal(await d.load("url models/a.qs"), null);
assert.equal(d.pending, 0);

// Writes in a row land in order; pending counts them while they run.
const slow = { kind: "test", v: new Map(), async get(k) { return this.v.get(k) ?? null; }, async set(k, v) { await new Promise((r) => setTimeout(r, 5)); this.v.set(k, v); }, async del(k) { this.v.delete(k); }, async keys() { return [...this.v.keys()]; } };
const s = createDrafts(slow);
const p1 = s.save("x", { text: "1" }), p2 = s.save("x", { text: "2" });
assert.equal(s.pending, 2);
await Promise.all([p1, p2]);
assert.equal((await s.load("x")).text, "2");
assert.equal(s.pending, 0);

// Storage full: the save says so, and the next good save clears it.
const full = { ...slow, v: new Map(), async set() { const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; throw e; } };
const f = createDrafts(full);
const r = await f.save("x", { text: "big" });
assert.equal(r.ok, false); assert.equal(r.full, true); assert.equal(f.lastError.full, true);
assert.deepEqual(await createDrafts(null).save("x", { text: "t" }), { ok: false, error: "no browser storage" });

// Opening a model afresh sets its draft aside under its own name: later work does not write over it.
const k = createDrafts(localStore(mem()));
await k.save("url m.qs", { text: "MINE", title: "M", at: "2026-12-22T10:00:00Z" });
assert.equal((await k.setAside("url m.qs")).ok, true);
assert.equal(await k.load("url m.qs"), null);
await k.save("url m.qs", { text: "NEW", title: "M", at: "2026-12-22T11:00:00Z" });
const kept = (await k.list()).find((x) => x.from === "url m.qs");
assert.equal((await k.load(kept.source)).text, "MINE");
assert.equal((await k.load("url m.qs")).text, "NEW");
assert.equal((await k.setAside("url none.qs")).ok, true, "nothing kept: nothing to do");
// Storage full while setting aside: the draft stays where it was.
const tight = { ...slow, v: new Map() };
const t = createDrafts(tight);
await t.save("x", { text: "MINE" });
tight.set = full.set;
assert.equal((await t.setAside("x")).ok, false);
assert.equal((await t.load("x")).text, "MINE");
console.log("drafts: kept per model, newest first, written in order, and a full storage is reported");
