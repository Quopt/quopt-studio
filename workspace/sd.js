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
// System dynamics helpers for the page and the assistant (ROADMAP 7i, ADR-0024).
// Pure functions on the `structure` output of sim.system_dynamics
// (name, kind, group, units, reads, equation, doc, title). Tests: tests/sd.test.mjs.

// Influence graph: an edge a -> b when b reads a (a stock reads its flows).
export function influenceGraph(rows) {
  const g = new Map();
  for (const r of rows) g.set(String(r[0]).toLowerCase(), new Set());
  for (const r of rows) {
    const to = String(r[0]).toLowerCase();
    for (const from of String(r[4] ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)) if (g.has(from)) g.get(from).add(to);
  }
  return g;
}

// Feedback loops: elementary cycles of the influence graph, shortest first,
// at most maxLen variables long and at most max loops. Each loop starts at
// its alphabetically first variable, so the same loop is found once.
export function feedbackLoops(rows, { maxLen = 8, max = 20 } = {}) {
  const g = influenceGraph(rows), names = [...g.keys()].sort(), found = new Map();
  for (const start of names) {
    const path = [start], on = new Set([start]);
    const dfs = (v) => {
      if (found.size >= max * 4) return;
      for (const w of g.get(v)) {
        if (w === start) { const k = path.join(">"); if (!found.has(k)) found.set(k, [...path]); continue; }
        if (on.has(w) || w < start || path.length >= maxLen) continue;
        path.push(w); on.add(w); dfs(w); path.pop(); on.delete(w);
      }
    };
    dfs(start);
  }
  const kind = new Map(rows.map((r) => [String(r[0]).toLowerCase(), r[1]]));
  const display = new Map(rows.map((r) => [String(r[0]).toLowerCase(), String(r[0])]));
  return [...found.values()].sort((a, b) => a.length - b.length || a.join().localeCompare(b.join())).slice(0, max)
    .map((loop) => ({ variables: loop.map((n) => display.get(n)), stocks: loop.filter((n) => kind.get(n) === "stock").map((n) => display.get(n)) }));
}

// The model in a few sentences, for the assistant: counts per kind, the stocks, and the loops.
export function describeModel(rows) {
  const by = {};
  for (const r of rows) (by[r[1]] ??= []).push(r[0]);
  const loops = feedbackLoops(rows);
  const order = ["stock", "flow", "aux", "table", "smooth", "delay", "constant"];
  const text = `A stock-and-flow model with ${order.filter((k) => by[k]).map((k) => `${by[k].length} ${k === "aux" ? "auxiliar" + (by[k].length > 1 ? "ies" : "y") : k + (by[k].length > 1 ? "s" : "")}`).join(", ")}.`
    + (by.stock ? ` Stocks: ${by.stock.join(", ")}.` : "")
    + (loops.length ? ` ${loops.length} feedback loop(s) found${loops.length >= 20 ? " (the first 20)" : ""}; the shortest: ${loops.slice(0, 3).map((l) => l.variables.join(" → ") + " → " + l.variables[0]).join("; ")}.` : " No feedback loops.");
  return { text, loops };
}
