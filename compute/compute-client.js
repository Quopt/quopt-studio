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
// Quopt Studio compute client: the main thread's handle on one compute Worker.
//
// One Worker per instance. The worker pool of step 5 (worker-pool.js,
// ADR-0006) keeps a task queue and a list of these clients.

const WORKER_URL = new URL("../compute/pyodide-worker.js", import.meta.url); // "../compute/": also right in the published copy, where the scripts are one file in workspace/

export class ComputeWorker {
  #worker = null;
  #nextId = 1;
  #pending = new Map(); // id -> {resolve, reject, onProgress, onStatus}
  #readyPromise = null;

  constructor({ indexURL, onLog = () => {}, name = "qs-compute-1" }) {
    this.indexURL = indexURL;
    this.onLog = onLog;
    this.name = name;
    this.info = null;
  }

  get started() {
    return this.#worker !== null;
  }

  // Load Pyodide in the Worker. onStatus(phase, seconds) per init phase.
  start({ onStatus = () => {} } = {}) {
    if (this.#readyPromise) return this.#readyPromise;
    this.#worker = new Worker(WORKER_URL, { type: "module", name: this.name });
    this.#worker.onmessage = (ev) => this.#onMessage(ev.data);
    this.#worker.onerror = (ev) => {
      ev.preventDefault();
      this.crash(ev.message || "failed to load (see console)");
    };
    this.#readyPromise = this.#request({ type: "init", indexURL: this.indexURL }, { onStatus }).then((info) => {
      this.info = info;
      return info;
    });
    this.#readyPromise.catch(() => this.stop());
    return this.#readyPromise;
  }

  // Check a workflow (JSON text). Resolves to {errors: [...]}.
  async validate(workflowText) {
    await this.start();
    return this.#request({ type: "validate", workflow: workflowText }, {});
  }

  // Run a workflow (JSON text). Resolves to {tables, previews, report} or
  // {errors: [...], step}. onProgress({step, bytes_done, bytes_total, rows}).
  // files: {path: File} for workflow.refs entries with a local copy (ADR-0022).
  // memoryMB: how much the steps may hold in memory before they use the temporary file.
  async runWorkflow(workflowText, { onProgress = () => {}, files = {}, memoryMB } = {}) {
    await this.start();
    return this.#request({ type: "workflow", workflow: workflowText, files, memoryMB }, { onWfProgress: onProgress });
  }

  // Load and import the packages a workflow will need, before it runs (owner, 2026-12-19).
  async warm(workflowText) {
    await this.start();
    return this.#request({ type: "warm", workflow: workflowText }, {});
  }

  // Worker settings (step 5): {checkpoints: bool} switches World3 checkpoints.
  async configure(settings) {
    await this.start();
    return this.#request({ type: "config", settings }, {});
  }

  // Python cannot be interrupted mid-run, so stopping means terminating the
  // Worker. The next start() loads Pyodide again (from the browser cache).
  stop() {
    this.#worker?.terminate();
    this.#worker = null;
    this.#readyPromise = null;
    this.info = null;
    this.#failAll(new Error("stopped"));
  }

  // The Worker died (an error, out of memory) or a test kills it (A31): what
  // waits fails with "Worker error: …", and the next request starts a new one.
  crash(reason = "the Python Worker stopped unexpectedly") {
    this.#worker?.terminate();
    this.#worker = null;
    this.#readyPromise = null;
    this.info = null;
    this.#failAll(new Error(`Worker error: ${reason}`));
  }

  #request(msg, handlers) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject, ...handlers });
      this.#worker.postMessage({ ...msg, id });
    });
  }

  #failAll(err) {
    for (const p of this.#pending.values()) p.reject(err);
    this.#pending.clear();
  }

  #onMessage(msg) {
    if (msg.type === "log") return this.onLog(msg.text);
    const p = this.#pending.get(msg.id);
    if (!p) return;
    switch (msg.type) {
      case "status":
        return p.onStatus?.(msg.phase, msg.seconds);
      case "wfprogress":
        return p.onWfProgress?.(msg.info);
      case "reply":
        this.#pending.delete(msg.id);
        return p.resolve(msg.value);
      case "ready":
        this.#pending.delete(msg.id);
        return p.resolve(msg.info);
      case "error":
        this.#pending.delete(msg.id);
        return p.reject(new Error(msg.message));
    }
  }
}
