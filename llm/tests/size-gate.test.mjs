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
// Size gating (owner, 2026-12-22): a careful first size, never larger by itself, every size may
// be tried, and what is known of a size is told.
import assert from "node:assert/strict";
import { cardMemoryGB, estimateSize, sizeGate, slowNote, keepSpeed, platformOf, gpuMemoryError, SLOW_TPS, FLOOR_TPS, SMOOTH_TPS, TRIES } from "../size-gate.js";

const W = { platform: "windows" }, L8 = { platform: "linux" }, M8 = { platform: "mac" };
const angle = (n) => `ANGLE (NVIDIA, ${n} (0x00001F95) Direct3D11 vs_5_0 ps_5_0, D3D11)`;
const nv = (n) => ({ ok: true, f16: true, gpu: "nvidia turing", card: n && angle(n) });
const intel = { ok: true, f16: true, gpu: "intel gen-12lp", card: "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)" };
const apple = { ok: true, f16: true, gpu: "apple metal-3", card: "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)" };

// The card's memory by its name; the smallest where a name covers several; null when not known.
const CARD = { 1: ["GT 710", "GT 730", "GTX 750"], 2: ["MX450", "GT 1030"],
  4: ["GTX 1650 Ti", "GTX 1650", "GTX 1650 with Max-Q Design", "GTX 1630", "RTX 2050", "RTX 3050 Laptop GPU", "RTX 3050 Ti Laptop GPU", "RTX 3050 4GB Laptop GPU"],
  6: ["GTX 1660 Ti", "RTX 2060", "RTX 3050 6GB Laptop GPU", "RTX 3050", "RTX 3060 Laptop GPU", "RTX 4050 Laptop GPU"],
  8: ["RTX 2060 SUPER", "RTX 2070", "RTX 2080 SUPER", "RTX 3060", "RTX 3060 Ti", "RTX 3070 Laptop GPU", "RTX 3080 Laptop GPU", "RTX 4060 Laptop GPU", "RTX 4060 Ti", "RTX 4070 Laptop GPU", "RTX 5050 Laptop GPU", "RTX 5060 Ti", "RTX 5070 Laptop GPU"],
  10: ["RTX 3080"], 11: ["RTX 2080 Ti"], 12: ["RTX 3080 Ti", "RTX 4070", "RTX 4070 SUPER", "RTX 4070 Ti", "RTX 4080 Laptop GPU", "RTX 5070", "RTX 5070 Ti Laptop GPU"],
  16: ["RTX 3080 Ti Laptop GPU", "RTX 4080", "RTX 4080 SUPER", "RTX 4090 Laptop GPU", "RTX 5070 Ti", "RTX 5080", "RTX 5080 Laptop GPU"], 24: ["RTX 3090", "RTX 3090 Ti", "RTX 4090", "RTX 5090 Laptop GPU"], 32: ["RTX 5090"] };
for (const [gb, names] of Object.entries(CARD)) for (const n of names) assert.equal(cardMemoryGB(angle(`NVIDIA GeForce ${n}`)), Number(gb), n);
const RADEON = { 2: ["6300M"], 4: ["6400", "6500 XT", "6500M", "6550M", "6600S"], 8: ["6600", "6600 XT", "6600M", "6650 XT", "6700S", "6800S", "7400", "7600", "7600M XT", "7700S", "9050", "9060 XT"],
  10: ["6700", "6700M", "6750 GRE"], 12: ["6700 XT", "6750 XT", "6800M", "6850M XT", "7700 XT", "7800M", "9070 GRE"], 16: ["6800", "6800 XT", "6950 XT", "7600 XT", "7800 XT", "7900 XTX", "7900M", "9070", "9070 XT"] };
for (const [gb, names] of Object.entries(RADEON)) for (const n of names) assert.equal(cardMemoryGB(`ANGLE (AMD, AMD Radeon RX ${n} (0x0000) Direct3D11)`), Number(gb), n);
for (const [n, gb] of [["Intel(R) Arc(TM) A370M Graphics", 4], ["Intel(R) Arc(TM) A750 Graphics", 8], ["Intel(R) Arc(TM) B580 Graphics", 12], ["Intel(R) Arc(TM) Graphics", null], ["Intel(R) Arc(TM) 140V GPU (16GB)", null], ["NVIDIA GeForce GTX 750 Ti", null],
  ["AMD Radeon(TM) Graphics", null], ["AMD Radeon 780M Graphics", null], ["", null], [null, null]]) assert.equal(cardMemoryGB(n), gb, String(n));

// The first size (owner, 2026-12-23): XS with 2 GB, S with 4 and 6, M with 8, L with more; 1 GB: no model by itself.
for (const [n, size] of [["GeForce MX450", "XS"], ["GeForce GTX 1650 Ti", "S"], ["GeForce RTX 3060 Laptop GPU", "S"], ["GeForce RTX 4060 Laptop GPU", "M"], ["GeForce RTX 4070", "L"], ["GeForce RTX 5090", "L"]]) {
  for (const on of [W, L8]) assert.equal(estimateSize(nv(`NVIDIA ${n}`), on).size, size, n);
}
const one = estimateSize({ ...nv("NVIDIA GeForce GT 710"), f16: false }, W);
assert.ok(one.noModel && one.size === "XS" && !one.xsOnly);
assert.ok(!estimateSize(nv("NVIDIA GeForce MX450"), W).noModel);
assert.match(sizeGate({ est: one }).sizes.XS.warn, /more than this graphics card holds/);
// A modern built-in GPU: S when the browser reports 16 GB or more. Anything else built in, or not known: XS.
const on = (gpu, name) => ({ ok: true, f16: true, gpu, card: `ANGLE (${name} (0x0000) Direct3D11 vs_5_0 ps_5_0, D3D11)` });
for (const [gpu, n] of [["intel gen-12lp", "Intel, Intel(R) Iris(R) Xe Graphics"], ["intel gen-12lp", "Intel, Mesa Intel(R) Iris(R) Xe Graphics (TGL GT2)"], ["intel xe-lpg", "Intel, Intel(R) Arc(TM) Graphics"], ["intel xe-2lpg", "Intel, Intel(R) Arc(TM) 140V GPU (16GB)"], ["intel xe-3lpg", "Intel, Intel(R) Arc(TM) B390 GPU"],
  ["amd rdna-2", "AMD, AMD Radeon(TM) 680M"], ["amd rdna-3", "AMD, AMD Radeon 780M Graphics"], ["amd rdna-3", "AMD, AMD Radeon(TM) 890M Graphics"], ["amd rdna-3", "AMD, AMD Radeon(TM) 8060S Graphics"]]) {
  assert.equal(estimateSize(on(gpu, n), { ...W, deviceMemory: 16 }).size, "S", n);
  assert.equal(estimateSize(on(gpu, n), { ...W, deviceMemory: 32 }).size, "S", n);
  assert.equal(estimateSize(on(gpu, n), { ...W, deviceMemory: 8 }).size, "XS", `${n}, 8 GB or an older browser`);
  assert.equal(estimateSize(on(gpu, n), { ...W, deviceMemory: undefined }).size, "XS", `${n}, the browser reports no memory`);
}
for (const [gpu, n] of [["intel gen-12lp", "Intel, Intel(R) UHD Graphics 770"], ["intel xe-lpg", "Intel, Intel(R) Graphics"], ["intel gen-11", "Intel, Intel(R) Iris(R) Plus Graphics"], ["amd rdna-2", "AMD, AMD Radeon(TM) 660M"], ["amd rdna-3", "AMD, AMD Radeon 740M Graphics"], ["amd gcn-5", "AMD, AMD Radeon(TM) Graphics"]]) assert.equal(estimateSize(on(gpu, n), { ...W, deviceMemory: 32 }).size, "XS", n);
assert.equal(estimateSize(on("intel gen-12lp", "AMD, AMD Radeon 780M Graphics"), { ...W, deviceMemory: 32 }).size, "XS", "the name of another GPU does not count");
assert.equal(estimateSize({ ...intel, card: angle("NVIDIA GeForce RTX 4060 Laptop GPU") }, W).size, "XS", "WebGPU runs on the built-in GPU: the other card does not count");
assert.equal(estimateSize(nv(""), W).size, "XS", "the browser hides the name");
assert.equal(estimateSize({ ok: true, f16: true, gpu: "unknown GPU" }, {}).size, "XS");
// Apple silicon by its memory, as before.
assert.equal(estimateSize(apple, M8).size, "S");
assert.equal(estimateSize({ ...apple, maxBufferMB: 8192 }, M8).size, "L");
assert.equal(estimateSize(apple, { platform: "ios" }).size, "XS");
assert.equal(estimateSize({ ok: true, f16: true, gpu: "qualcomm adreno" }, { platform: "android", deviceMemory: 8 }).size, "XS");
assert.equal(estimateSize({ ok: true, f16: false, gpu: "x" }).size, "XS");
assert.equal(estimateSize({ ok: false }).size, "XS");
assert.equal(platformOf({ uaPlatform: "Windows" }), "windows");
assert.equal(platformOf({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" }), "mac");
assert.equal(platformOf({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", touchPoints: 5 }), "ios");
assert.equal(platformOf({ userAgent: "Mozilla/5.0 (Linux; Android 14)" }), "android");
assert.equal(platformOf({ uaPlatform: "Linux" }), "linux");

// Every size may be tried; larger than recommended comes with a warning.
const est = { size: "S", why: "test" };
let g = sizeGate({ est });
assert.equal(g.estimate, "S");
assert.equal(g.max, "L");
assert.ok(Object.values(g.sizes).every((x) => x.allowed));
assert.ok(!g.sizes.XS.warn && !g.sizes.S.warn && /larger than recommended/.test(g.sizes.M.warn) && g.sizes.M.above);
// Without WebGPU there is no other size; the estimate says whether the browser or the card is the cause.
g = sizeGate({ est: estimateSize({ ok: false, cause: "browser" }) });
assert.ok(g.max === "XS" && !g.sizes.S.allowed && /no WebGPU in this browser/.test(g.sizes.S.reason));
assert.match(estimateSize({ ok: false, cause: "gpu" }).why, /this graphics card cannot run/);
// A GPU without 16-bit floats runs every size but M: one lower than M is recommended.
g = sizeGate({ est: estimateSize({ ...nv("NVIDIA GeForce RTX 4060"), f16: false }), off: { M: "no 16-bit floats" } });
assert.ok(g.estimate === "S" && !g.sizes.M.allowed && g.sizes.S.allowed && g.sizes.L.allowed && g.max === "L", JSON.stringify(g));

// Slow lowers the recommendation; fast never raises it, but offers the next size.
g = sizeGate({ est, speeds: { S: 3 } });
assert.ok(g.estimate === "XS" && g.sizes.S.slow && /slow here/.test(g.sizes.S.warn));
assert.equal(sizeGate({ est, speeds: { M: 0.6 } }).sizes.M.warn, "very slow here");
g = sizeGate({ est: { size: "XS" }, speeds: { XS: 25 }, size: "XS" });
assert.ok(g.estimate === "XS" && g.offer === "S", "XS runs smoothly: S is offered, not chosen");
assert.equal(sizeGate({ est: { size: "XS" }, speeds: { XS: 7 }, size: "XS" }).offer, null, "not smooth enough");
assert.equal(sizeGate({ est: { size: "XS" }, speeds: { XS: 25, S: 4 }, size: "XS" }).offer, null, "S is known here already");
assert.equal(sizeGate({ est: { size: "XS" }, speeds: { XS: 25 }, noRoom: "S", size: "XS" }).offer, null, "S failed here");
assert.equal(sizeGate({ est, speeds: { M: 12 }, size: "M" }).estimate, "S", "measured fast: still not raised by itself");
assert.equal(sizeGate({ est, speeds: { M: 12 }, size: "M" }).offer, "L");
assert.equal(sizeGate({ est: { size: "L" }, speeds: { L: 30 }, size: "L" }).offer, null, "nothing is larger than L");
// Size XL is gone (owner, 2026-12-24): what a browser still keeps about it changes nothing.
g = sizeGate({ est, speeds: { XL: 9.8 }, size: "S" });
assert.ok(!("XL" in g.sizes) && g.estimate === "S" && g.offer === null);
assert.deepEqual(keepSpeed({ S: 20 }, "XL", 9), { S: 20 });

// L runs on another library, which not every browser can run (owner, 2026-12-24).
const off = { L: "It needs Chrome or Edge, version 137 or later" };
g = sizeGate({ est: estimateSize(nv("NVIDIA GeForce RTX 4070"), W), off });
assert.ok(g.estimate === "M" && g.max === "M" && !g.sizes.L.allowed && g.sizes.L.reason === off.L && !g.sizes.L.warn && /L cannot run here/.test(g.why));
assert.equal(sizeGate({ est: { size: "M" }, speeds: { M: 25 }, size: "M", off }).offer, null, "L is not offered where it cannot run");
g = sizeGate({ est: estimateSize(nv("NVIDIA GeForce RTX 4060 Laptop GPU"), W) });
assert.ok(g.estimate === "M" && g.sizes.L.allowed && /about 5 GB of free memory/.test(g.sizes.L.warn), "8 GB: M, and L with what it needs");
assert.ok(!sizeGate({ est: estimateSize(nv("NVIDIA GeForce RTX 4070"), W) }).sizes.L.warn, "12 GB: L without a warning");

// A size that failed: one lower is recommended, and it may still be tried.
g = sizeGate({ est: { size: "L" }, noRoom: "L" });
assert.ok(g.estimate === "M" && g.sizes.L.allowed && /did not fit/.test(g.sizes.L.warn));
g = sizeGate({ est: { size: "L" }, noRoom: "M", crashed: true });
assert.ok(g.estimate === "S" && /M made this computer's GPU stop/.test(g.sizes.M.warn) && /larger than M, which failed/.test(g.sizes.L.warn));
assert.ok(gpuMemoryError("A valid external Instance reference no longer exists."));
assert.ok(gpuMemoryError("GPU device was lost (unknown): "));

assert.match(slowNote(2.345, 41.6, 120), /about 2.3 tokens\/s · 120 tokens written · 42 s so far/);
assert.deepEqual(keepSpeed({}, "M", 4), { M: 4 });
assert.deepEqual(keepSpeed({ M: 4 }, "M", 9), { M: 6 });
assert.deepEqual(keepSpeed({ M: 4 }, "M", NaN), { M: 4 });
// GPU memory errors from WebGPU and WebLLM: fall back to a smaller size.
assert.ok(gpuMemoryError(new Error("GPUOutOfMemoryError: Failed to allocate buffer")));
assert.ok(gpuMemoryError("Device was lost. This can happen due to insufficient memory"));
assert.ok(gpuMemoryError({ message: "ValueError: Cannot allocate memory for the KV cache" }));
assert.ok(!gpuMemoryError(new Error("Failed to execute 'add' on 'Cache': Quota exceeded")));
assert.ok(SLOW_TPS === 5 && FLOOR_TPS === 1 && SMOOTH_TPS === 10 && TRIES === 3);
console.log("size-gate: careful first size, every size may be tried, warnings, the next size offered");
