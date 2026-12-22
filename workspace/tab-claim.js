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
// One tab edits a model (owner, 2026-12-21: "one owner per model and per AI").
// Two tabs on the same model both kept their changes as the same draft, and the
// last one to write won. Now the first tab that opens a model holds a Web Lock
// named after the model's source; another tab on that model gets it read-only,
// with "Edit here" to take it over. Taking over steals the lock: the first tab
// learns at once (its lock is released with an AbortError) and turns read-only
// itself. When the editing tab closes or crashes, the browser frees the lock and
// a waiting read-only tab gets it, so editing moves there by itself.
// Without Web Locks (very old browsers) every tab edits, as before.
// No DOM; the Web Locks API is handed in, so tests/tab-claim.test.mjs runs it in Node.
import { draftId } from "./drafts.js";

export const lockName = (source) => `qs-model-${draftId(source)}`;

// onLost(): another tab took this model over. onFree(): the editing tab closed,
// and this read-only tab edits now.
export class ModelClaim {
  constructor({ locks = globalThis.navigator?.locks, onLost = () => {}, onFree = () => {} } = {}) {
    this.locks = locks ?? null;
    this.onLost = onLost;
    this.onFree = onFree;
    this.source = null;
    this.mine = !this.locks; // without Web Locks every tab edits
    this.#reset();
  }
  #release = null; // ends the held lock
  #wait = null; // AbortController of a queued request (read-only, waiting for the editor to close)
  #gen = 0; // a claim for another source makes older callbacks stale

  #reset() {
    this.#release?.();
    this.#release = null;
    this.#wait?.abort();
    this.#wait = null;
  }

  // Hold the lock until released; resolves true once held. A steal by another
  // tab rejects the request: then onLost.
  #hold(name, options, gen) {
    return new Promise((held) => {
      this.locks.request(name, options, (lock) => {
        if (!lock) { held(false); return undefined; }
        if (gen !== this.#gen) { held(false); return undefined; } // the tab moved on to another model
        held(true);
        return new Promise((release) => { this.#release = release; });
      }).catch((e) => {
        held(false);
        if (e?.name === "AbortError" && gen === this.#gen && this.mine && !options.signal?.aborted) { this.mine = false; this.#release = null; this.onLost(); this.#queue(name, gen); }
      });
    });
  }

  // Wait for the editing tab to close; then this tab edits.
  #queue(name, gen) {
    const ac = new AbortController();
    this.#wait = ac;
    this.locks.request(name, { signal: ac.signal }, (lock) => {
      if (!lock || gen !== this.#gen) return undefined;
      this.#wait = null;
      this.mine = true;
      this.onFree();
      return new Promise((release) => { this.#release = release; });
    }).catch(() => { /* aborted: taken over or another model opened */ });
  }

  // Claim the model of `source` (each time a model opens). Returns {mine}.
  async claim(source) {
    // The same model opened again in the tab that edits it: the lock stays. Letting go of it
    // first would make this tab wait for itself, and load the draft over what was just opened.
    if (this.source === source && this.mine && this.#release) return { mine: true };
    this.#gen++;
    this.#reset();
    this.source = source;
    if (!this.locks) { this.mine = true; return { mine: true }; }
    const gen = this.#gen, name = lockName(source);
    this.mine = await this.#hold(name, { ifAvailable: true }, gen);
    if (!this.mine && gen === this.#gen) this.#queue(name, gen);
    return { mine: this.mine };
  }

  // "Edit here": take the model over from the other tab.
  async takeOver() {
    if (!this.locks || this.mine || !this.source) return { mine: true };
    this.#gen++;
    this.#reset();
    const gen = this.#gen;
    this.mine = await this.#hold(lockName(this.source), { steal: true }, gen);
    return { mine: this.mine };
  }

  release() { this.#gen++; this.#reset(); this.mine = false; this.source = null; }
}
