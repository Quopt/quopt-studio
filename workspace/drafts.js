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
// Drafts: no work lost (ROADMAP A30). Every change to a model is kept in the
// browser's private file storage (OPFS), one file per model source, until the
// model is saved as a file. After a crash, a closed tab, or opening another
// model, the unsaved work is offered back on Home. Without OPFS the drafts
// go to localStorage. Nothing leaves the computer.
// Pure apart from the storage handed in; tested in tests/drafts.test.mjs.

// A short, stable name for a source ("url models/bathtub_sd.qs").
export function draftId(source) {
  let h = 0x811c9dc5;
  for (const ch of String(source ?? "")) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return `d${h.toString(16).padStart(8, "0")}`;
}
const isFull = (e) => /quota|full|space/i.test(`${e?.name ?? ""} ${e?.message ?? ""}`);

// Storage in OPFS: a folder of JSON files. null when OPFS is not there.
export async function opfsStore(folder = "qs-drafts") {
  let dir;
  try { dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true }); } catch { return null; }
  return {
    kind: "opfs",
    async get(k) { try { return await (await (await dir.getFileHandle(`${k}.json`)).getFile()).text(); } catch { return null; } },
    async set(k, v) { const w = await (await dir.getFileHandle(`${k}.json`, { create: true })).createWritable(); await w.write(v); await w.close(); },
    async del(k) { try { await dir.removeEntry(`${k}.json`); } catch { /* not there */ } },
    async keys() { const out = []; for await (const name of dir.keys()) if (name.endsWith(".json")) out.push(name.slice(0, -5)); return out; },
  };
}
// Storage in localStorage, for browsers without OPFS.
export function localStore(ls = globalThis.localStorage, prefix = "qs.draft.") {
  return {
    kind: "localStorage",
    async get(k) { return ls.getItem(prefix + k); },
    async set(k, v) { ls.setItem(prefix + k, v); },
    async del(k) { ls.removeItem(prefix + k); },
    async keys() { const out = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k?.startsWith(prefix)) out.push(k.slice(prefix.length)); } return out; },
  };
}

// The draft store. save() keeps the newest text per source; while a write is
// under way `pending` is above 0 (the page then warns before it closes).
export function createDrafts(store) {
  let pending = 0, lastError = null;
  const chain = new Map(); // id -> promise of the write in progress
  const api = {
    get kind() { return store?.kind ?? "none"; },
    get pending() { return pending; },
    get lastError() { return lastError; },
    async save(source, { text, title = "", dirty = true, at = new Date().toISOString(), from } = {}) {
      if (!store) return { ok: false, error: "no browser storage" };
      const id = draftId(source);
      pending++;
      const p = (chain.get(id) ?? Promise.resolve()).then(async () => {
        try {
          await store.set(id, JSON.stringify({ source, title, dirty, savedAt: at, text, ...(from ? { from } : {}) }));
          lastError = null;
          return { ok: true };
        } catch (e) {
          lastError = { full: isFull(e), message: String(e?.message ?? e) };
          return { ok: false, full: isFull(e), error: lastError.message };
        } finally { pending--; }
      });
      chain.set(id, p);
      return p;
    },
    async load(source) {
      const t = await store?.get(draftId(source));
      try { return t ? JSON.parse(t) : null; } catch { return null; }
    },
    // Opening a model afresh does not lose the work kept for it: the draft moves to a name of
    // its own, so new changes to that model do not write over it. `from` is the model it belongs to.
    async setAside(source) {
      await chain.get(draftId(source));
      const d = await api.load(source);
      if (!d) return { ok: true };
      const r = await api.save(`${source} (kept ${d.savedAt})`, { text: d.text, title: d.title, dirty: d.dirty, at: d.savedAt, from: source });
      if (r.ok) await api.drop(source); // only when the copy is safe
      return r;
    },
    async drop(source) { await chain.get(draftId(source)); await store?.del(draftId(source)); },
    // Every draft without its text, newest first: {id, source, title, dirty, savedAt, bytes, from}.
    async list() {
      if (!store) return [];
      const out = [];
      for (const k of await store.keys()) {
        const t = await store.get(k);
        try { const d = JSON.parse(t); out.push({ id: k, source: d.source, title: d.title, dirty: !!d.dirty, savedAt: d.savedAt, bytes: t.length, ...(d.from ? { from: d.from } : {}) }); } catch { /* broken: skip */ }
      }
      return out.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
    },
  };
  return api;
}
