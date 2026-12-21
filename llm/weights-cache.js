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

export const WEBLLM_CACHES = ["webllm/model", "webllm/wasm", "webllm/config"];

/**
 * @param {CacheStorage} store   the browser's caches (or a stand-in in tests)
 * @param {{id: string}[]} models  the models this release knows (llmConfig.models)
 * @returns {Promise<{removed: string[], kept: number}>}
 */
export async function pruneWeights(store, models) {
  const ids = new Set(models.map((m) => m.id));
  // A compiled-code file is named after its model without "-MLC" (Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm).
  const stems = [...ids].map((id) => id.replace(/-MLC$/, ""));
  const removed = [];
  let kept = 0;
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
export async function weightsCached(store, modelId) {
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
