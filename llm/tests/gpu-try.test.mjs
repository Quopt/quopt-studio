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
// The note of a size at work on the GPU, found back when the page went down (gpu-try.js).
import assert from "node:assert/strict";
import { GpuTry } from "../gpu-try.js";

const m = new Map();
const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
const held = new Set();
const locks = { request: (name) => { held.add(name); return new Promise(() => {}); }, query: async () => ({ held: [...held].map((name) => ({ name })) }) };
const page = (id) => new GpuTry({ store, locks, id });

const a = page("a"), b = page("b");
assert.equal(await b.interrupted(), null, "nothing noted");
a.begin("M", "loading");
assert.equal(await b.interrupted(), null, "the other page lives: it is at work, not stopped");
a.end();
assert.equal(m.size, 0, "a normal end leaves nothing");
a.begin("M", "writing");
held.delete("qs-gpu-try-a"); // page a went down: the browser frees its lock
const cut = await b.interrupted();
assert.ok(cut.size === "M" && cut.phase === "writing");
assert.equal(await b.interrupted(), null, "told once");
a.begin(null, "writing");
b.begin("S", "loading");
a.end();
assert.equal(m.size, 1, "a page removes only its own note");
console.log("gpu-try: a page that went down is found, a living one is not");
process.exit(0);
