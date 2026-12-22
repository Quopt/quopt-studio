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
// One tab edits a model (tab-claim.js), with a small LockManager that behaves as
// the browser's for exclusive locks: ifAvailable, steal, signal, and a tab that
// closes releases what it holds. The real one: test/browser/recover.mjs.
import assert from "node:assert/strict";
import { ModelClaim, lockName } from "../tab-claim.js";

class FakeLocks {
  constructor() { this.held = new Map(); this.queue = new Map(); }
  #grant(name, entry) {
    const done = Promise.resolve().then(() => entry.cb({ name }));
    this.held.set(name, entry);
    done.then((v) => Promise.resolve(v)).then((v) => { if (this.held.get(name) === entry) this.#free(name); entry.resolve(v); }, (e) => { if (this.held.get(name) === entry) this.#free(name); entry.reject(e); });
  }
  #free(name) {
    this.held.delete(name);
    const q = this.queue.get(name) ?? [];
    const next = q.shift();
    if (next) this.#grant(name, next);
  }
  request(name, options, cb) {
    return new Promise((resolve, reject) => {
      const entry = { cb, resolve, reject, owner: options.owner };
      if (options.steal) {
        const old = this.held.get(name);
        this.held.delete(name);
        if (old) { const e = new Error("stolen"); e.name = "AbortError"; old.reject(e); }
        this.#grant(name, entry);
        return;
      }
      if (!this.held.has(name)) { this.#grant(name, entry); return; }
      if (options.ifAvailable) { Promise.resolve(cb(null)).then(resolve, reject); return; }
      const q = this.queue.get(name) ?? [];
      q.push(entry);
      this.queue.set(name, q);
      options.signal?.addEventListener("abort", () => { const i = q.indexOf(entry); if (i >= 0) { q.splice(i, 1); const e = new Error("aborted"); e.name = "AbortError"; reject(e); } });
    });
  }
  // A tab closes: the browser releases its locks.
  close(tab) { for (const [name, e] of [...this.held]) if (e.owner === tab) this.#free(name); for (const q of this.queue.values()) for (let i = q.length - 1; i >= 0; i--) if (q[i].owner === tab) q.splice(i, 1); }
}
// Each tab's requests carry its name, so close() can release them.
const tabLocks = (locks, tab) => ({ request: (name, options, cb) => locks.request(name, { ...options, owner: tab }, cb) });
const tick = () => new Promise((r) => setTimeout(r, 5));

const locks = new FakeLocks();
const events = [];
const A = new ModelClaim({ locks: tabLocks(locks, "A"), onLost: () => events.push("A lost"), onFree: () => events.push("A free") });
const B = new ModelClaim({ locks: tabLocks(locks, "B"), onLost: () => events.push("B lost"), onFree: () => events.push("B free") });

// 1. The first tab on a model edits it; the second gets it read-only.
assert.equal((await A.claim("url models/bathtub_sd.qs")).mine, true);
assert.equal((await B.claim("url models/bathtub_sd.qs")).mine, false);
assert.ok(lockName("url models/bathtub_sd.qs").startsWith("qs-model-d"));

// The same model opened again in the tab that edits it: it still edits it, without waiting for itself.
assert.equal((await A.claim("url models/bathtub_sd.qs")).mine, true);
await tick();
assert.deepEqual(events, []);

// 2. Another model in the second tab: that one it edits.
assert.equal((await B.claim("url models/penguins.qs")).mine, true);
// and back to the bathtub: read-only again, while A edits it
assert.equal((await B.claim("url models/bathtub_sd.qs")).mine, false);

// 3. "Edit here" in B: B edits, A learns at once that it lost the model.
assert.equal((await B.takeOver()).mine, true);
await tick();
assert.deepEqual(events, ["A lost"]);
assert.equal(A.mine, false);

// 4. B closes (or crashes): A, waiting read-only, edits again by itself.
locks.close("B");
await tick();
assert.deepEqual(events, ["A lost", "A free"]);
assert.equal(A.mine, true);

// 5. A tab that opens another model lets go of the first: a waiting tab gets it.
const C = new ModelClaim({ locks: tabLocks(locks, "C"), onFree: () => events.push("C free") });
assert.equal((await C.claim("url models/bathtub_sd.qs")).mine, false);
await A.claim("url models/epidemic_sd.qs");
await tick();
assert.equal(C.mine, true);
assert.deepEqual(events.slice(-1), ["C free"]);

// 6. Without Web Locks every tab edits, as before.
const D = new ModelClaim({ locks: null });
assert.equal((await D.claim("url models/bathtub_sd.qs")).mine, true);

console.log("tab-claim: one tab edits a model; another is read-only, can take it over, and edits when the first closes");
