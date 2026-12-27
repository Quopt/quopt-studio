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
// node app/workspace/tests/diagnose.test.mjs — readable errors and the diagnostics report (A31).
import assert from "node:assert/strict";
import { explainError, diagnosticsText, redact, ERROR_KINDS } from "../diagnose.js";

const k = (e, o) => explainError(e, o).kind;
assert.equal(k(new Error("Worker error: killed by a test")), "worker_crash");
assert.equal(k(new Error("no compute Worker could start")), "worker_crash");
assert.equal(k(new Error("no compute Worker could start: Python could not be loaded (HTTP 404). Check your connection and run again.")), "python_missing");
assert.equal(k(new Error("MemoryError")), "out_of_memory");
assert.equal(k(new RangeError("Array buffer allocation failed")), "out_of_memory");
assert.equal(k(new Error("Aborted(OOM)")), "out_of_memory");
assert.equal(k(new Error("GPUDevice was lost: destroyed")), "gpu_lost");
assert.equal(k(new Error("A valid external Instance reference no longer exists.")), "gpu_lost");
assert.equal(k(new TypeError("Failed to fetch")), "offline");
assert.equal(k(new TypeError("something load-ish"), { online: false }), "offline", "offline browser: a fetch failure is the network");
assert.equal(k(Object.assign(new Error("The quota has been exceeded."), { name: "QuotaExceededError" })), "storage_full");
assert.equal(k(new TypeError("x is undefined")), "bug");
assert.equal(k("a plain string"), "bug");
assert.equal(k({ reason: { message: "Worker error: boom" } }), "worker_crash");
for (const kind of ERROR_KINDS) {
  const e = { out_of_memory: "MemoryError", worker_crash: "Worker error", python_missing: "Python could not be loaded", gpu_lost: "device lost", offline: "Failed to fetch", storage_full: "quota", bug: "oops" }[kind];
  const x = explainError(new Error(e));
  assert.ok(x.title && x.text && x.fix, `${kind}: title, text and what to do`);
  assert.ok(!/undefined|null/.test(`${x.title}${x.text}${x.fix}`));
}

const t = diagnosticsText({ at: "2026-12-18T12:00:00Z", app: "0.9", fileFormat: "1.0", model: { title: "Bath", source: "url models/b.qs", steps: 5, dirty: true },
  browser: { userAgent: "Test/1", cores: 8, memoryGB: 8 }, online: true, storage: { usage: 1048576, quota: 10485760, persisted: true },
  errors: [{ at: "12:00", kind: "worker_crash", title: "The Python Worker stopped", where: "run", detail: "Worker error: x\nline2" }],
  log: [{ t: "12:00:01", level: "ERROR", source: "run", msg: "fetch https://x.org/a?token=abc123 failed with api_key=sk-abcdefghijklmnop" }] });
assert.match(t, /Model: Bath \(url models\/b.qs\), 5 steps, unsaved changes/);
assert.match(t, /Storage: 1.0 MB of 10.0 MB used, persistent/);
assert.match(t, /worker_crash: The Python Worker stopped \(run\)/);
assert.match(t, /Nothing in this report was sent anywhere/);
assert.ok(!/abc123|abcdefghijklmnop/.test(t), "tokens and keys are removed");
assert.equal(redact("password: hunter2"), "password: [removed]");
console.log(`diagnose: ${ERROR_KINDS.length} kinds of error explained, and the report holds no keys`);
