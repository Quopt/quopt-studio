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
// WorkerPool scheduling, events and cache, with stand-in Workers (no Pyodide).
// The real Workers are exercised by the headless browser run (README, step 5).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { WorkerPool } from "../worker-pool.js";

const V = JSON.parse(fs.readFileSync(new URL("./fingerprint_vectors.json", import.meta.url), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeFactory({ delay = 20, failStart = new Set(), failOnce = new Set() } = {}) {
  const live = { now: 0, max: 0, started: [], runs: 0, loading: 0, maxLoading: 0 };
  const create = (index) => {
    let pending = null;
    let started = false;
    return {
      get started() {
        return started;
      },
      async start() {
        live.loading += 1;
        live.maxLoading = Math.max(live.maxLoading, live.loading);
        await sleep(5);
        live.loading -= 1;
        if (failStart.has(index)) throw new Error("no memory");
        if (failOnce.has(index)) {
          failOnce.delete(index);
          throw new Error("Failed to fetch");
        }
        started = true;
        live.started.push(index);
        return { registry: V.registry, versions: { core: V.core } };
      },
      async configure(s) {
        return s;
      },
      runWorkflow(text, { onProgress }) {
        const wf = JSON.parse(text);
        live.runs += 1;
        live.now += 1;
        live.max = Math.max(live.max, live.now);
        return new Promise((resolve, reject) => {
          pending = reject;
          setTimeout(() => onProgress({ step: "x", rows: 1 }), delay / 2);
          setTimeout(() => {
            live.now -= 1;
            pending = null;
            if (wf.id === "bad") resolve({ errors: ["step 'x': boom"], step: "x" });
            else resolve({ tables: { "w.t": { schema: [{ name: "v", type: "number" }], rows: [[wf.steps[0].params.pyear ?? 0]], num_rows: 1 } }, report: { steps: [{ id: "w", seconds: 0.01 }] }, worker_seconds: 0.01 });
          }, delay);
        });
      },
      stop() {
        started = false;
        if (pending) {
          live.now -= 1;
          pending(new Error("stopped"));
          pending = null;
        }
      },
    };
  };
  return { create, live };
}

const world3 = (pyear, id = `w${pyear}`) => ({ schema_version: "0.1", id, steps: [{ id: "w", module: "sim.world3", version: "0.2.0", params: { pyear } }] });

function makePool(opts = {}, f = fakeFactory(opts)) {
  const pool = new WorkerPool({ size: opts.size ?? 3, maxSize: opts.maxSize ?? 7, createWorker: f.create, datasetFp: async (p) => `sha256:${p}` });
  const events = [];
  pool.on((e) => events.push(e));
  return { pool, live: f.live, events };
}

test("size is clamped to 1..maxSize", () => {
  const { pool } = makePool({ size: 99, maxSize: 3 });
  assert.equal(pool.size, 3);
  assert.equal(pool.resize(0), 1);
  assert.equal(pool.resize(2.4), 2);
  assert.ok(WorkerPool.maxSize >= 1 && WorkerPool.defaultSize >= 1 && WorkerPool.defaultSize <= Math.min(WorkerPool.maxSize, 8)); // default min(cores - 1, 8) (owner's scaling test)
});

test("lazy start, then tasks spread over at most `size` Workers", async () => {
  const { pool, live, events } = makePool({ size: 3 });
  await pool.start();
  assert.deepEqual(live.started, [1]);
  const replies = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((i) => pool.runWorkflow(world3(2000 + i), { label: `#${i}` })));
  assert.equal(live.max, 3);
  assert.deepEqual([...live.started].sort(), [1, 2, 3]);
  assert.ok(replies.every((r) => !r.from_cache && r.worker >= 1 && r.worker <= 3 && r.fingerprint.startsWith("sha256:")));
  for (let id = 1; id <= 8; id += 1) {
    const states = events.filter((e) => e.type === "task" && e.task === id).map((e) => e.state).filter((s) => s !== "progress");
    assert.deepEqual(states, ["queued", "running", "done"], `task ${id}`);
  }
  const st = pool.stats();
  assert.equal(st.done, 8);
  assert.equal(st.running, 0);
  assert.equal(st.queued, 0);
});

test("a repeated workflow comes from the cache without running", async () => {
  const { pool, live, events } = makePool();
  const a = await pool.runWorkflow(world3(2030));
  const b = await pool.runWorkflow(JSON.stringify(world3(2030)));
  assert.equal(live.runs, 1);
  assert.equal(b.from_cache, true);
  assert.equal(b.fingerprint, a.fingerprint);
  assert.deepEqual(b.tables, a.tables);
  const states = events.filter((e) => e.task === 2).map((e) => e.state);
  assert.deepEqual(states, ["queued", "cached"]);
  // explicit default = same fingerprint: still cached
  const c = await pool.runWorkflow({ ...world3(2030), steps: [{ ...world3(2030).steps[0], params: { pyear: 2030, dt: 0.5 } }] });
  assert.equal(c.from_cache, true);
  // the cached copy cannot be changed through a reply
  b.tables["w.t"].rows[0][0] = -1;
  assert.equal((await pool.runWorkflow(world3(2030))).tables["w.t"].rows[0][0], 2030);
  // cache off for one task
  await pool.runWorkflow(world3(2030), { cache: false });
  assert.equal(live.runs, 2);
});

test("a reply has the names of the steps that were asked, and the rows (owner, 2026-12-24)", async () => {
  const { pool, live } = makePool();
  const named = (id, more = {}) => ({ ...world3(2030), ...more, steps: [{ ...world3(2030).steps[0], id }] });
  // The same calculation under another step name has the same fingerprint (ADR-0007), but its tables
  // are named after its own steps: a cached reply for the other names would miss every table.
  const a = await pool.runWorkflow(named("head"));
  const b = await pool.runWorkflow(named("refresh_rows"));
  assert.equal(b.fingerprint, a.fingerprint);
  assert.equal(b.from_cache, false);
  // More rows asked than the kept reply holds: not that reply.
  assert.equal((await pool.runWorkflow(named("head", { table_rows: 5001 }))).from_cache, false);
  assert.equal(live.runs, 3);
  // Also when both are asked at once.
  const [c, d] = await Promise.all([pool.runWorkflow(named("x")), pool.runWorkflow(named("y"))]);
  assert.deepEqual([c.from_cache, d.from_cache], [false, false]);
  assert.equal((await pool.runWorkflow(named("head"))).from_cache, true);
});

test("the same workflow submitted twice at once runs once", async () => {
  const { pool, live, events } = makePool();
  const [a, b] = await Promise.all([pool.runWorkflow(world3(2050)), pool.runWorkflow(world3(2050))]);
  assert.equal(live.runs, 1);
  assert.equal(a.from_cache, false);
  assert.equal(b.from_cache, true);
  assert.equal(events.find((e) => e.task === 2 && e.state === "cached").info.same_as_running, true);
});

test("a workflow that fails gives an error event and is not cached", async () => {
  const { pool, live, events } = makePool();
  const r = await pool.runWorkflow(world3(1, "bad"));
  assert.deepEqual(r.errors, ["step 'x': boom"]);
  const ev = events.find((e) => e.task === 1 && e.state === "error");
  assert.equal(ev.info.step, "x");
  await pool.runWorkflow(world3(1, "bad"));
  assert.equal(live.runs, 2);
});

test("cancelQueued drops waiting tasks; running ones finish", async () => {
  const { pool, events } = makePool({ size: 1, delay: 150 });
  await pool.start();
  const ps = [1, 2, 3].map((i) => pool.runWorkflow(world3(2100 + i)));
  await sleep(60);
  assert.equal(pool.cancelQueued(), 2);
  const res = await Promise.allSettled(ps);
  assert.deepEqual(res.map((r) => r.status), ["fulfilled", "rejected", "rejected"]);
  assert.equal(events.filter((e) => e.state === "cancelled").length, 2);
});

test("stop ends running tasks as cancelled", async () => {
  const { pool, events } = makePool({ size: 2, delay: 600 });
  const ps = [1, 2].map((i) => pool.runWorkflow(world3(2200 + i)));
  await sleep(200);
  pool.stop();
  const res = await Promise.allSettled(ps);
  assert.ok(res.every((r) => r.status === "rejected"));
  assert.equal(events.filter((e) => e.type === "task" && e.state === "cancelled").length, 2);
  assert.ok(pool.stats().workers.every((w) => w.state === "stopped"));
});

test("shrinking stops extra Workers after their task", async () => {
  const { pool, live } = makePool({ size: 3, delay: 40 });
  const ps = [1, 2, 3, 4, 5, 6].map((i) => pool.runWorkflow(world3(2300 + i)));
  await sleep(30);
  pool.resize(1);
  await Promise.all(ps);
  const st = pool.stats();
  assert.deepEqual(st.workers.filter((w) => w.state !== "stopped").map((w) => w.worker), [1]);
  assert.ok(live.max <= 3);
});

test("a Worker that cannot start does not block the others", async () => {
  const { pool } = makePool({ size: 3, failStart: new Set([2]) });
  const rs = await Promise.all([1, 2, 3, 4, 5].map((i) => pool.runWorkflow(world3(2400 + i))));
  assert.equal(rs.length, 5);
  assert.ok(rs.every((r) => r.worker !== 2));
  await pool.startAll(); // waits for Worker 2's second attempt
  assert.equal(pool.stats().workers.find((w) => w.worker === 2).state, "error");
});

test("Python that does not load is said at once, not once per Worker, and the next run tries again", async () => {
  const f = fakeFactory();
  let broken = true, starts = 0;
  const pool = new WorkerPool({ size: 7, maxSize: 7, datasetFp: async (p) => `sha256:${p}`, createWorker: (i) => {
    const w = f.create(i), start = w.start;
    return { ...w, get started() { return w.started; }, async start() { starts += 1; if (!broken) return start(); await sleep(5); throw new Error("Python could not be loaded (HTTP 503)."); } };
  } });
  await assert.rejects(pool.start(), /Python could not be loaded/);
  const all = await Promise.allSettled([1, 2, 3, 4, 5, 6, 7, 8].map((y) => pool.runWorkflow(world3(2000 + y))));
  assert.ok(all.every((r) => r.status === "rejected" && /Python could not be loaded/.test(r.reason.message)));
  assert.ok(starts <= 6, `${starts} starts`); // 1, then the 4 that load at the same time and at most the next in line, not 1 + 7
  broken = false;
  assert.ok((await pool.runWorkflow(world3(2000 + 9))).tables);
  assert.ok(await pool.start(), "start() gives the module registry again");
});

test("a Worker whose first start fails is tried once more", async () => {
  const { pool, live } = makePool({ size: 3, failOnce: new Set([2, 3]) });
  assert.equal(await pool.startAll(), 3);
  assert.deepEqual([...live.started].sort(), [1, 2, 3]);
});

test("at most 4 Workers load at the same time", async () => {
  const { pool, live } = makePool({ size: 12, maxSize: 23 });
  assert.equal(await pool.startAll(), 12);
  assert.ok(live.maxLoading <= 4, `maxLoading ${live.maxLoading}`);
  assert.equal(live.started.length, 12);
});

test("startAll starts every Worker up to the size", async () => {
  const { pool, live } = makePool({ size: 3 });
  assert.equal(await pool.startAll(), 3);
  assert.deepEqual([...live.started].sort(), [1, 2, 3]);
});
