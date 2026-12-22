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
const CARD = { 4: ["GTX 1650 Ti", "GTX 1650", "GTX 1650 with Max-Q Design", "GTX 1630", "RTX 2050", "RTX 3050 Laptop GPU", "RTX 3050 Ti Laptop GPU", "RTX 3050 4GB Laptop GPU"],
  6: ["GTX 1660 Ti", "RTX 2060", "RTX 3050 6GB Laptop GPU", "RTX 3050", "RTX 3060 Laptop GPU", "RTX 4050 Laptop GPU"],
  8: ["RTX 2060 SUPER", "RTX 2070", "RTX 2080 Ti", "RTX 3060", "RTX 3060 Ti", "RTX 3070 Laptop GPU", "RTX 3090", "RTX 4060 Laptop GPU", "RTX 4090", "RTX 5050 Laptop GPU", "RTX 5080"] };
for (const [gb, names] of Object.entries(CARD)) for (const n of names) assert.equal(cardMemoryGB(angle(`NVIDIA GeForce ${n}`)), Number(gb), n);
for (const [n, gb] of [["AMD Radeon RX 6500 XT", 4], ["AMD Radeon RX 6600M", 8], ["AMD Radeon RX 7600", 8], ["AMD Radeon RX 9070 XT", 8], ["AMD Radeon RX 6300M", null], ["AMD Radeon(TM) Graphics", null], ["AMD Radeon 780M Graphics", null], ["NVIDIA GeForce MX450", null], ["", null], [null, null]]) assert.equal(cardMemoryGB(n), gb, String(n));

// The first size: S with 4 GB, M with 6, L with 8.
assert.equal(estimateSize(nv("NVIDIA GeForce GTX 1650 Ti"), W).size, "S");
assert.equal(estimateSize(nv("NVIDIA GeForce RTX 3060 Laptop GPU"), W).size, "M");
assert.equal(estimateSize(nv("NVIDIA GeForce RTX 4060 Laptop GPU"), W).size, "L");
assert.equal(estimateSize(nv("NVIDIA GeForce RTX 4060 Laptop GPU"), L8).size, "L");
// Built-in or not recognised: XS, whatever the memory.
assert.equal(estimateSize(intel, { ...W, deviceMemory: 32 }).size, "XS");
assert.equal(estimateSize(intel, { ...L8, deviceMemory: 32 }).size, "XS");
assert.equal(estimateSize({ ...intel, card: angle("NVIDIA GeForce RTX 4060 Laptop GPU") }, W).size, "XS", "WebGPU runs on the built-in GPU: the other card does not count");
assert.equal(estimateSize({ ok: true, f16: true, gpu: "amd rdna-3", card: "ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11)" }, { ...W, deviceMemory: 32 }).size, "XS");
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
assert.equal(g.max, "XL");
assert.ok(Object.values(g.sizes).every((x) => x.allowed));
assert.ok(!g.sizes.XS.warn && !g.sizes.S.warn && /larger than recommended/.test(g.sizes.M.warn) && g.sizes.M.above);
// Only a GPU without 16-bit floats has no other size.
g = sizeGate({ est: estimateSize({ ok: true, f16: false, gpu: "x" }) });
assert.ok(g.max === "XS" && !g.sizes.S.allowed && /only XS/.test(g.sizes.S.reason));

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
assert.equal(sizeGate({ est: { size: "L" }, speeds: { L: 30 }, size: "L" }).offer, null, "XL is never offered");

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
