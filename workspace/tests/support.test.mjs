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

// Browser support (A32): the start check names what is missing and what still works.
import assert from "node:assert/strict";
import { browserOf, supportReport, supportLine, detectEnv } from "../support.js";

const UA = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0",
  safari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1",
  oldff: "Mozilla/5.0 (Windows NT 10.0; rv:115.0) Gecko/20100101 Firefox/115.0",
};
assert.deepEqual(browserOf(UA.chrome), { name: "chrome", version: 143 });
assert.deepEqual(browserOf(UA.edge), { name: "edge", version: 143 });
assert.deepEqual(browserOf(UA.firefox), { name: "firefox", version: 146 });
assert.deepEqual(browserOf(UA.safari), { name: "safari", version: 18 });
assert.deepEqual(browserOf(UA.iphone), { name: "safari", version: 18 });

const full = { wasm: true, bigint: true, workers: true, moduleWorkers: true, opfs: true, webgpu: true, memoryGB: 8, width: 1440, secure: true };
const r1 = supportReport({ ...full, userAgent: UA.chrome });
assert.equal(r1.level, "full");
assert.equal(supportLine(r1), "");
assert.ok(r1.works.includes("the assistant's language model in the browser"));

// Safari 18 on a Mac: no WebGPU yet (from 26) -> limited, the assistant's model is named, the rest works.
const r2 = supportReport({ ...full, webgpu: false, userAgent: UA.safari });
assert.equal(r2.level, "limited");
assert.equal(r2.missing[0].feature, "WebGPU");
assert.match(r2.missing[0].effect, /cannot run in Safari.*everything else work.*from version 26/);
assert.equal(supportLine(r2), "Quopt Studio runs with limits in Safari 18. Missing: WebGPU.");
assert.ok(r2.works.includes("keeping your work and results across reloads"));

// A phone: small screen named, work still runs.
const r3 = supportReport({ ...full, webgpu: false, width: 390, memoryGB: 2, userAgent: UA.iphone });
assert.deepEqual(r3.missing.map((m) => m.feature), ["WebGPU", "memory", "a larger screen"]);
assert.ok(r3.small_screen);
assert.match(r3.missing[2].effect, /open, read, run and change models.*laptop or desktop/);

// An old Firefox: below the tested minimum.
const r4 = supportReport({ ...full, webgpu: false, userAgent: UA.oldff });
assert.match(r4.missing[0].feature, /Firefox 128 or later/);

// No module Workers or no WebAssembly: cannot run, and it says so.
const r5 = supportReport({ ...full, moduleWorkers: false, userAgent: UA.oldff });
assert.equal(r5.level, "unsupported");
assert.deepEqual(r5.works, []);
assert.match(supportLine(r5), /cannot run in Firefox 115: it needs module Workers\. Use a recent Chrome, Edge, Firefox or Safari\./);
const r6 = supportReport({ ...full, wasm: false, opfs: false, secure: false, userAgent: "curl/8" });
assert.equal(r6.blocking, 2);
assert.match(supportLine(r6), /needs WebAssembly and a secure page/);

// detectEnv on a made-up window: module Workers are probed through the options' type getter.
class W { constructor(url, o) { void o.type; } terminate() {} }
const env = detectEnv({ navigator: { userAgent: UA.firefox, storage: { getDirectory() {} }, deviceMemory: 8, hardwareConcurrency: 8 },
  WebAssembly: { instantiate() {} }, BigInt64Array, Worker: W, Blob: class {}, URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} }, innerWidth: 1200, isSecureContext: true });
assert.deepEqual({ mw: env.moduleWorkers, opfs: env.opfs, gpu: env.webgpu, w: env.width }, { mw: true, opfs: true, gpu: false, w: 1200 });
console.log("support tests passed");
