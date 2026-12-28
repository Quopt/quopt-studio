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
// Quopt Studio worker pool (ADR-0006, MVP step 5): several compute Workers, one
// task queue, a result cache by fingerprint (ADR-0007, ADR-0008).
//
// A task is one SPEC-002 workflow (JSON text). The first free Worker takes the
// next task; tasks must be independent. A scenario set (SPEC-003,
// scenario-set.js) becomes many such tasks.
//
//   import { WorkerPool } from "./compute/worker-pool.js";
//   const pool = new WorkerPool({ indexURL, size: 4, onLog });
//   await pool.start();                        // starts Worker 1; the rest start on demand
//   const off = pool.on((ev) => draw(ev));     // every event of every task, and Worker states
//   const reply = await pool.runWorkflow(text, { label: "2019", onEvent });
//
// Size: from 1 to WorkerPool.maxSize = navigator.hardwareConcurrency - 1 (at
// least 1), so one core stays free for the page. Default min(maxSize, 8): each
// Worker holds its own Pyodide (about 110 MB, more with DuckDB), and on the
// owner's laptop speed flattens beyond about 10. resize(n) changes it at any time.
// At most MAX_STARTING Workers load at the same time, and a Worker that fails
// to start is tried once more (a busy local server can refuse connections).
//
// Events (see Docs/03-specs/SPEC-003_scenario_set.md §5 for the full contract):
//   task:   { type: "task", task, label, state, worker, fingerprint, info, seconds }
//           state: "queued" -> "running" -> "progress"* -> "done" | "error"
//                  "queued" -> "cached"          (result taken from the cache)
//                  "queued" -> "cancelled"       (cancelQueued() or stop())
//           Exactly one final state per task: done, cached, error or cancelled.
//           worker is the 1-based Worker number (null while queued or cached).
//           info: progress {step, rows, bytes_done, bytes_total, steps_done, ...};
//           on done {seconds_worker, checkpoint, ...}; on error {message, errors}.
//   worker: { type: "worker", worker, state }  state: "starting" | "idle" | "busy" | "stopped" | "error"
//   pool:   { type: "pool", size }             after resize()
//
// The cache never changes a result (ADR-0008): a cached reply is a copy of
// the reply the Worker gave for the same fingerprint, the same step names (the tables
// of a reply are named after them) and the same number of rows. It lives in this page's
// memory, least recently used out first, capped at cacheMB.

import { ComputeWorker } from "./compute-client.js";
import { httpDatasetResolver, workflowFingerprints } from "./fingerprint.js";

const WORKSPACE_URL = new URL("../../", import.meta.url).href;
const MAX_STARTING = 4;
const START_RETRY_MS = 1500;
const OUT_OF_MEMORY = /MemoryError|out of memory|Cannot enlarge memory|memory access out of bounds/i;
// How much the steps of one run may hold in memory before the rest goes to the temporary file
// (qstudio/store.py): 1 GB, and less when more Workers compute at once. It changes the
// speed, never a result.
const RUN_MB = 1024, ALL_MB = 4096, LEAST_MB = 256;
export const memoryFor = (busy) => Math.max(LEAST_MB, Math.min(RUN_MB, Math.floor(ALL_MB / Math.max(1, busy))));
const NO_PYTHON = /Python could not be loaded/; // the message of pyodide-worker.js

// What a kept reply is found by. The fingerprint says which calculation it is and leaves the step
// names out (ADR-0007), but a reply names its tables after the steps and holds at most table_rows rows.
const cacheKey = (fingerprint, wf) => JSON.stringify([fingerprint, wf.steps.map((s) => s.id), wf.table_rows ?? null]);

export class WorkerPool {
  static get maxSize() {
    const cores = globalThis.navigator?.hardwareConcurrency || 2;
    return Math.max(1, cores - 1);
  }

  // Measured on the owner's laptop (24 threads, 2026-12-17): World3 runs per
  // second rise almost linearly up to about 8 Workers and flatten after 10-13
  // (8: 185/s, 23: 253/s). Eight gets most of the gain for a third of the memory.
  static get defaultSize() {
    return Math.min(WorkerPool.maxSize, 8);
  }

  #slots = []; // {index, client, state, task}
  #queue = [];
  #listeners = new Set();
  #cache = new Map(); // key (cacheKey) -> {reply, bytes}
  #cacheBytes = 0;
  #inflight = new Map(); // key (cacheKey) -> Promise<reply>
  #nextTask = 1;
  #info = null;
  #startError = ""; // why the last Worker did not start
  #startPromise = null;
  #admitChain = Promise.resolve();
  #loading = 0;
  #gateQueue = [];
  #counts = { queued: 0, running: 0, done: 0, cached: 0, error: 0, cancelled: 0 };

  constructor({ indexURL, size, onLog = () => {}, cache = true, cacheMB = 96, maxSize, createWorker, datasetFp } = {}) {
    this.indexURL = indexURL;
    this.onLog = onLog;
    this.cacheEnabled = cache;
    this.cacheMB = cacheMB;
    this.maxSize = Math.max(1, maxSize ?? WorkerPool.maxSize);
    this.size = this.#clamp(size ?? Math.min(this.maxSize, 8));
    this.createWorker = createWorker ?? ((i) => new ComputeWorker({ indexURL, onLog: (t) => onLog(`[W${i}] ${t}`), name: `qs-pool-${i}` }));
    this.datasetFp = datasetFp ?? httpDatasetResolver(WORKSPACE_URL);
  }

  // ------------------------------------------------------------ public API
  on(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  // Start Worker 1 (lazy start, ADR-0006). Resolves to its info (versions,
  // module registry). Safe to call more than once.
  start({ onStatus = () => {} } = {}) {
    if (!this.#startPromise) {
      this.#startPromise = this.#startSlot(this.#slot(1), onStatus).then(() => this.#info);
      this.#startPromise.catch(() => {
        this.#startPromise = null;
      });
    }
    return this.#startPromise;
  }

  // Start every Worker up to the current size now instead of on demand, e.g.
  // before a timing. Resolves when all are ready (or failed).
  async startAll() {
    await this.start();
    await Promise.all(Array.from({ length: this.size }, (_, i) => this.#startSlot(this.#slot(i + 1)).catch(() => {})));
    return this.stats().workers.filter((w) => w.state === "idle" || w.state === "busy").length;
  }

  get info() {
    return this.#info;
  }

  resize(n) {
    this.size = this.#clamp(n);
    for (const s of this.#slots) {
      if (s.index > this.size && s.state === "idle") this.#stopSlot(s);
    }
    this.#emit({ type: "pool", size: this.size });
    this.#pump();
    return this.size;
  }

  // Run one workflow (JSON text or object). Resolves to the Worker's reply
  // ({tables, previews, report} or {errors, step}) plus fingerprint,
  // from_cache and worker. Rejects only if the Worker fails or is stopped.
  // files: {path: File}, local copies of workflow.refs entries (ADR-0022).
  runWorkflow(workflow, { label = "", onEvent = () => {}, cache = true, files = {} } = {}) {
    const text = typeof workflow === "string" ? workflow : JSON.stringify(workflow);
    const task = { id: this.#nextTask++, label, text, files, onEvent, fingerprint: null, key: null, worker: null, state: null, useCache: cache && this.cacheEnabled };
    const promise = new Promise((resolve, reject) => Object.assign(task, { resolve, reject }));
    this.#event(task, "queued");
    this.#admit(task);
    return promise;
  }

  // Warm up Worker 1 for a workflow before Run: start it, load the packages the
  // workflow needs and do their heavy imports (owner, 2026-12-19: the first run of a
  // small model spent most of its time there). A run picks the first idle Worker, so
  // Worker 1 gets it; the Worker finishes the warm-up before it starts the run.
  // While it warms up, Worker 1 counts as busy: other work (reading a file, a run
  // pressed at once) goes to the next Worker, which starts on demand, instead of
  // waiting behind the imports; whichever is free first takes it.
  async warm(workflow) {
    await this.start();
    const text = typeof workflow === "string" ? workflow : JSON.stringify(workflow);
    const s = this.#slot(1);
    if (s.state !== "idle" || typeof s.client?.warm !== "function") return null;
    this.#setSlot(s, "busy");
    try {
      return await s.client.warm(text);
    } finally {
      if (s.state === "busy" && !s.task) this.#setSlot(s, "idle");
      this.#pump();
    }
  }

  // Check a workflow on a running Worker. Resolves to {errors: [...]}.
  async validate(workflow) {
    await this.start();
    const text = typeof workflow === "string" ? workflow : JSON.stringify(workflow);
    const s = this.#slots.find((x) => x.state === "idle" || x.state === "busy");
    return s.client.validate(text);
  }

  // Drop every task that has not started yet. Running tasks finish.
  cancelQueued() {
    const q = this.#queue.splice(0);
    for (const t of q) this.#finish(t, "cancelled", { message: "cancelled" }, null, new Error("cancelled"));
    return q.length;
  }

  // Terminate every Worker. Running and queued tasks end as "cancelled".
  stop() {
    this.cancelQueued();
    for (const s of this.#slots) this.#stopSlot(s);
    this.#startPromise = null;
  }

  // Switch World3 checkpoints on or off in every running Worker (and in
  // Workers started later). With off, every run is computed from the start:
  // the "without cache" check of ADR-0008.
  // Fault injection for tests (A31): the busy Workers die as if they crashed.
  // Returns how many were killed; their tasks end with "Worker error: …".
  crashBusy(reason = "killed by a test") {
    const busy = this.#slots.filter((s) => s.state === "busy" && s.client);
    busy.forEach((s) => s.client.crash?.(reason));
    return busy.length;
  }

  async setCheckpoints(on) {
    this.checkpoints = on;
    await Promise.all(this.#slots.filter((s) => s.client.started && s.state !== "starting").map((s) => s.client.configure({ checkpoints: on })));
  }

  clearCache() {
    this.#cache.clear();
    this.#cacheBytes = 0;
  }

  stats() {
    return {
      size: this.size,
      maxSize: this.maxSize,
      workers: this.#slots.map((s) => ({ worker: s.index, state: s.state, task: s.task?.id ?? null })),
      ...this.#counts,
      waiting: this.#queue.length,
      cache_entries: this.#cache.size,
      cache_mb: this.#cacheBytes / 2 ** 20,
    };
  }

  // ------------------------------------------------------------ internals
  #clamp(n) {
    return Math.max(1, Math.min(this.maxSize, Math.round(Number(n) || 1)));
  }

  #emit(ev) {
    for (const l of this.#listeners) {
      try {
        l(ev);
      } catch (e) {
        console.error(e);
      }
    }
  }

  #event(task, state, info = null, seconds = null) {
    if (state !== "progress") {
      if (task.state && this.#counts[task.state] !== undefined && ["queued", "running"].includes(task.state)) this.#counts[task.state] -= 1;
      if (this.#counts[state] !== undefined) this.#counts[state] += 1;
      task.state = state;
    }
    const ev = { type: "task", task: task.id, label: task.label, state, worker: task.worker, fingerprint: task.fingerprint, info, seconds };
    try {
      task.onEvent(ev);
    } catch (e) {
      console.error(e);
    }
    this.#emit(ev);
  }

  // Fingerprints are computed in parallel, but tasks are routed (cache, same
  // as a running task, or queue) strictly in the order they were submitted.
  #admit(task) {
    const fp = task.useCache ? this.#fingerprintOf(task.text) : Promise.resolve({ fingerprint: null, key: null });
    this.#admitChain = this.#admitChain.then(async () => {
      Object.assign(task, await fp);
      this.#route(task);
    });
  }

  async #fingerprintOf(text) {
    try {
      await this.start();
      const wf = JSON.parse(text), fingerprint = (await workflowFingerprints(wf, this.#info.registry, this.#info.versions.core, this.datasetFp)).workflow;
      return { fingerprint, key: cacheKey(fingerprint, wf) };
    } catch {
      return { fingerprint: null, key: null }; // invalid or unknown: no cache, the Worker reports the problem
    }
  }

  #route(task) {
    if (task.useCache) {
      if (task.state !== "queued") return; // cancelled meanwhile
      const fp = task.fingerprint, key = task.key;
      const hit = key && this.#cache.get(key);
      if (hit) {
        this.#cache.delete(key); // move to the end: most recently used
        this.#cache.set(key, hit);
        return this.#finish(task, "cached", { from_cache: true }, { ...structuredClone(hit.reply), fingerprint: fp, from_cache: true, worker: null });
      }
      const same = key && this.#inflight.get(key);
      if (same) {
        // The same workflow is already queued or running: wait for it.
        return same.then(
          (reply) => {
            if (task.state !== "queued") return;
            if (reply.errors) return this.#admitUncached(task);
            this.#finish(task, "cached", { from_cache: true, same_as_running: true }, { ...structuredClone(reply), fingerprint: fp, from_cache: true, worker: null });
          },
          () => task.state === "queued" && this.#admitUncached(task),
        );
      }
      if (key) {
        task.done = new Promise((res, rej) => Object.assign(task, { doneResolve: res, doneReject: rej }));
        task.done.catch(() => {});
        this.#inflight.set(key, task.done);
      }
    }
    if (task.state !== "queued") return;
    this.#queue.push(task);
    this.#pump();
  }

  #admitUncached(task) {
    task.useCache = false;
    this.#queue.push(task);
    this.#pump();
  }

  #slot(index) {
    let s = this.#slots.find((x) => x.index === index);
    if (!s) {
      s = { index, client: null, state: "stopped", task: null };
      this.#slots.push(s);
      this.#slots.sort((a, b) => a.index - b.index);
    }
    return s;
  }

  // A free start slot: resolves when fewer than MAX_STARTING Workers are loading.
  #startGate() {
    if (this.#loading < MAX_STARTING) {
      this.#loading += 1;
      return Promise.resolve();
    }
    return new Promise((res) => this.#gateQueue.push(res));
  }

  #startDone() {
    const next = this.#gateQueue.shift();
    if (next) next();
    else this.#loading -= 1;
  }

  async #startSlot(s, onStatus = () => {}) {
    if (s.state === "starting" || s.state === "idle" || s.state === "busy") return s.ready;
    s.client ??= this.createWorker(s.index);
    s.noPython = null;
    this.#setSlot(s, "starting");
    const gaveUp = () => { if (s.noPython) throw s.noPython; }; // another Worker found that Python does not load
    s.ready = (async () => {
      try {
        await this.#startGate();
        let info;
        try {
          if (s.state !== "starting") return gaveUp();
          try {
            info = await s.client.start({ onStatus });
          } catch (err) {
            if (s.state !== "starting") return gaveUp();
            if (NO_PYTHON.test(err.message)) throw err; // the Worker tried it several times already
            this.onLog(`[W${s.index}] start failed (${err.message}); trying once more`);
            s.client.stop();
            await new Promise((res) => setTimeout(res, START_RETRY_MS));
            if (s.state !== "starting") return gaveUp();
            info = await s.client.start({ onStatus });
          }
        } finally {
          this.#startDone();
        }
        if (this.checkpoints === false) await s.client.configure({ checkpoints: false });
        this.#info ??= info;
        if (s.state !== "starting") return; // stopped meanwhile
        this.#setSlot(s, "idle");
        if (s.index > this.size) this.#stopSlot(s);
        this.#pump();
      } catch (err) {
        if (NO_PYTHON.test(err.message) && !this.#slots.some((x) => x.state === "idle" || x.state === "busy")) {
          if (!s.noPython) this.#noPython(err);
          if (s.index === 1) throw err;
          return;
        }
        this.#setSlot(s, "error");
        this.#startError = err.message;
        this.onLog(`[W${s.index}] failed to start: ${err.message}`);
        if (s.index === 1) throw err;
        this.#pump();
      }
    })();
    return s.ready;
  }

  // Python does not load and no Worker runs: the others would fail the same way, one after the
  // other. So stop them and fail what waits; the next run starts afresh.
  #noPython(err) {
    this.#startError = err.message;
    this.onLog(`[pool] ${err.message}`);
    for (const s of this.#slots) {
      if (s.state !== "starting") continue;
      s.noPython = err;
      this.#stopSlot(s);
    }
    this.#failQueue();
  }

  #failQueue() {
    const message = `no compute Worker could start${this.#startError ? `: ${this.#startError}` : ""}`;
    for (const t of this.#queue.splice(0)) this.#finish(t, "error", { message }, null, new Error(message));
  }

  #stopSlot(s) {
    s.client?.stop(); // rejects its running request: handled in #runOn
    s.task = null;
    this.#setSlot(s, "stopped");
  }

  #setSlot(s, state) {
    s.state = state;
    this.#emit({ type: "worker", worker: s.index, state });
  }

  #pump() {
    if (!this.#queue.length) return;
    for (const s of this.#slots) {
      if (!this.#queue.length) return;
      if (s.state === "idle" && s.index <= this.size) this.#runOn(s, this.#queue.shift());
    }
    // Lazy start: more Workers only while tasks are waiting.
    let waiting = this.#queue.length - this.#slots.filter((s) => s.state === "starting" && s.index <= this.size).length;
    for (let i = 1; i <= this.size && waiting > 0; i += 1) {
      const s = this.#slot(i);
      if (s.state === "stopped") {
        this.#startSlot(s).catch(() => {});
        waiting -= 1;
      }
    }
    if (this.#queue.length && !this.#slots.some((s) => s.index <= this.size && ["idle", "busy", "starting"].includes(s.state))) {
      // No Worker can start: fail what waits rather than hang.
      this.#failQueue();
    }
  }

  async #runOn(s, task) {
    s.task = task;
    task.worker = s.index;
    this.#setSlot(s, "busy");
    this.#event(task, "running");
    const t0 = performance.now();
    let reply;
    try {
      reply = await s.client.runWorkflow(task.text, { files: task.files, memoryMB: memoryFor(Math.min(this.size, this.#slots.filter((x) => x.state === "busy").length + this.#queue.length)), onProgress: (info) => this.#event(task, "progress", info) });
    } catch (err) {
      if (s.task === task) {
        s.task = null;
        this.#setSlot(s, s.client.started ? "idle" : "stopped");
      }
      const stopped = err.message === "stopped";
      this.#finish(task, stopped ? "cancelled" : "error", { message: err.message }, null, err, (performance.now() - t0) / 1000);
      this.#pump();
      return;
    }
    const seconds = (performance.now() - t0) / 1000;
    s.task = null;
    if (reply.errors && OUT_OF_MEMORY.test(reply.errors.join(" "))) {
      // The memory of a Worker only grows: after a run that needed all of it, a fresh Worker takes its place.
      this.onLog(`[W${s.index}] ran out of memory; it starts again on the next run`);
      this.#stopSlot(s);
    }
    if (s.state === "busy") this.#setSlot(s, "idle");
    if (s.index > this.size && s.state === "idle") this.#stopSlot(s);
    const out = { ...reply, fingerprint: task.fingerprint, from_cache: false, worker: s.index };
    if (reply.errors) {
      this.#finish(task, "error", { message: reply.errors.join("; "), errors: reply.errors, step: reply.step }, out, null, seconds);
    } else {
      if (task.useCache && task.key) this.#store(task.key, reply);
      const steps = reply.report?.steps ?? [];
      const info = { seconds_worker: reply.worker_seconds, steps: steps.map((x) => ({ id: x.id, seconds: x.seconds, info: x.info })) };
      this.#finish(task, "done", info, out, null, seconds);
    }
    this.#pump();
  }

  #finish(task, state, info, reply, err = null, seconds = null) {
    const i = this.#queue.indexOf(task);
    if (i >= 0) this.#queue.splice(i, 1);
    this.#event(task, state, info, seconds);
    if (task.key && this.#inflight.get(task.key) === task.done) {
      this.#inflight.delete(task.key);
      if (reply && state === "done") task.doneResolve(reply);
      else task.doneReject?.(err ?? new Error(state));
    }
    if (err && !reply) task.reject(err);
    else task.resolve(reply);
  }

  #store(key, reply) {
    let bytes;
    try {
      bytes = JSON.stringify(reply).length * 2;
    } catch {
      return;
    }
    const cap = this.cacheMB * 2 ** 20;
    if (bytes > cap / 4) return; // one huge result would push out everything else
    this.#cache.set(key, { reply: structuredClone(reply), bytes });
    this.#cacheBytes += bytes;
    for (const [k, v] of this.#cache) {
      if (this.#cacheBytes <= cap) break;
      this.#cache.delete(k);
      this.#cacheBytes -= v.bytes;
    }
  }
}
