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
// WebLLM patches A and B (app/tools/fetch_vendor.py WEBLLM_LOAD_PATCHES, owner 2026-12-24): the
// shards download in order, 4 at a time, and each goes onto the GPU as soon as it is in the cache,
// with one GPU wait per shard. Runs the patched fetchTensorCacheInternal of vendor/web-llm with a
// fake cache and GPU. Without vendor/ (run fetch_vendor.py) it reports SKIPPED, never passed.
import assert from "node:assert/strict";
import fs from "node:fs";
import { WEBLLM_VERSION } from "../../config.js";

const file = process.env.QS_WEBLLM_JS ?? new URL(`../../../vendor/web-llm/${WEBLLM_VERSION}/index.js`, import.meta.url);
if (!fs.existsSync(file)) {
  console.log(`webllm-load-patch tests SKIPPED: no ${file} (run python app/tools/fetch_vendor.py)`);
  process.exit(0);
}
const src = fs.readFileSync(file, "utf8");
assert.ok(src.includes("Quopt Studio patch A") && src.includes("Quopt Studio patch B"), "vendor WebLLM is not patched: run fetch_vendor.py");
const head = "fetchTensorCacheInternal(tensorCacheUrl, list, device, artifactCache, signal) {";
let at = src.indexOf(head) + head.length, depth = 1, end = at;
while (depth) { const c = src[end++]; if (c === "{") depth++; else if (c === "}") depth--; }
const __awaiter = (thisArg, _a, _P, gen) => new Promise((resolve, reject) => {
  const g = gen.apply(thisArg, []);
  const step = (r) => r.done ? resolve(r.value) : Promise.resolve(r.value).then((v) => { try { step(g.next(v)); } catch (x) { reject(x); } }, (x) => { try { step(g.throw(x)); } catch (y) { reject(y); } });
  try { step(g.next()); } catch (x) { reject(x); }
});
const DeviceStrToEnum = { cpu: 1, webgpu: 15 };
const fetchInternal = new Function("__awaiter", "getPerformance", "DeviceStrToEnum",
  `return function (tensorCacheUrl, list, device, artifactCache, signal) {${src.slice(at, end - 1)}}`)(__awaiter, () => performance, DeviceStrToEnum);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shardOf = (url) => Number(url.match(/_(\d+)\.bin/)[1]);

async function load({ n = 12, cached = [], failAt = -1 } = {}) {
  const log = [], progress = [], inCache = new Set(cached.map((i) => `http://x/m/params_shard_${i}.bin`));
  let fetches = 0, syncs = 0, waiting = 0, mostWaiting = 0, error = null;
  const list = Array.from({ length: n }, (_, i) => ({ dataPath: `params_shard_${i}.bin`, nbytes: 100,
    records: ["a", "b"].map((x) => ({ name: `w${i}${x}`, shape: [25], dtype: "float32", format: "raw", nbytes: 100, byteOffset: 0 })) }));
  const cache = {
    async hasAllKeys(keys) { return keys.every((k) => inCache.has(k)); },
    async addToCache(url) {
      if (inCache.has(url)) return;
      const i = shardOf(url);
      fetches++; log.push(["start", i]);
      await sleep(5 + (i * 7) % 13);
      if (i === failAt) { log.push(["failed", i]); throw new Error("network down"); }
      inCache.add(url); log.push(["downloaded", i]);
    },
    async fetchWithCache(url) { await this.addToCache(url); log.push(["load", shardOf(url)]); return new Uint8Array(100); },
  };
  const device = { deviceType: DeviceStrToEnum.webgpu, async sync() { syncs++; waiting = 0; await sleep(1); } };
  const runtime = {
    initProgressCallback: [(r) => progress.push(r)], env: { logger: () => {} },
    getPackedBF16Bytes: () => 0, withNewScope: (f) => f(), detachFromCurrentScope: (x) => x, empty: () => ({ dispose() {} }),
    loadTensorCacheRecordData() { mostWaiting = Math.max(mostWaiting, ++waiting); }, tensorCacheUpdate() {},
  };
  let timer;
  const hang = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("hangs")), 5000); });
  await Promise.race([fetchInternal.call(runtime, "http://x/m/", list, device, cache, undefined), hang]).catch((x) => { error = x; });
  clearTimeout(timer);
  const at = (kind, i) => log.findIndex((x) => x[0] === kind && x[1] === i);
  return { log, progress, fetches, syncs, mostWaiting, error, at };
}

// A fresh download: in order, overlapping, one GPU wait per shard.
const r = await load();
assert.equal(r.error, null);
for (let i = 0; i < 12; i++) assert.ok(r.at("downloaded", i) < r.at("load", i), `shard ${i} loaded before it was downloaded`);
assert.deepEqual(r.log.filter((x) => x[0] === "start").map((x) => x[1]), [...Array(12).keys()], "downloads start in order");
assert.deepEqual(r.log.filter((x) => x[0] === "load").map((x) => x[1]), [...Array(12).keys()], "shards load in order");
assert.ok(r.at("load", 0) < r.at("downloaded", 11), "loading starts while shards still download");
assert.equal(r.syncs, 12, "one GPU wait per shard");
assert.ok(r.mostWaiting <= 2, "at most one shard's tensors wait for the GPU");
const texts = r.progress.map((p) => p.text ?? "");
assert.ok(texts.findIndex((t) => t.startsWith("Loading")) > texts.map((t) => t.startsWith("Fetching")).lastIndexOf(true), "while downloading, the progress shows the download");
assert.equal(r.progress.at(-1).progress, 1);

// A stopped download continues where it stopped; a full cache downloads nothing.
assert.equal((await load({ cached: [0, 1, 2, 3, 4, 5, 6] })).fetches, 5);
const all = await load({ cached: [...Array(12).keys()] });
assert.equal(all.error, null);
assert.equal(all.fetches, 0);
assert.equal(all.log.filter((x) => x[0] === "load").length, 12);

// A failed download ends the load with its error, without hanging, and stops the other downloads.
for (const failAt of [0, 5, 11]) {
  const bad = await load({ failAt });
  assert.match(String(bad.error), /network down/, `failed shard ${failAt}`);
  assert.ok(!bad.log.some((x) => x[0] === "load" && x[1] >= failAt), "nothing from the failed shard on is loaded");
  const failed = bad.log.findIndex((x) => x[0] === "failed");
  assert.ok(!bad.log.slice(failed).some((x) => x[0] === "start"), "no new downloads start after an error");
}
console.log("webllm-load-patch tests passed");
