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
// node app/workspace/tests/storage-keys.test.mjs — old "statsnow.*" browser
// storage keys move to "qs.*" once (ROADMAP A29).
import assert from "node:assert/strict";
const mem = () => { const m = new Map(); return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
globalThis.localStorage = mem();
const { migrateStorageKeys } = await import("../storage-keys.js");
const s = mem();
s.setItem("statsnow.theme", "dark"); s.setItem("statsnow.textmode", "1"); s.setItem("qs.textmode", "0"); s.setItem("other", "x");
assert.equal(migrateStorageKeys(s), 1, "one key moved; the existing qs.textmode is kept");
assert.equal(s.getItem("qs.theme"), "dark");
assert.equal(s.getItem("qs.textmode"), "0", "a new key is never overwritten");
assert.equal(s.getItem("statsnow.theme"), null);
assert.equal(s.getItem("statsnow.textmode"), null);
assert.equal(s.getItem("other"), "x");
assert.equal(migrateStorageKeys(s), 0, "a second start moves nothing");
assert.equal(migrateStorageKeys(null), 0);
console.log("storage keys: old statsnow.* settings move to qs.* once");
