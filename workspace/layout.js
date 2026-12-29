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
// Quopt Studio model workspace (ADR-0018): pure helpers, no DOM. Tested in Node
// (tests/layout.test.mjs).

export const MAX_PER_ROW = 9; // steps side by side in one row (owner, 2026-12-18; was 3)

// Rows for a top-to-bottom pipeline. A step's level is 0 without inputs,
// otherwise one below the deepest step it reads from. Steps on the same level
// do not depend on each other and may run at the same time (SPEC-002 §4, §10).
// A row holds at most MAX_PER_ROW steps; more wrap onto the next row.
export function pipelineRows(steps) {
  const level = {};
  for (const s of steps) {
    const deps = Object.values(s.inputs ?? {}).map((r) => String(r).split(".")[0]).filter((id) => id in level);
    level[s.id] = deps.length ? 1 + Math.max(...deps.map((d) => level[d])) : 0;
  }
  const byLevel = new Map();
  for (const s of steps) {
    if (!byLevel.has(level[s.id])) byLevel.set(level[s.id], []);
    byLevel.get(level[s.id]).push(s.id);
  }
  const rows = [];
  for (const l of [...byLevel.keys()].sort((a, b) => a - b)) {
    const ids = byLevel.get(l);
    for (let i = 0; i < ids.length; i += MAX_PER_ROW) rows.push(ids.slice(i, i + MAX_PER_ROW));
  }
  return rows;
}

// Which catalogue dataset a source step reads (by path or by data name), or null.
export function datasetOfStep(step, datasets) {
  const p = step?.params ?? {};
  if (p.data) return datasets.find((d) => d.name === p.data || d.id === p.data) ?? null;
  if (!p.path) return null;
  // The same dataset can be stored as CSV and as Parquet (data/parquet/<id>/);
  // the catalogue lists one path, the folder name gives the id.
  return datasets.find((d) => d.path === p.path) ?? datasets.find((d) => p.path.includes(`/${d.id}/`)) ?? null;
}

// The step ids a step reads from.
export const readsFrom = (step) => Object.values(step.inputs ?? {}).map((r) => String(r).split(".")[0]);

// Per step: the data it reads. Sources read a dataset ("ds:<id>"), other steps
// read the results of earlier steps ("step:<id>"), shown as step results
// (ADR-0021).
export function dataReads(steps, datasets) {
  const out = {};
  for (const s of steps) {
    const ds = datasetOfStep(s, datasets);
    out[s.id] = ds ? [`ds:${ds.id}`] : readsFrom(s).map((id) => `step:${id}`);
  }
  return out;
}

// Workers: cores − 1 (at least 1), balanced against memory (ADR-0006, ADR-0018).
export const MB_PER_WORKER = 110;
// On a phone or tablet at most HANDHELD_WORKERS: the browser closes a tab there that takes about 2 GB
// (measured by others on an iPhone), and one Worker with its packages takes 0.3 to 0.7 GB (2026-12-29).
export const HANDHELD_WORKERS = 2;
export function workerCount({ cores, deviceMemoryGB, tasks = Infinity, handheld = false }) {
  const c = Math.min(Math.max(1, (Number(cores) || 2) - 1), handheld ? HANDHELD_WORKERS : Infinity);
  const budget = deviceMemoryGB ? deviceMemoryGB * 1024 * 0.35 : 2600;
  return Math.max(1, Math.min(c, Math.floor(budget / MB_PER_WORKER), tasks));
}

// Compact numbers for labels: 3.68M, 48.7k, 455.
export function compact(n) {
  if (n == null || Number.isNaN(n)) return "–";
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toPrecision(3)}G`;
  if (a >= 1e6) return `${(n / 1e6).toPrecision(3)}M`;
  if (a >= 1e4) return `${(n / 1e3).toPrecision(3)}k`;
  return String(Math.round(n));
}

// A short label for a step (2–3 words): its title, else its id in words.
export function stepLabel(step) {
  if (step.title) return step.title;
  return String(step.id).replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

// Rows for display with step groups (SPEC-002 §12): the steps of one group
// (e.g. World3's sector steps and solver) become one item {group, ids} at the
// row of the group's first step; its other steps leave their rows. Rows that
// become empty are dropped. Ids inside a group keep pipeline order.
export function groupedRows(steps) {
  const groupOf = Object.fromEntries(steps.filter((s) => s.group).map((s) => [s.id, s.group]));
  const placed = new Set();
  const out = [];
  for (const row of pipelineRows(steps)) {
    const items = [];
    for (const id of row) {
      const g = groupOf[id];
      if (!g) { items.push(id); continue; }
      if (placed.has(g)) continue;
      placed.add(g);
      items.push({ group: g, ids: steps.filter((s) => s.group === g).map((s) => s.id) });
    }
    if (items.length) out.push(items);
  }
  return out;
}
// All step ids of a display row (groups flattened).
export const rowIds = (row) => row.flatMap((it) => (typeof it === "string" ? [it] : it.ids));
// One status for a group: error > running > waiting > cached/done.
export function groupState(states) {
  if (states.includes("err")) return "err";
  if (states.includes("run")) return "run";
  if (!states.length || states.some((s) => !s || s === "waiting")) return states.some((s) => s === "done" || s === "cache") ? "run" : "";
  return states.every((s) => s === "cache") ? "cache" : "done";
}
