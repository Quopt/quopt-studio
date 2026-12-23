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
// Quopt Studio language-model Worker (MVP step 3, ADR-0012, ADR-0015).
//
// Runs WebLLM's engine, which runs the model on the GPU with WebGPU. It is a
// separate Worker from the Pyodide compute Worker, so generating text never
// blocks Python and the page stays responsive. The main thread talks to it
// through WebLLM's own message protocol (CreateWebWorkerMLCEngine in
// llm-client.js); this file only hosts the handler.
//
// The library is loaded with a dynamic import, so messages that arrive before
// it is ready are kept and handed over afterwards.
import { llmConfig } from "../config.js";

// Tell the page when the GPU device is lost (owner, 2026-12-22): WebLLM only writes it to the
// console and disposes the model, so a request then ends in an unrelated error or not at all.
// llm-client.js listens and knows whether the page itself unloaded the model.
const GENTLE = new URLSearchParams(self.location.search).get("gentle") === "1";
const PASSES_PER_JOB = 32;
// Signs of life for the page (owner, 2026-12-22): it loads the model again when nothing moves
// for a minute (llm-client.js). Work handed to the GPU counts, at most one message a second;
// WebLLM waits for each piece, so a GPU that hangs gets no new work. net: downloads now, which
// give no progress between two files and so get more time.
// Before the page ends this Worker (hard reset, owner, 2026-12-23) it gives the GPU back itself.
const devices = [];
self.addEventListener("message", (ev) => {
  if (ev.data?.kind !== "qs-end") return;
  ev.stopImmediatePropagation(); // WebLLM refuses messages it does not know
  for (const d of devices.splice(0)) { try { d.destroy(); } catch { /* lost already */ } }
});
let lastBeat = 0, net = 0;
function beat(force = false) {
  const now = performance.now();
  if (!force && now - lastBeat < 1000) return;
  lastBeat = now;
  self.postMessage({ kind: "qs-beat", net });
}
function countNet(owner, name) {
  const run = owner?.[name];
  if (!run) return;
  owner[name] = async function (...args) {
    net++; beat(true);
    try { return await run.apply(this, args); } finally { net--; beat(true); }
  };
}
countNet(self, "fetch");
countNet(self.Cache?.prototype, "add");
const adapterProto = self.GPUAdapter?.prototype;
if (adapterProto?.requestDevice) {
  const requestDevice = adapterProto.requestDevice;
  adapterProto.requestDevice = async function (...args) {
    const device = await requestDevice.apply(this, args);
    devices.push(device);
    if (GENTLE) smallJobs(device);
    for (const name of ["submit", "writeBuffer"]) { // work for the GPU: progress
      const run = device.queue[name].bind(device.queue);
      device.queue[name] = (...a) => { beat(); return run(...a); };
    }
    device.lost.then((info) => self.postMessage({ kind: "qs-gpu-lost", reason: String(info?.reason ?? "unknown"), message: String(info?.message ?? "") }));
    return device;
  };
}

// WebLLM hands a whole piece of the prompt (256 tokens, all layers) to the GPU as one job.
// Windows starts the graphics driver again when a job is not done or interrupted in two
// seconds. This cuts such a job in parts of PASSES_PER_JOB steps, in the same order, so the GPU
// can draw the screen in between. The results are the same. Only with ?gentle=1: not measured on
// a real built-in GPU yet, and no help while loading, when a model does not fit in GPU memory.
function smallJobs(device) {
  const create = device.createCommandEncoder.bind(device);
  device.createCommandEncoder = (desc) => {
    let enc = create(desc), passes = 0;
    return new Proxy({}, {
      get(_, key) {
        if (key === "beginComputePass") return (...args) => {
          if (passes++ >= PASSES_PER_JOB) { device.queue.submit([enc.finish()]); enc = create(desc); passes = 1; }
          return enc.beginComputePass(...args);
        };
        const v = enc[key];
        return typeof v === "function" ? v.bind(enc) : v;
      },
    });
  };
}

const early = [];
self.onmessage = (msg) => early.push(msg);

try {
  const { WebWorkerMLCEngineHandler } = await import(llmConfig.webllmURL);
  const handler = new WebWorkerMLCEngineHandler();
  self.onmessage = (msg) => handler.onmessage(msg);
  for (const msg of early.splice(0)) handler.onmessage(msg);
} catch (err) {
  // Without the library there is nothing to answer with; report and stop.
  self.postMessage({ kind: "qs-load-error", message: String(err?.message ?? err) });
}
