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
// A charted variable as facts, from the run output itself (ADR-0027: the app
// computes, a language model may only tell it). Used when the assistant is asked
// about a chart of a model that has no why-analysis (no explain module for its
// solver, such as a discrete event model): the answer then comes from the run,
// the scenarios and the step results, never "no data source".
// Pure functions; tests: tests/chart-facts.test.mjs.

// Positions on the x axis (years, times) are written plainly: 2024, not 2,024.
const xnum = (x) => (x === null || x === undefined || !Number.isFinite(x) ? "?" : Number.isInteger(x) ? String(x) : String(Math.round(x * 100) / 100));
const num = (x) => (x === null || x === undefined || !Number.isFinite(x) ? "?" : Math.abs(x) >= 100 ? Math.round(x).toLocaleString("en-US") : String(Math.round(x * 100) / 100));

// The shape of one series: start, end, highest, lowest, mean, and when.
export function seriesShape(xs, ys) {
  const pts = xs.map((x, i) => [x, ys[i]]).filter((p) => p[1] !== null && Number.isFinite(p[1]));
  if (!pts.length) return null;
  let hi = pts[0], lo = pts[0], sum = 0;
  for (const p of pts) { if (p[1] > hi[1]) hi = p; if (p[1] < lo[1]) lo = p; sum += p[1]; }
  return { first: pts[0], last: pts.at(-1), max: hi, min: lo, mean: sum / pts.length, n: pts.length };
}

// series: {title, xName, xs, ys}; scenarios: [{title, ys}] on the same xs.
// Returns {text, notes, tables} in the form askTables() takes.
export function seriesFacts({ title, xName = "time", xs, ys }, scenarios = []) {
  const s = seriesShape(xs, ys);
  if (!s) return { text: `${title} has no values in the last run.`, notes: [], tables: {} };
  const at = (p) => `${num(p[1])} at ${xName} ${xnum(p[0])}`;
  const trend = s.last[1] > s.first[1] ? "ends higher than it starts" : s.last[1] < s.first[1] ? "ends lower than it starts" : "ends where it starts";
  const flat = s.max[1] === s.min[1];
  const text = flat
    ? `${title} stays at ${num(s.first[1])} for the whole run (${xName} ${xnum(s.first[0])} to ${xnum(s.last[0])}).`
    : `In the base run ${title} starts at ${at(s.first)} and ${trend}: ${at(s.last)}. It is highest at ${at(s.max)} and lowest at ${at(s.min)}; on average ${num(s.mean)}.`;
  // Without scenarios there is nothing to compare with, so no "end vs base %" column
  // (an empty one invited a language model to write 100%).
  const withScen = scenarios.some((sc) => seriesShape(xs, sc.ys ?? []));
  const row = (name, t, diff) => [name, t.first[0], t.first[1], t.last[0], t.last[1], t.min[1], t.max[1], t.max[0], Math.round(t.mean * 1000) / 1000, ...(withScen ? [diff] : [])];
  const rows = [row("base", s, null)];
  const notes = [];
  for (const sc of scenarios) {
    const t = seriesShape(xs, sc.ys ?? []);
    if (!t) continue;
    const diff = s.last[1] !== 0 ? Math.round(((t.last[1] - s.last[1]) / Math.abs(s.last[1])) * 1000) / 10 : null;
    rows.push(row(sc.title, t, diff));
    notes.push(`In scenario “${sc.title}” ${title} ends at ${at(t.last)} against ${num(s.last[1])} in the base${diff !== null ? ` (${diff > 0 ? "+" : ""}${diff}%)` : ""}; its highest value is ${at(t.max)} and its average ${num(t.mean)}${t.mean > s.mean ? `, higher than the base's ${num(s.mean)}` : t.mean < s.mean ? `, lower than the base's ${num(s.mean)}` : ""}.`);
  }
  return {
    text, notes,
    tables: { series: { columns: ["run", `start ${xName}`, "start", `end ${xName}`, "end", "lowest", "highest", `highest at ${xName}`, "mean", ...(withScen ? ["end vs base %"] : [])], rows, num_rows: rows.length } },
  };
}
