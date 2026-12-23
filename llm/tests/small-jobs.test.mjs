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
// A long GPU job is handed over in small parts, in the same order (small-jobs.js).
import assert from "node:assert/strict";
import { smallJobs, PASSES_PER_JOB } from "../small-jobs.js";

const jobs = [];
const device = {
  queue: { submit: (list) => jobs.push(...list) },
  createCommandEncoder: () => { const did = []; return { label: "enc", beginComputePass: (x) => { did.push(x); return `pass ${x}`; }, copyBufferToBuffer: (x) => did.push(`copy ${x}`), finish: () => did }; },
};
smallJobs(device);
const enc = device.createCommandEncoder();
const n = 2 * PASSES_PER_JOB + 5;
for (let i = 0; i < n; i++) assert.equal(enc.beginComputePass(i), `pass ${i}`);
enc.copyBufferToBuffer("out");
assert.equal(enc.label, "enc");
device.queue.submit([enc.finish()]);
assert.deepEqual(jobs.map((j) => j.length), [PASSES_PER_JOB, PASSES_PER_JOB, 6], "cut in parts, the rest in the last one");
assert.deepEqual(jobs.flat(), [...Array(n).keys(), "copy out"], "every step once, in the same order");

// A job that is small already stays one job.
jobs.length = 0;
const one = device.createCommandEncoder();
for (let i = 0; i < PASSES_PER_JOB; i++) one.beginComputePass(i);
device.queue.submit([one.finish()]);
assert.equal(jobs.length, 1);

console.log("small-jobs: ok");
