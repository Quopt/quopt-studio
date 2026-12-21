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
// Old weights leave the cache when a release changes a model (A34).
import assert from "node:assert/strict";
import { pruneWeights, weightsCached } from "../weights-cache.js";

function fakeStore(entries) {
  const caches = new Map(Object.entries(entries).map(([n, urls]) => [n, new Set(urls)]));
  return {
    keys: async () => [...caches.keys()],
    open: async (n) => ({ keys: async () => [...caches.get(n)].map((url) => ({ url })), delete: async (r) => caches.get(n).delete(r.url) }),
    left: (n) => [...caches.get(n)],
  };
}
const B = "https://studio.example/vendor/";
const store = fakeStore({
  "webllm/model": [`${B}models/Qwen3-1.7B-q4f16_1-MLC/resolve/main/params_shard_0.bin`, `${B}models/Qwen2.5-1.5B-q4f16_1-MLC/resolve/main/params_shard_0.bin`],
  "webllm/wasm": [`${B}model-libs/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm`, `${B}model-libs/Qwen2.5-1.5B-old-webgpu.wasm`],
  "webllm/config": [`${B}models/Qwen3-1.7B-q4f16_1-MLC/resolve/main/mlc-chat-config.json`],
  "qs-data": [`${B}models/Qwen2.5-1.5B-q4f16_1-MLC/resolve/main/x.bin`],
});
const models = [{ id: "Qwen3-1.7B-q4f16_1-MLC" }];
const r = await pruneWeights(store, models);
assert.deepEqual(r.removed.map((u) => u.split("/vendor/")[1]), ["models/Qwen2.5-1.5B-q4f16_1-MLC/resolve/main/params_shard_0.bin", "model-libs/Qwen2.5-1.5B-old-webgpu.wasm"]);
assert.equal(r.kept, 3);
assert.equal(store.left("qs-data").length, 1, "caches other than WebLLM's are left alone");
assert.deepEqual(await pruneWeights(undefined, models), { removed: [], kept: 0 }, "no Cache Storage: nothing to do");
// All shards of a model cached: the assistant may load at start (no download).
const M = `${B}models/Qwen3-8B-q4f16_1-MLC/resolve/main/`;
const shardStore = (urls, records) => ({
  keys: async () => ["webllm/model"],
  open: async () => ({ keys: async () => urls.map((url) => ({ url })), match: async () => ({ json: async () => ({ records }) }) }),
});
const recs = [{ dataPath: "params_shard_0.bin" }, { dataPath: "params_shard_1.bin" }];
assert.equal(await weightsCached(shardStore([`${M}tensor-cache.json`, `${M}params_shard_0.bin`, `${M}params_shard_1.bin`], recs), "Qwen3-8B-q4f16_1-MLC"), true);
assert.equal(await weightsCached(shardStore([`${M}tensor-cache.json`, `${M}params_shard_0.bin`], recs), "Qwen3-8B-q4f16_1-MLC"), false, "a shard missing");
assert.equal(await weightsCached(shardStore([`${M}params_shard_0.bin`], recs), "Qwen3-8B-q4f16_1-MLC"), false, "no shard list");
assert.equal(await weightsCached(shardStore([`${M}tensor-cache.json`, `${M}params_shard_0.bin`, `${M}params_shard_1.bin`], recs), "Qwen3-4B-q4f16_1-MLC"), false, "another model");
assert.equal(await weightsCached(undefined, "x"), false);
console.log("weights-cache tests passed");
