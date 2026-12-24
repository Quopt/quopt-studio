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
// Did the GPU take the whole page (or the browser, or the computer) down (owner, 2026-12-22)?
// Then no error reaches the app. So while a model is put on the GPU or writes, a note is kept
// in localStorage; it is removed when that ends, also with an error, and when the page is
// closed. A note found at the next start, from a page that no longer lives, means it stopped
// in the middle, and the app starts one size lower. Downloading the model code is not noted; the
// weights are, because shards go onto the GPU while the rest downloads (fetch_vendor.py, patch A).
// A living page holds a Web Lock with its own name, which the browser frees when it dies.

const KEY = "qs.gpuTry";
const LOCK = "qs-gpu-try-";

export class GpuTry {
  constructor({ store = globalThis.localStorage, locks = globalThis.navigator?.locks, id = globalThis.crypto.randomUUID() } = {}) {
    this.store = store;
    this.locks = locks;
    this.id = id;
    this.on = null; // "size|phase" noted now
    this.locks?.request?.(LOCK + id, () => new Promise(() => {}))?.catch?.(() => {}); // held as long as the page lives
    globalThis.addEventListener?.("pagehide", () => this.end());
  }

  // phase: "loading" or "writing"
  begin(size, phase) {
    if (!size || this.on === `${size}|${phase}`) return;
    this.on = `${size}|${phase}`;
    try { this.store?.setItem(KEY, JSON.stringify({ size, phase, at: Date.now(), id: this.id })); } catch { /* private mode */ }
  }

  end() {
    if (!this.on) return;
    this.on = null;
    try { if (this.#read()?.id === this.id) this.store.removeItem(KEY); } catch { /* private mode */ }
  }

  #read() {
    try { return JSON.parse(this.store?.getItem(KEY) ?? "null"); } catch { return null; }
  }

  // The note a page left that stopped in the middle, once: {size, phase, at}, or null.
  async interrupted() {
    const x = this.#read();
    if (!x?.size || x.id === this.id) return null;
    const held = (await this.locks?.query?.().catch(() => null))?.held ?? [];
    if (held.some((l) => l.name === LOCK + x.id)) return null; // another tab is at work now
    try { this.store.removeItem(KEY); } catch { /* private mode */ }
    return { size: x.size, phase: x.phase, at: x.at };
  }
}
