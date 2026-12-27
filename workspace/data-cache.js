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
// Local copies of referenced datasets (ADR-0022), in the browser's Origin
// Private File System (OPFS). The page owns the cache; a compute Worker gets a
// File object for a run and reads it with FileReaderSync, so no Worker needs
// an OPFS lock.
//
//   const cache = await openCache();          // null if this browser has no OPFS
//   cache.entry(url)                          // {key, file, bytes, fingerprint, lastUsed, pinned, stored, evicted}
//   await cache.file(url)                     // File or null; marks it used
//   await cache.store(url, {fingerprint, bytes, keep, onProgress})
//   await cache.pin(url, true)
//
// Space: before a copy is written, room is made with planEviction (least
// recently used first; never pinned copies, never copies in `keep`, the sets
// the open model or a running task uses). If there is still no room, nothing
// is written and the set stays remote. An evicted copy keeps its record
// (evicted: true), so the data block can say so.

import { planEviction, versionOf } from "./data-ref.js";

const DIR = "qs-data";
const INDEX = "index.json";

export async function openCache() {
  try {
    if (!navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(DIR, { create: true });
    let index = {};
    try {
      index = JSON.parse(await (await (await dir.getFileHandle(INDEX)).getFile()).text()).entries ?? {};
    } catch { /* first use */ }
    for (const e of Object.values(index)) if (e.before) { await dir.removeEntry(e.before).catch(() => {}); delete e.before; }
    return new DataCache(dir, index);
  } catch {
    return null;
  }
}

const nameFor = (url) => {
  let h = 2166136261; // FNV-1a, only to get a short, safe file name
  for (let i = 0; i < url.length; i += 1) h = Math.imul(h ^ url.charCodeAt(i), 16777619) >>> 0;
  return `d_${h.toString(16)}_${Date.now().toString(36)}`;
};

export class DataCache {
  constructor(dir, index) {
    this.dir = dir;
    this.index = index; // url -> entry
    this.busy = new Map(); // url -> Promise of a store() in progress
  }

  entries() {
    return Object.values(this.index);
  }

  entry(url) {
    return this.index[url] ?? null;
  }

  async #save() {
    const w = await (await this.dir.getFileHandle(INDEX, { create: true })).createWritable();
    await w.write(JSON.stringify({ format: 1, entries: this.index }));
    await w.close();
  }

  async usage() {
    const est = (await navigator.storage.estimate?.()) ?? {};
    return { usage: est.usage ?? 0, quota: est.quota ?? 0 };
  }

  // The local copy as a File, or null. Marks it as used (LRU).
  async file(url) {
    const e = this.index[url];
    if (!e?.stored) return null;
    try {
      const f = await (await this.dir.getFileHandle(e.file)).getFile();
      if (f.size !== e.bytes) throw new Error("size differs");
      e.lastUsed = Date.now();
      await this.#save();
      return f;
    } catch {
      await this.#forget(url, false);
      return null;
    }
  }

  async #removeFile(e) {
    if (e?.file) await this.dir.removeEntry(e.file).catch(() => {});
    if (e?.before) await this.dir.removeEntry(e.before).catch(() => {});
  }

  async #forget(url, evicted) {
    const e = this.index[url];
    if (!e) return;
    await this.#removeFile(e);
    if (evicted) this.index[url] = { ...e, file: null, stored: false, evicted: true, evictedAt: Date.now() };
    else delete this.index[url];
    await this.#save();
  }

  async drop(url) {
    return this.#forget(url, false);
  }

  // The source was asked again and still gives the same answer.
  async checked(url) {
    if (!this.index[url]) return;
    this.index[url].checkedAt = Date.now();
    await this.#save();
  }

  async pin(url, on) {
    const e = (this.index[url] ??= { key: url, file: null, stored: false, bytes: 0, fingerprint: "" });
    e.pinned = Boolean(on);
    await this.#save();
  }

  // Copy url into the cache: fetched straight from its host (A9b; fetchURL is the
  // address without its fragment). init: fetch options
  // (the SDMX Accept header). through: what the question goes through (askSdmx of source-fetch.js).
  // keep: Set of URLs that must not be evicted. Resolves to
  // {ok, evicted: [url], reason, fingerprint, bytes}.
  store(url, opts) {
    if (!this.busy.has(url)) {
      const p = this.#store(url, opts).finally(() => this.busy.delete(url));
      this.busy.set(url, p);
    }
    return this.busy.get(url);
  }

  async #store(url, { fingerprint = "", bytes, keep = new Set(), onProgress = () => {}, fetchURL, init = {}, stated = false, through = (ask) => ask() } = {}) {
    const need = Number.isInteger(bytes) ? bytes : 0;
    const { usage, quota } = await this.usage();
    const keepAll = new Set([...keep, url]);
    const plan = planEviction(this.entries(), need, quota ? quota - usage : Infinity, keepAll);
    if (!plan.ok) return { ok: false, evicted: [], reason: `not enough browser storage for ${url.split("/").pop()} (free ${Math.round((quota - usage) / 2 ** 20)} MB)` };
    for (const k of plan.evict) await this.#forget(k, true);

    const old = this.index[url];
    const file = nameFor(url);
    const handle = await this.dir.getFileHandle(file, { create: true });
    let w;
    try {
      let r;
      // A network failure is tried once more after a short wait: statistical
      // offices drop a connection now and then (A9b).
      for (let i = 0; ; i++) {
        try { r = await through(() => fetch(fetchURL ?? url.split("#")[0], { cache: "no-store", ...init })); break; }
        catch (e) { if (e.status) throw e; if (i >= 1 || !globalThis.navigator?.onLine) { e.network = true; throw e; } await new Promise((res) => setTimeout(res, 1500)); }
      }
      if (!r.ok || !r.body) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
      w = await handle.createWritable();
      const reader = r.body.getReader();
      let done = 0;
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        await w.write(value);
        done += value.length;
        onProgress(done, need);
      }
      await w.close();
      w = null;
      // More bytes than stated is no fault: a host that compresses states the compressed size (raw.githubusercontent.com).
      if (need && done < need) throw new Error(`got ${done} bytes, expected ${need}`);
      const got = stated ? "" : versionOf(r.headers); // the source stated its version elsewhere (source-version.js)
      await this.#removeFile(old);
      this.index[url] = { ...(old?.titles ? { titles: old.titles } : {}), key: url, file, bytes: done, fingerprint: got || fingerprint, stored: true, evicted: false,
        pinned: old?.pinned ?? false, lastUsed: Date.now(), storedAt: Date.now() };
      await this.#save();
      return { ok: true, evicted: plan.evict, fingerprint: got || fingerprint, bytes: done };
    } catch (e) {
      await w?.abort?.().catch(() => {});
      await this.dir.removeEntry(file).catch(() => {});
      return { ok: false, evicted: plan.evict, reason: String(e.message ?? e), network: !!e.network, status: e.status ?? 0 };
    }
  }

  // A file the person downloaded from the source themselves (A9b, a host
  // without CORS): kept as the local copy of url, as if it had been fetched.
  // linger: a run may still be reading the old copy, so its file stays until the
  // copy is replaced again, dropped, or the app is opened again.
  // What the source says its columns mean goes with the copy, for the next model that uses it (column-names.js).
  async noteTitles(url, titles) {
    if (!this.index[url]?.stored || !Object.keys(titles ?? {}).length) return;
    this.index[url].titles = titles;
    await this.#save();
  }

  async put(url, blob, { fingerprint = "", keep = new Set(), linger = false } = {}) {
    const { usage, quota } = await this.usage();
    const plan = planEviction(this.entries(), blob.size, quota ? quota - usage : Infinity, new Set([...keep, url]));
    if (!plan.ok) return { ok: false, evicted: [], reason: "not enough browser storage for this file" };
    for (const k of plan.evict) await this.#forget(k, true);
    const old = this.index[url], file = nameFor(url);
    const w = await (await this.dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(blob);
    await w.close();
    const before = linger && old?.stored ? old.file : null;
    await this.#removeFile(before ? { file: old.before } : old?.file === file ? null : old);
    const fp = fingerprint || `dropped:${blob.size}:${blob.lastModified ?? ""}`;
    this.index[url] = { ...(old?.titles ? { titles: old.titles } : {}), key: url, file, bytes: blob.size, fingerprint: fp, stored: true, evicted: false, pinned: old?.pinned ?? false,
      lastUsed: Date.now(), storedAt: Date.now(), dropped: true, ...(before ? { before } : {}) };
    await this.#save();
    return { ok: true, evicted: plan.evict, fingerprint: fp, bytes: blob.size };
  }
}
