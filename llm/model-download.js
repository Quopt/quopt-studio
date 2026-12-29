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
// Downloads the file of a language model ahead of the first question, without starting the model
// (owner, 2026-12-28): the first load is then as short as every later one. Nothing here touches the GPU.
// The file comes in parts of PART bytes, and each part is stored when it is in. A tab that closes loses
// one part at most: the next visit goes on where this one stopped. LiteRT-LM's own download keeps
// nothing of a large file that did not finish, because the weights of a model are one section of it.
//
// When all parts are in, a manifest in the form of the library names them as its sections. The library
// (@litert-lm/core 0.21.0, dist/model_cache/) then finds the model as if it had stored it, and nothing in
// litert-worker.js is different. It checks the manifest when it reads it; one that it does not know counts
// as "not there", and it downloads the model itself. Until then a note of our own keeps the list of parts.
import { litertCache, openLitertCache, weightsCached, MANIFEST, NOTE, SECTION } from "./weights-cache.js";

export const PART = 64 * 2 ** 20; // also what a part takes of the computer's memory while it comes in
const QUIET_MS = 60_000; // no byte for this long: ask again
const WAITS = [2000, 5000, 15_000, 30_000, 60_000]; // between two tries of one part
const LOCK = "qs-model-download:"; // one tab downloads a model; another one waits and sees how far it is

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fail = (cause, message) => Object.assign(new Error(message), { cause });

// What a server says about the file: its size, and a mark that changes when the file does.
export const fileFacts = (r) => ({ size: Number(r?.headers.get("Content-Length")) || 0, mark: r?.headers.get("ETag") ?? r?.headers.get("Last-Modified") ?? "" });

/** How much of a model is stored of a download that is not finished: {bytes, size}, or null. */
export async function halfDownloaded(url, { buckets, store } = {}) {
  const half = (await litertCache(buckets, store).catch(() => null))?.halves.find((h) => h.url === url);
  return half ? { bytes: half.parts.reduce((n, p) => n + p.end - p.begin, 0), size: half.size } : null;
}

/** Forget a download that is not finished. */
export async function dropHalf(url, { buckets, store } = {}) {
  const lit = await litertCache(buckets, store).catch(() => null), half = lit?.halves.find((h) => h.url === url);
  if (!half) return;
  const used = new Set(lit.models.flatMap((m) => m.sections));
  await lit.cache.delete(half.request);
  for (const p of half.parts) if (!used.has(p.url)) await lit.cache.delete(p.url);
}

/**
 * Download a model file, or the rest of it, and store it for LiteRT-LM. Resolves when the whole file is there.
 * The error has a cause: "stopped" (signal), "busy" (another tab does it, with wait: false), "ranges" (the server
 * gives no parts of a file), "network". A full storage gives the browser's own QuotaExceededError.
 * @param {{id: string, url: string, size: number, mark?: string}} file
 * @param {(got: number, all: number) => void} o.onProgress
 */
export async function downloadModel({ id, url, size, mark = "" }, { onProgress = () => {}, signal, wait = true, part = PART, waits = WAITS, quietMs = QUIET_MS, buckets, store, locks = globalThis.navigator?.locks, fetcher = (...a) => fetch(...a) } = {}) {
  const at = { buckets, store };
  const stopped = () => { if (signal?.aborted) throw fail("stopped", "the download was stopped"); };
  const there = () => weightsCached(store ?? globalThis.caches, id, buckets);
  const run = async () => {
    stopped();
    if (!size) throw fail("ranges", "the server does not say how large the file is");
    if (await there()) { onProgress(size, size); return; }
    const cache = await openLitertCache(at), note = NOTE + encodeURIComponent(url);
    let parts = [];
    const had = await (await cache.match(note))?.json().catch(() => null);
    // Only parts of this same file count, and only while they are really stored.
    if (had?.size === size && had.mark === mark && had.part === part) {
      const have = new Set((await cache.keys()).map((r) => r.url));
      parts = had.parts.filter((p) => have.has(p.url));
    } else if (had) await dropHalf(url, at);
    const keep = () => cache.put(note, new Response(JSON.stringify({ url, size, mark, part, parts }), { headers: { "Content-Type": "application/json" } }));
    let got = parts.reduce((n, p) => n + p.end - p.begin, 0);
    await keep(); // another tab sees that this one is at it
    onProgress(got, size);
    for (let begin = 0; begin < size; begin += part) {
      if (parts.some((p) => p.begin === begin)) continue;
      const end = Math.min(size, begin + part);
      const bytes = await onePart(begin, end, (n) => onProgress(got + n, size));
      const sha256 = hex(await crypto.subtle.digest("SHA-256", bytes)), to = SECTION + sha256;
      stopped();
      await cache.put(to, new Response(bytes, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(bytes.length) } }));
      parts.push({ begin, end, sha256, url: to });
      got += end - begin;
      await keep();
    }
    parts.sort((a, b) => a.begin - b.begin);
    const have = new Set((await cache.keys()).map((r) => r.url));
    if (!parts.every((p) => have.has(p.url))) throw fail("network", "a part of the model is gone from the browser's storage");
    await cache.put(`${MANIFEST}k:${encodeURIComponent(url)}`, new Response(JSON.stringify({ format: "litertlm-model-manifest", version: 1, key: url, url, size, storedAt: new Date().toISOString(), header: "",
      sections: parts.map((p, index) => ({ index, begin: p.begin, end: p.end, sha256: p.sha256, embeddedSha256: false, url: p.url })) }), { headers: { "Content-Type": "application/json" } }));
    await cache.delete(note);
    onProgress(size, size);
  };
  // One part, asked again after a pause when the connection fails.
  async function onePart(begin, end, onBytes) {
    for (let i = 0; ; i++) {
      stopped();
      const gate = new AbortController(), off = () => gate.abort();
      signal?.addEventListener("abort", off, { once: true });
      let quiet = setTimeout(off, quietMs);
      try {
        // no-store: the browser would keep a second copy of these gigabytes (litert-worker.js).
        const r = await fetcher(url, { headers: { Range: `bytes=${begin}-${end - 1}` }, cache: "no-store", signal: gate.signal });
        if (r.status === 200) { off(); throw fail("ranges", "the server gives no parts of a file"); }
        if (r.status !== 206) throw new Error(`HTTP ${r.status}`);
        const out = new Uint8Array(end - begin), reader = r.body.getReader();
        let n = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          clearTimeout(quiet); quiet = setTimeout(off, quietMs);
          if (n + value.length > out.length) throw new Error("more bytes than asked for");
          out.set(value, n); n += value.length;
          onBytes(n);
        }
        if (n !== out.length) throw new Error(`${n} of ${out.length} bytes came in`);
        return out;
      } catch (e) {
        stopped();
        if (e?.cause === "ranges") throw e;
        if (i >= waits.length) throw fail("network", `the model could not be downloaded: ${e?.message ?? e}`);
      } finally { clearTimeout(quiet); signal?.removeEventListener("abort", off); }
      await new Promise((r) => { const t = setTimeout(done, waits[i]); function done() { clearTimeout(t); signal?.removeEventListener("abort", done); r(); } signal?.addEventListener("abort", done, { once: true }); });
    }
  }
  if (!locks) return run();
  if (!wait) return locks.request(LOCK + url, { ifAvailable: true }, (l) => { if (!l) throw fail("busy", "another tab downloads this model"); return run(); });
  const look = setInterval(async () => { const h = await halfDownloaded(url, at); if (h && look) onProgress(h.bytes, h.size); }, 1000);
  try {
    return await locks.request(LOCK + url, signal ? { signal } : {}, () => { clearInterval(look); return run(); });
  } catch (e) { stopped(); throw e; } finally { clearInterval(look); }
}

/**
 * Which size to download without being asked, or none and why (owner, 2026-12-28): the size of this
 * computer, a person's choice first, and nothing where no language model can run or one is there already.
 * @param {{on, automated, embedded, hidden, model, saveData, handheld, size, chosen, stored, half, needGB, roomGB}} f  model: "" or why there is none;
 *   stored: a size this computer can run is stored; half: the download of this size had begun
 */
export function downloadAhead({ on = true, automated = false, embedded = false, hidden = false, model = "", saveData = false, handheld = false, size = null, chosen = false, stored = false, half = false, needGB = 0, roomGB = null }) {
  const no = (why) => ({ size: null, why });
  if (embedded) return no("a model on another website has no assistant");
  if (hidden) return no("this model hides the assistant for its readers");
  if (model) return no(model);
  if (!on) return no("switched off in Settings");
  if (automated) return no("a browser that a program drives");
  // One that fits is there. Another one only when a person chose it and its download had begun.
  if (stored && !(chosen && half)) return no("a language model is on this computer already");
  if (saveData) return no("this browser saves data");
  // Gigabytes over a mobile connection, for a model that may not fit: a person picks a size first.
  if (handheld && !chosen) return no("a phone or tablet: choose a size to download it");
  if (roomGB !== null && roomGB < needGB * 1.05) return no(`too little browser storage: ${roomGB.toFixed(1)} GB free, ${needGB.toFixed(1)} GB needed`);
  return { size, why: "" };
}
