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
// Quopt Studio MVP step 6: the editor's handle on the worker pool.
//
// Step 5 builds the real pool (app/compute/worker-pool.js, ADR-0006). When that
// file is there, the editor uses it. Until then, FallbackPool below offers the
// same surface with plain ComputeWorker instances: no cache, no fingerprints,
// tasks handed out first come, first served. The editor only uses:
//   new Pool({indexURL, size, onLog}); pool.maxSize; pool.size; pool.resize(n)
//   await pool.start({onStatus}); pool.on(listener) -> unsubscribe
//   pool.runWorkflow(text, {label, onEvent}) -> reply (as ComputeWorker)
//   pool.validate(text); pool.cancelQueued(); pool.stop()
// Events: {type: "task", task, label, state, worker, info, seconds} with state
// queued | running | progress | done | cached | error | cancelled, and
// {type: "worker", worker, state: starting | idle | busy | stopped | error}.

import { ComputeWorker } from "../compute/compute-client.js";

export async function createPool(opts) {
  try {
    const mod = await import("../compute/worker-pool.js");
    if (typeof mod.WorkerPool === "function") return { pool: new mod.WorkerPool(opts), kind: "step5" };
  } catch {
    /* not built yet: use the fallback */
  }
  return { pool: new FallbackPool(opts), kind: "fallback" };
}

const cores = () => (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2;

export class FallbackPool {
  static get maxSize() { return Math.max(1, cores() - 1); }

  #workers = []; // {client, busy, started}
  #queue = []; // {id, text, label, onEvent, resolve, reject}
  #listeners = new Set();
  #nextTask = 1;

  constructor({ indexURL, size, onLog = () => {} }) {
    this.indexURL = indexURL;
    this.onLog = onLog;
    this.size = this.#clamp(size ?? Math.min(FallbackPool.maxSize, 4));
    this.cache = false;
  }

  get maxSize() { return FallbackPool.maxSize; }
  #clamp(n) { return Math.max(1, Math.min(FallbackPool.maxSize, Math.round(Number(n) || 1))); }

  on(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
  #emit(ev) { for (const l of this.#listeners) { try { l(ev); } catch { /* listener error */ } } }

  #worker(i) {
    if (!this.#workers[i]) {
      const client = new ComputeWorker({ indexURL: this.indexURL, onLog: (t) => this.onLog(`[worker ${i + 1}] ${t}`) });
      this.#workers[i] = { client, busy: false, started: null };
    }
    return this.#workers[i];
  }

  #startWorker(i, onStatus) {
    const w = this.#worker(i);
    if (!w.started) {
      this.#emit({ type: "worker", worker: i + 1, state: "starting" });
      w.started = w.client.start({ onStatus }).then(
        (info) => { this.#emit({ type: "worker", worker: i + 1, state: "idle" }); return info; },
        (err) => { w.started = null; this.#emit({ type: "worker", worker: i + 1, state: "error" }); throw err; },
      );
    }
    return w.started;
  }

  // Starts the first Worker; the others start when there is work for them.
  start({ onStatus = () => {} } = {}) { return this.#startWorker(0, onStatus); }

  resize(n) {
    this.size = this.#clamp(n);
    for (let i = this.size; i < this.#workers.length; i++) {
      const w = this.#workers[i];
      if (w && !w.busy) { w.client.stop(); this.#workers[i] = undefined; this.#emit({ type: "worker", worker: i + 1, state: "stopped" }); }
    }
    this.#pump();
  }

  runWorkflow(text, { label = "", onEvent = () => {} } = {}) {
    const id = this.#nextTask++;
    return new Promise((resolve, reject) => {
      const task = { id, text, label, onEvent, resolve, reject };
      this.#queue.push(task);
      this.#taskEvent(task, "queued", null);
      this.#pump();
    });
  }

  async validate(text) {
    await this.start();
    return this.#workers[0].client.validate(text);
  }

  #taskEvent(task, state, worker, extra = {}) {
    const ev = { type: "task", task: task.id, label: task.label, state, worker, ...extra };
    try { task.onEvent(ev); } catch { /* caller error */ }
    this.#emit(ev);
  }

  #pump() {
    for (let i = 0; i < this.size && this.#queue.length; i++) {
      const w = this.#worker(i);
      if (w.busy) continue;
      const task = this.#queue.shift();
      this.#runOn(i, task);
    }
  }

  async #runOn(i, task) {
    const w = this.#worker(i);
    w.busy = true;
    const t0 = performance.now();
    try {
      await this.#startWorker(i);
      this.#emit({ type: "worker", worker: i + 1, state: "busy" });
      this.#taskEvent(task, "running", i + 1);
      const reply = await w.client.runWorkflow(task.text, {
        onProgress: (info) => this.#taskEvent(task, "progress", i + 1, { info }),
      });
      const seconds = (performance.now() - t0) / 1000;
      this.#taskEvent(task, reply.errors ? "error" : "done", i + 1, { seconds, errors: reply.errors });
      task.resolve(reply);
    } catch (err) {
      this.#taskEvent(task, err.message === "stopped" ? "cancelled" : "error", i + 1, { seconds: (performance.now() - t0) / 1000, errors: [err.message] });
      task.reject(err);
    } finally {
      w.busy = false;
      if (this.#workers[i] === w) {
        if (i >= this.size) { w.client.stop(); this.#workers[i] = undefined; this.#emit({ type: "worker", worker: i + 1, state: "stopped" }); }
        else if (w.client.started) this.#emit({ type: "worker", worker: i + 1, state: "idle" });
        else { this.#workers[i] = undefined; this.#emit({ type: "worker", worker: i + 1, state: "stopped" }); }
      }
      this.#pump();
    }
  }

  cancelQueued() {
    const q = this.#queue.splice(0);
    for (const t of q) { this.#taskEvent(t, "cancelled", null); t.reject(new Error("cancelled")); }
  }

  // Python cannot be interrupted mid-run: stopping terminates the Workers.
  stop() {
    this.cancelQueued();
    this.#workers.forEach((w, i) => { if (w) { w.client.stop(); this.#emit({ type: "worker", worker: i + 1, state: "stopped" }); } });
    this.#workers = [];
  }
}
