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

const sig = (x) => (x === null || x === undefined || !Number.isFinite(x) ? "?" : Math.abs(x) >= 100 ? Math.round(x).toLocaleString("en-US") : String(Number(x.toPrecision(3))));
const xtext = (x) => (typeof x === "number" ? xnum(x) : String(x ?? "?"));

// A chart without a time axis (bars, a pie, a heatmap): every category with its
// value, highest first; share: the values are parts of a whole.
// scenarios: [{title, xs, ys}], matched on the category.
export function categoryFacts({ title, xName = "category", xs, ys, share = false }, scenarios = []) {
  const pts = xs.map((x, i) => [x, ys[i]]).filter((p) => p[1] !== null && Number.isFinite(p[1]));
  if (!pts.length) return { text: `${title} has no values in the last run.`, notes: [], tables: {} };
  const sorted = [...pts].sort((a, b) => b[1] - a[1]), hi = sorted[0], lo = sorted.at(-1), total = pts.reduce((a, p) => a + p[1], 0);
  const pct = (p) => (share && total > 0 ? `${Math.round((1000 * p[1]) / total) / 10}%` : "");
  const list = sorted.slice(0, 12).map((p) => `${xtext(p[0])} ${sig(p[1])}${pct(p) && ` (${pct(p)})`}`).join(", ");
  const text = pts.length === 1 ? `${title} has one ${xName}: ${xtext(hi[0])}, ${sig(hi[1])}.`
    : hi[1] === lo[1] ? `${title} is ${sig(hi[1])} for all ${pts.length} values of ${xName}.`
      : `${title} per ${xName}: highest for ${xtext(hi[0])} (${sig(hi[1])}${pct(hi) && `, ${pct(hi)}`}), lowest for ${xtext(lo[0])} (${sig(lo[1])}${pct(lo) && `, ${pct(lo)}`}). From high to low: ${list}${sorted.length > 12 ? `, and ${sorted.length - 12} more` : ""}.`;
  const notes = [];
  for (const sc of scenarios) {
    const diffs = pts.map(([x, y]) => { const i = sc.xs.findIndex((q) => q === x), v = i < 0 ? null : sc.ys[i]; return [x, y, v]; }).filter((d) => Number.isFinite(d[2]) && d[2] !== null && d[2] !== d[1]).sort((a, b) => Math.abs(b[2] - b[1]) - Math.abs(a[2] - a[1]));
    notes.push(diffs.length ? `In scenario “${sc.title}”: ${diffs.slice(0, 4).map((d) => `${xtext(d[0])} ${sig(d[2])} against ${sig(d[1])}`).join(", ")}.` : `Scenario “${sc.title}” gives the same values.`);
  }
  return { text, notes, tables: { categories: { columns: [xName, title], rows: sorted.slice(0, 40), num_rows: sorted.length } } };
}

// A scatter or bubble chart: how many points, their ranges and how they go together.
export function pointFacts({ title, xName = "x", xs, ys }) {
  const pts = xs.map((x, i) => [x, ys[i]]).filter((p) => Number.isFinite(p[0]) && p[0] !== null && Number.isFinite(p[1]) && p[1] !== null);
  if (!pts.length) return { text: `${title} has no values in the last run.`, notes: [], tables: {} };
  const px = pts.map((p) => p[0]), py = pts.map((p) => p[1]), mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, mx = mean(px), my = mean(py);
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  const r = pts.length > 2 && sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
  const hi = pts.reduce((a, p) => (p[1] > a[1] ? p : a)), lo = pts.reduce((a, p) => (p[1] < a[1] ? p : a));
  const text = `${title} against ${xName}: ${pts.length} points, ${xName} from ${sig(px.reduce((a, b) => Math.min(a, b)))} to ${sig(px.reduce((a, b) => Math.max(a, b)))}; highest ${sig(hi[1])} at ${xName} ${sig(hi[0])}, lowest ${sig(lo[1])} at ${xName} ${sig(lo[0])}, on average ${sig(my)}.`;
  const notes = r === null ? [] : [`Correlation of ${title} with ${xName}: ${Math.round(r * 100) / 100} (${Math.abs(r) < 0.3 ? "hardly any straight-line relation" : `${Math.abs(r) < 0.7 ? "a moderate" : "a strong"} relation: a higher ${xName} goes with a ${r > 0 ? "higher" : "lower"} ${title}`}).`];
  return { text, notes, tables: { points: { columns: [xName, title], rows: pts.slice(0, 40), num_rows: pts.length } } };
}

// A histogram, box plot, density curve or Q-Q plot: the figures of its group, against
// the other groups. rows: the box table of the distribution step, as objects.
export function distributionFacts({ title, column, group = "" }, rows) {
  const b = rows.find((r) => (r.group ?? "") === group) ?? (rows.length === 1 ? rows[0] : null);
  if (!b) return { text: `${title} has no values in the last run.`, notes: [], tables: {} };
  const gap = b.sd > 0 ? (b.mean - b.median) / b.sd : 0;
  const shape = Math.abs(gap) < 0.1 ? "The mean and the median are close, so the values lie evenly around the middle" : `The mean lies ${gap > 0 ? "above" : "below"} the median, so a few ${gap > 0 ? "high" : "low"} values pull it ${gap > 0 ? "up" : "down"}`;
  const text = `${title}: ${b.n} values from ${sig(b.min)} to ${sig(b.max)}, median ${sig(b.median)}, middle half between ${sig(b.q1)} and ${sig(b.q3)}, mean ${sig(b.mean)}, standard deviation ${sig(b.sd)}. ${shape}${b.outliers ? `; ${b.outliers} outlier${b.outliers > 1 ? "s" : ""}` : ""}.`;
  const other = rows.filter((r) => r !== b);
  const notes = other.length ? [`The other groups of ${column}: ${other.slice(0, 8).map((r) => `${r.group || "all"} median ${sig(r.median)}, mean ${sig(r.mean)}`).join("; ")}.`] : [];
  const cols = Object.keys(b);
  return { text, notes, tables: { distribution: { columns: cols, rows: rows.slice(0, 40).map((r) => cols.map((c) => r[c])), num_rows: rows.length } } };
}
