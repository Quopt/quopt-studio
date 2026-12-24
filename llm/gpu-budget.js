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
// GPU memory budget shared by all Quopt Studio tabs in this browser (ADR-0017).
// WebGPU cannot report free GPU memory, and on an integrated GPU every tab's
// model comes out of the same main memory: two large models in two tabs made
// a laptop's GPU driver hang (2026-12-16). So each tab that holds a model
// registers its size (WebLLM's vram figure, config.js gpuGB) in localStorage,
// and a tab may only load a model when the total stays within the budget
// (llmConfig.gpuBudgetGB: 6 GB = one Large, or up to three Small). The check
// and the reservation happen under a Web Lock, so two tabs cannot both pass at
// once. Each tab renews its entry every few seconds; entries of tabs that
// closed or crashed expire.
// One tab holds the assistant (owner, 2026-12-21: "one owner per model and per
// AI"): with `exclusive` (the app's setting) a tab may not load a model while
// another tab holds one, whatever the budget. "Use it here" asks the other tab
// over a BroadcastChannel to let go of its model (requestRelease); that tab
// unloads it and says "released".

const KEY = "qs.gpu.tabs";
const LOCK = "qs-gpu-budget";
export const RENEW_MS = 3000;
export const STALE_MS = 10000;

// Pure check, also used by the unit tests. entries: {tabId: {gb, model, t}}.
export function budgetCheck(entries, { tabId, needGB, budgetGB, now, exclusive = false }) {
  const others = Object.entries(entries ?? {})
    .filter(([id, e]) => id !== tabId && e && e.gb > 0 && now - e.t < STALE_MS)
    .map(([id, e]) => ({ id, gb: e.gb, model: e.model }));
  const usedGB = others.reduce((a, e) => a + e.gb, 0);
  const ok = exclusive ? !others.length : usedGB + needGB <= budgetGB + 1e-9;
  return { ok, usedGB, others, freeGB: Math.max(0, budgetGB - usedGB), ...(exclusive && others.length ? { otherTab: true } : {}) };
}

// Before loading: is there enough memory at all? navigator.deviceMemory is the
// computer's main memory in GB (Chrome and Edge, rounded, at most 8). Below
// 8 GB a model above 3 GB (Medium, Large) is refused, and so is one that takes more than 4 GB of
// that memory itself (ramGB: Gemma 4 E4B on LiteRT-LM, measured 2026-12-24).
export function memoryCheck(model, deviceMemory = globalThis.navigator?.deviceMemory) {
  if (deviceMemory && deviceMemory < 8 && (model.gpuGB > 3 || model.ramGB > 4)) {
    return { ok: false, reason: `This computer reports ${deviceMemory} GB of memory; ${model.label.split(":")[0]} needs ${model.gpuGB > 3 ? `${model.gpuGB} GB of GPU memory` : `about ${model.ramGB} GB of free memory`} and could make the system hang. Use XS.` };
  }
  return { ok: true };
}

export class GpuBudget {
  constructor(budgetGB, { exclusive = false } = {}) {
    this.budgetGB = budgetGB;
    this.exclusive = exclusive;
    this.tabId = crypto.randomUUID();
    this.mine = null; // {gb, model} while this tab holds a model
    this.channel = "BroadcastChannel" in globalThis ? new BroadcastChannel(LOCK) : null;
    this.onRelease = () => {};
    this.onReleaseRequest = async () => {}; // another tab asks for the assistant: unload, then release()
    this.waiters = new Set();
    this.channel?.addEventListener("message", (ev) => {
      if (ev.data === "released") { this.onRelease(); for (const w of this.waiters) w(); return; }
      if (ev.data?.type === "release-request" && ev.data.from !== this.tabId && this.mine) Promise.resolve(this.onReleaseRequest(ev.data)).catch(() => {});
    });
    // The register (localStorage) reaches this tab by itself, sometimes just after "released": then
    // whoever waits for a free register looks again.
    addEventListener("storage", (ev) => { if (ev.key === KEY || ev.key === null) for (const w of this.waiters) w(); });
    setInterval(() => this.#renew(), RENEW_MS);
    addEventListener("pagehide", () => this.#write(null));
  }

  #read() {
    try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
  }

  #write(entry) {
    const all = this.#read();
    const now = Date.now();
    for (const [id, e] of Object.entries(all)) if (!e || now - e.t >= STALE_MS) delete all[id];
    if (entry) all[this.tabId] = { ...entry, t: now };
    else delete all[this.tabId];
    localStorage.setItem(KEY, JSON.stringify(all));
  }

  #renew() {
    if (this.mine) this.#write(this.mine);
  }

  async #locked(fn) {
    return navigator.locks ? navigator.locks.request(LOCK, fn) : fn();
  }

  // Reserve room for a model; returns budgetCheck()'s result. This tab's own
  // earlier model does not count: it is unloaded before the new one loads.
  async reserve(model) {
    return this.#locked(() => {
      const r = budgetCheck(this.#read(), { tabId: this.tabId, needGB: model.gpuGB, budgetGB: this.budgetGB, now: Date.now(), exclusive: this.exclusive });
      if (r.ok) {
        this.mine = { gb: model.gpuGB, model: model.id };
        this.#write(this.mine);
      }
      return r;
    });
  }

  // Does another live tab hold a model now? (auto-load at start waits then)
  othersHold() {
    return budgetCheck(this.#read(), { tabId: this.tabId, needGB: 0, budgetGB: this.budgetGB, now: Date.now() }).others.length > 0;
  }

  // Which other tab holds a language model now (null when none).
  holder() {
    return budgetCheck(this.#read(), { tabId: this.tabId, needGB: 0, budgetGB: this.budgetGB, now: Date.now() }).others[0] ?? null;
  }

  // "Use it here": ask the tab that holds a model to let go of it. Resolves true
  // when no other tab holds one any more (released, or its entry expired). "released" can arrive
  // before the register of the other tab does, so not the message but the register decides: it is
  // read again after each message and each change, until it is free or the time is up.
  async requestRelease(timeoutMs = 20000) {
    if (!this.othersHold()) return true;
    const done = new Promise((res) => {
      const stop = () => { this.waiters.delete(look); clearTimeout(timer); res(); };
      const look = () => { if (!this.othersHold()) stop(); };
      const timer = setTimeout(stop, timeoutMs);
      this.waiters.add(look);
    });
    this.channel?.postMessage({ type: "release-request", from: this.tabId });
    await done;
    return !this.othersHold();
  }

  // After the model is unloaded (or failed to load): free the room, tell other tabs.
  async release() {
    if (!this.mine) return;
    this.mine = null;
    await this.#locked(() => this.#write(null));
    this.channel?.postMessage("released");
  }
}
