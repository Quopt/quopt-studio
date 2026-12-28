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
// Old language model weights out of the browser's cache (ROADMAP A34). WebLLM
// keeps the weights, the compiled model code and the configuration in Cache
// Storage ("webllm/model", "webllm/wasm", "webllm/config"), by address. When a
// release changes a model, the old files would stay there, often gigabytes:
// this removes every cached file under vendor/models/<id>/ or
// vendor/model-libs/<file> that the current configuration no longer names.
// Files from elsewhere are left alone.
// Models on LiteRT-LM (config.js litert) are kept by that library in a Storage Bucket of its own,
// in pieces: a "manifest" per model names its address and its sections. The names below are those
// of @litert-lm/core 0.21.0 (dist/model_cache/). Such a bucket exists in Chrome and Edge only; in
// another browser the same entries are in Cache Storage (litert-worker.js).

const LITERT_CACHE = "litertlm-models";
export const MANIFEST = "https://litertlm-model-cache.invalid/model/", SECTION = "https://litertlm-model-cache.invalid/section/";
export const NOTE = "https://quopt-studio.invalid/half/"; // of a download that is not finished (model-download.js)
const urlOf = (r) => (typeof r === "string" ? r : r.url);
// The id of a model is the name of its repository on Hugging Face (config.js weightsURL).
const modelOf = (url) => decodeURIComponent(/(?:\/vendor\/models|^https:\/\/huggingface\.co\/[^/]+)\/([^/]+)\//.exec(url ?? "")?.[1] ?? "");
const pageBuckets = () => globalThis.navigator?.storageBuckets;

// The library's cache, made when it is not there yet, in the place and with the setting it uses itself.
export async function openLitertCache({ buckets = pageBuckets(), store = globalThis.caches } = {}) {
  const home = buckets?.open ? (await buckets.open(LITERT_CACHE, { durability: "strict" })).caches : store;
  if (!home?.open) throw new Error("this browser has no storage for a language model");
  return home.open(LITERT_CACHE);
}

// What the library keeps: {cache, bucket, models: [{url, size, sections, request}], keys}, or null.
// halves: downloads that are not finished, [{url, size, parts, request}].
// bucket is null where it is in Cache Storage.
export async function litertCache(buckets = pageBuckets(), store = globalThis.caches) {
  const home = buckets?.keys ? buckets : store;
  if (!home?.keys || !(await home.keys()).includes(LITERT_CACHE)) return null;
  const bucket = home === buckets ? await buckets.open(LITERT_CACHE) : null, cache = await (bucket?.caches ?? store).open(LITERT_CACHE);
  const keys = await cache.keys(), models = [];
  for (const r of keys.filter((k) => urlOf(k).startsWith(MANIFEST))) {
    const m = await (await cache.match(r))?.json().catch(() => null);
    if (m) models.push({ url: m.url ?? "", size: m.size ?? 0, sections: (m.sections ?? []).map((s) => s.url), request: r });
  }
  const halves = [];
  for (const r of keys.filter((k) => urlOf(k).startsWith(NOTE))) {
    const h = await (await cache.match(r))?.json().catch(() => null);
    if (h) halves.push({ url: h.url ?? "", size: h.size ?? 0, parts: h.parts ?? [], request: r });
  }
  return { bucket, home, cache, keys, models, halves };
}

// How much disk the first load of a model takes, for each byte it keeps. LiteRT-LM (config.js litert)
// stores one large file, and Chrome holds the whole download in a temporary file while it writes it.
// For messages only: a page cannot see the free disk. Chrome reports a quota of 10.7 GB to every site,
// also with 81 GB free (2026-12-24), so a check on this need would refuse the model everywhere.
export const firstLoad = (model) => (model?.litert ? 2.05 : 1);

// Room for a model in the browser's storage for this site, in bytes; null when the browser does not say.
export async function storageRoom(storage = globalThis.navigator?.storage, buckets = pageBuckets()) {
  const est = await storage?.estimate?.().catch(() => null);
  if (!est?.quota) return null;
  const b = await litertCache(buckets).catch(() => null); // Cache Storage is in est.usage already
  return Math.max(0, est.quota - (est.usage ?? 0) - ((await b?.bucket?.estimate?.().catch(() => null))?.usage ?? 0));
}

export const WEBLLM_CACHES = ["webllm/model", "webllm/wasm", "webllm/config"];

/**
 * @param {CacheStorage} store   the browser's caches (or a stand-in in tests)
 * @param {{id: string, litert?: object}[]} models  the models this release knows (llmConfig.models)
 * @param {object} buckets       the browser's Storage Buckets (or a stand-in in tests)
 * @returns {Promise<{removed: string[], kept: number}>}
 */
export async function pruneWeights(store, models, buckets = pageBuckets()) {
  const ids = new Set(models.map((m) => m.id));
  // A compiled-code file is named after its model without "-MLC" (Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm).
  const stems = [...ids].map((id) => id.replace(/-MLC$/, ""));
  const removed = [];
  let kept = 0;
  const lit = await litertCache(buckets, store).catch(() => null);
  if (lit && !models.some((m) => m.litert)) { // also what a stopped download left
    await lit.home.delete(LITERT_CACHE);
    removed.push(...lit.models.map((m) => m.url));
  } else if (lit) {
    const old = lit.models.filter((m) => !ids.has(modelOf(m.url))), stay = new Set(lit.models.filter((m) => !old.includes(m)).flatMap((m) => m.sections));
    for (const m of old) { await lit.cache.delete(m.request); removed.push(m.url); }
    // Sections go only with their model: those without one may be half of a download.
    const oldHalves = lit.halves.filter((h) => !ids.has(modelOf(h.url)));
    for (const h of lit.halves) if (!oldHalves.includes(h)) for (const p of h.parts) stay.add(p.url);
    for (const h of oldHalves) { await lit.cache.delete(h.request); removed.push(h.url); }
    const gone = new Set([...old.flatMap((m) => m.sections), ...oldHalves.flatMap((h) => h.parts.map((p) => p.url))].filter((s) => !stay.has(s)));
    for (const r of lit.keys) if (gone.has(urlOf(r))) await lit.cache.delete(r);
    kept += lit.models.length - old.length;
  }
  if (!store?.keys) return { removed, kept };
  const names = await store.keys();
  for (const name of names.filter((n) => WEBLLM_CACHES.includes(n))) {
    const cache = await store.open(name);
    for (const req of await cache.keys()) {
      const url = typeof req === "string" ? req : req.url;
      const model = /\/vendor\/models\/([^/]+)\//.exec(url)?.[1];
      const lib = /\/vendor\/model-libs\/([^/?#]+)/.exec(url)?.[1];
      const old = (model && !ids.has(decodeURIComponent(model))) || (lib && !stems.some((s) => decodeURIComponent(lib).startsWith(s)));
      if (old) { await cache.delete(req); removed.push(url); } else kept++;
    }
  }
  return { removed, kept };
}

// Are all weights of one model in the browser's cache? WebLLM keeps the list of
// shards (tensor-cache.json; ndarray-cache.json in older releases) next to the shards themselves; all must be there,
// so loading reads nothing from the network (auto-load at start, ADR-0017).
export async function weightsCached(store, modelId, buckets = pageBuckets()) {
  const lit = await litertCache(buckets, store).catch(() => null), have = new Set(lit?.keys.map(urlOf));
  if (lit?.models.some((m) => modelOf(m.url) === modelId && m.sections.length && m.sections.every((s) => have.has(s)))) return true;
  if (!store?.keys || !(await store.keys()).includes("webllm/model")) return false;
  const cache = await store.open("webllm/model");
  const mine = (await cache.keys()).filter((r) => decodeURIComponent(typeof r === "string" ? r : r.url).includes(`/${modelId}/`));
  const list = mine.find((r) => /(tensor|ndarray)-cache\.json/.test(typeof r === "string" ? r : r.url));
  if (!list) return false;
  try {
    const records = (await (await cache.match(list)).json())?.records ?? [];
    const shards = new Set(mine.map((r) => /\/([^/?#]+\.bin)/.exec(typeof r === "string" ? r : r.url)?.[1]).filter(Boolean));
    return records.length > 0 && records.every((x) => shards.has(String(x.dataPath).split("/").pop()));
  } catch { return false; }
}
