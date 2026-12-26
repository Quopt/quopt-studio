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
import { pruneWeights, weightsCached, storageRoom } from "../weights-cache.js";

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

// Models on LiteRT-LM: a Storage Bucket with a manifest per model and its sections.
const C = "https://litertlm-model-cache.invalid/model/", sec = (x) => `${C}section/${x}`;
function fakeBuckets(models, extra = []) {
  const left = new Map([...models.flatMap((m) => [[`${C}k:${m.url}`, { url: m.url, size: 10, sections: m.sections.map((s) => ({ url: sec(s) })) }], ...m.sections.map((s) => [sec(s), null])]), ...extra.map((s) => [sec(s), null])]);
  const all = new Set(["litertlm-models"]);
  const cache = { keys: async () => [...left.keys()].map((url) => ({ url })), match: async (r) => ({ json: async () => left.get(r.url) }), delete: async (r) => left.delete(r.url) };
  return { left, all, keys: async () => [...all], open: async () => ({ caches: { open: async () => cache }, estimate: async () => ({ usage: 3e9 }) }), delete: async (n) => { all.delete(n); } };
}
const lm = (id) => `${B}models/${id}/x.litertlm`, New = { id: "new-lm", litert: { file: "x.litertlm" } };
let bk = fakeBuckets([{ url: lm("old-lm"), sections: ["a", "both"] }, { url: lm("new-lm"), sections: ["b", "both"] }], ["half"]);
assert.equal(await weightsCached(undefined, "new-lm", bk), true);
assert.equal(await weightsCached(undefined, "other", bk), false);
let pr = await pruneWeights(undefined, [New], bk);
assert.deepEqual(pr, { removed: [lm("old-lm")], kept: 1 });
assert.deepEqual([...bk.left.keys()].filter((k) => k.includes("section")).sort(), ["b", "both", "half"].map(sec), "a shared section and half a download stay");
bk.left.delete(sec("b")); assert.equal(await weightsCached(undefined, "new-lm", bk), false, "a section missing");
pr = await pruneWeights(undefined, models, bk);
assert.ok(pr.removed.length === 1 && !bk.all.size, "no model on LiteRT-LM to keep: the whole bucket goes");
assert.equal(await storageRoom({ estimate: async () => ({ quota: 10e9, usage: 2e9 }) }, fakeBuckets([])), 5e9);
assert.equal(await storageRoom({ estimate: async () => ({}) }, null), null);
// A browser without Storage Buckets keeps the same entries in Cache Storage (litert-worker.js).
{ const b = fakeBuckets([{ url: lm("old-lm"), sections: ["a"] }, { url: lm("new-lm"), sections: ["b"] }]);
  const plain = { keys: b.keys, delete: b.delete, open: async (n) => (await b.open()).caches.open(n) };
  assert.equal(await weightsCached(plain, "new-lm", undefined), true);
  assert.deepEqual(await pruneWeights(plain, [New], undefined), { removed: [lm("old-lm")], kept: 1 });
  assert.equal(await weightsCached(plain, "old-lm", undefined), false);
  assert.ok((await pruneWeights(plain, models, undefined)).removed.length === 1 && !b.all.size, "and all of it goes when no model needs it"); }
// A site that gets its models from Hugging Face (config.js weightsURL): found, and removed, by the same id.
{ const hf = (id) => `https://huggingface.co/litert-community/${id}/resolve/0123/x.litertlm`, b = fakeBuckets([{ url: hf("old-lm"), sections: ["a"] }, { url: hf("new-lm"), sections: ["b"] }]);
  assert.equal(await weightsCached(undefined, "new-lm", b), true);
  assert.deepEqual(await pruneWeights(undefined, [New], b), { removed: [hf("old-lm")], kept: 1 }); }
console.log("weights-cache tests passed");
