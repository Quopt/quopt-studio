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
// Tests for app/llm/gpu-budget.js (ADR-0017). Run: node --test app/llm/tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetCheck, memoryCheck, STALE_MS, GpuBudget } from "../gpu-budget.js";
import { llmConfig } from "../../config.js";

const model = (tier) => llmConfig.models.find((m) => m.tier === tier);
const now = 1_000_000;
const tabs = (...gbs) => Object.fromEntries(gbs.map((gb, i) => [`t${i}`, { gb, model: `m${gb}`, t: now - 1000 }]));
const check = (entries, tier) => budgetCheck(entries, { tabId: "me", needGB: model(tier).gpuGB, budgetGB: llmConfig.gpuBudgetGB, now });

test("five tabs with XS (1.3 GB) fit, a sixth does not", () => {
  const xs = model(1).gpuGB;
  assert.ok(check(tabs(), 1).ok);
  assert.ok(check(tabs(xs, xs, xs, xs), 1).ok);
  assert.ok(!check(tabs(xs, xs, xs, xs, xs), 1).ok);
});

test("M not next to S, L only alone", () => {
  assert.ok(check(tabs(), 3).ok);
  assert.ok(!check(tabs(2), 3).ok);
  assert.ok(!check(tabs(model(3).gpuGB), 2).ok);
  assert.ok(!check(tabs(model(4).gpuGB), 1).ok);
});

test("this tab's own entry and stale entries do not count", () => {
  const e = { me: { gb: 5.7, model: "x", t: now }, old: { gb: 5.7, model: "y", t: now - STALE_MS - 1 } };
  assert.ok(check(e, 3).ok);
});

test("little main memory: Medium and Large are refused", () => {
  assert.ok(!memoryCheck(model(3), 4).ok);
  assert.ok(!memoryCheck(model(2), 4).ok);
  assert.match(memoryCheck(model(2), 4).reason, /about 5 GB of free memory/, "S takes little of the card, and much of the computer's memory");
  assert.ok(memoryCheck(model(1), 4).ok);
  assert.ok(memoryCheck(model(3), 8).ok);
  assert.ok(memoryCheck(model(3), undefined).ok);
});

test("one tab holds the assistant (exclusive): any other tab's model refuses, the budget does not matter", () => {
  const ex = (entries) => budgetCheck(entries, { tabId: "me", needGB: model(1).gpuGB, budgetGB: llmConfig.gpuBudgetGB, now, exclusive: true });
  assert.ok(ex(tabs()).ok);
  const r = ex(tabs(2));
  assert.ok(!r.ok && r.otherTab && r.others.length === 1);
  const e = { me: { gb: 5.7, model: "x", t: now }, old: { gb: 2, model: "y", t: now - STALE_MS - 1 } };
  assert.ok(ex(e).ok, "this tab's own model and a closed tab's do not count");
});

test("“Use it here”: “released” may arrive before the other tab's register does", async () => {
  // Two tabs: the message goes at once, a change of the register reaches this tab 30 ms later.
  const seen = { "qs.gpu.tabs": JSON.stringify({ other: { gb: 2, model: "x", t: Date.now() } }) }, hears = [];
  const old = { localStorage: globalThis.localStorage, add: globalThis.addEventListener, channel: globalThis.BroadcastChannel, every: globalThis.setInterval };
  let toTab;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: { getItem: (k) => seen[k] ?? null, setItem: (k, v) => { seen[k] = v; } } });
  globalThis.addEventListener = (type, fn) => { if (type === "storage") hears.push(fn); };
  globalThis.setInterval = () => 0;
  globalThis.BroadcastChannel = class {
    addEventListener(_, fn) { toTab = fn; }
    postMessage(m) {
      if (m?.type !== "release-request") return;
      toTab({ data: "released" });
      setTimeout(() => { seen["qs.gpu.tabs"] = "{}"; for (const fn of hears) fn({ key: "qs.gpu.tabs" }); }, 30);
    }
  };
  try {
    const tab = new GpuBudget(7.5, { exclusive: true }), t0 = Date.now();
    assert.equal(await tab.requestRelease(2000), true);
    assert.ok(Date.now() - t0 < 1000, "it goes on when the register is free, not when the time is up");
    assert.equal(tab.waiters.size, 0);
    // a tab that does not let go: false when the time is up
    seen["qs.gpu.tabs"] = JSON.stringify({ other: { gb: 2, model: "x", t: Date.now() } });
    tab.channel.postMessage = () => toTab({ data: "released" });
    assert.equal(await tab.requestRelease(50), false);
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: old.localStorage });
    Object.assign(globalThis, { addEventListener: old.add, BroadcastChannel: old.channel, setInterval: old.every });
  }
});
