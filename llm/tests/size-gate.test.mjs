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
// Size gating (owner, 2026-12-20): one size above the estimate, larger ones disabled
// with the reason, progress under 5 tokens/s, not offered under 1 token/s.
import assert from "node:assert/strict";
import { estimateSize, sizeGate, slowNote, keepSpeed, platformOf, gpuMemoryError, SLOW_TPS, FLOOR_TPS } from "../size-gate.js";

const nv = { ok: true, f16: true, gpu: "nvidia lovelace NVIDIA GeForce RTX 4060 Laptop GPU" };
const intel = { ok: true, f16: true, gpu: "intel gen-12lp Intel(R) Iris(R) Xe Graphics" };
const apple = { ok: true, f16: true, gpu: "apple metal-3" };

const W = { platform: "windows" }, L8 = { platform: "linux" }, M8 = { platform: "mac" };
// Per platform (ASSISTANT_SIZES "Sizes per platform").
assert.equal(estimateSize(nv, W).size, "L");
// XL is never the first estimate; on an 8 GB card it is the size above L, and allowed.
g0: {
  const g = sizeGate({ est: estimateSize(nv, W) });
  assert.equal(g.estimate, "L");
  assert.equal(g.max, "XL");
  assert.ok(g.sizes.XL.allowed && g.sizes.XL.above);
  assert.equal(sizeGate({ est: estimateSize(nv, W), speeds: { XL: 12 } }).estimate, "XL", "measured fast enough, XL is handled well");
}
assert.equal(estimateSize(nv, W).spill, true);
assert.equal(estimateSize(nv, L8).spill, false);
assert.equal(estimateSize(intel, { platform: "windows", deviceMemory: 8 }).size, "XS"); // half of 8 GB minus 1: 3 GB
assert.equal(estimateSize(intel, { platform: "linux", deviceMemory: 8 }).size, "S");
assert.equal(estimateSize(apple, M8).size, "S"); // 70 % of 8 GB minus 1: 4.6 GB
assert.equal(estimateSize({ ...apple, maxBufferMB: 8192 }, M8).size, "L"); // Metal's buffer limit says 16 GB: 10.2 GB
assert.equal(estimateSize(apple, { platform: "ios" }).size, "XS");
assert.equal(estimateSize({ ok: true, f16: true, gpu: "qualcomm adreno" }, { platform: "android", deviceMemory: 8 }).size, "XS");
assert.equal(estimateSize({ ok: true, f16: false, gpu: "x" }).size, "XS");
assert.equal(estimateSize({ ok: false }).size, "XS");
assert.equal(platformOf({ uaPlatform: "Windows" }), "windows");
assert.equal(platformOf({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" }), "mac");
assert.equal(platformOf({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", touchPoints: 5 }), "ios");
assert.equal(platformOf({ userAgent: "Mozilla/5.0 (Linux; Android 14)" }), "android");
assert.equal(platformOf({ uaPlatform: "Linux" }), "linux");

// Windows lends main memory: one size above may count on it.
let g = sizeGate({ est: estimateSize(intel, { platform: "windows", deviceMemory: 8 }) });
assert.equal(g.estimate, "XS");
assert.equal(g.max, "S");
assert.ok(g.sizes.S.allowed && g.sizes.S.above);
assert.ok(!g.sizes.M.allowed && /More than one size above/.test(g.sizes.M.reason));
// Linux and Mac do not: the size above must fit too.
g = sizeGate({ est: estimateSize(apple, M8) });
assert.equal(g.max, "S");
assert.ok(!g.sizes.M.allowed && /Does not fit/.test(g.sizes.M.reason), g.sizes.M.reason);
// ... unless the estimate came down because of speed: then the size above that still fits may be tried.
g = sizeGate({ est: estimateSize(intel, { platform: "linux", deviceMemory: 8 }), speeds: { S: 3 } });
assert.equal(g.estimate, "XS");
assert.equal(g.max, "S");

const est = { size: "S", why: "test", memFit: "L", spill: true }; // an S computer with room
// Entry-level laptop: estimate S, so M may be tried, L is disabled with the reason.
g = sizeGate({ est });
assert.equal(g.estimate, "S");
assert.equal(g.max, "M");
assert.ok(g.sizes.M.allowed && g.sizes.M.above);
assert.ok(!g.sizes.L.allowed && /More than one size above/.test(g.sizes.L.reason));

// Speeds refine it: S slow (3 tokens/s) lowers the estimate to XS, so only S is the one above.
g = sizeGate({ est, speeds: { S: 3 } });
assert.equal(g.estimate, "XS");
assert.equal(g.max, "S");
assert.ok(g.sizes.S.slow && g.sizes.S.allowed);
assert.ok(!g.sizes.M.allowed);

// A fast measured size raises the estimate.
g = sizeGate({ est, speeds: { M: 9 } });
assert.equal(g.estimate, "M");
assert.equal(g.max, "L");

// Under 1 token/s: not offered, even as the one above.
g = sizeGate({ est, speeds: { M: 0.6 } });
assert.ok(!g.sizes.M.allowed && /Too slow/.test(g.sizes.M.reason));
assert.equal(g.max, "S");

// No 16-bit floats: XS only.
g = sizeGate({ est: estimateSize({ ok: true, f16: false, gpu: "x" }) });
assert.equal(g.max, "XS");
assert.ok(!g.sizes.S.allowed && /only XS/.test(g.sizes.S.reason));

// A size that did not fit in GPU memory stays off, and the estimate stays below it.
g = sizeGate({ est: estimateSize(nv, W), noRoom: "L" });
assert.equal(g.estimate, "M");
assert.equal(g.max, "M");
assert.ok(/did not fit/.test(g.sizes.L.reason));

// NVIDIA: L is the estimate, XL the size above it (owner, 2026-12-21).
g = sizeGate({ est: estimateSize(nv, W) });
assert.equal(g.max, "XL");
assert.ok(Object.values(g.sizes).every((s) => s.allowed));

assert.match(slowNote(2.345, 41.6, 120), /about 2.3 tokens\/s · 120 tokens written · 42 s so far/);
assert.deepEqual(keepSpeed({}, "M", 4), { M: 4 });
assert.deepEqual(keepSpeed({ M: 4 }, "M", 9), { M: 6 });
assert.deepEqual(keepSpeed({ M: 4 }, "M", NaN), { M: 4 });
// GPU memory errors from WebGPU and WebLLM: fall back to a smaller size.
assert.ok(gpuMemoryError(new Error("GPUOutOfMemoryError: Failed to allocate buffer")));
assert.ok(gpuMemoryError("Device was lost. This can happen due to insufficient memory"));
assert.ok(gpuMemoryError({ message: "ValueError: Cannot allocate memory for the KV cache" }));
assert.ok(!gpuMemoryError(new Error("Failed to execute 'add' on 'Cache': Quota exceeded")));
assert.ok(SLOW_TPS === 5 && FLOOR_TPS === 1);
console.log("size-gate: estimate, one size above, disabled with reasons, slow and floor");
