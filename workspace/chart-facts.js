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

// Positions on the x axis (years, times) are written plainly: 2024, not 2,024; a date as it is.
const xnum = (x) => (typeof x === "string" ? x : x === null || x === undefined || !Number.isFinite(x) ? "?" : Number.isInteger(x) ? String(x) : String(Math.round(x * 100) / 100));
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

// ---- a series that comes straight from a data source (owner, 2026-12-22): there is no
// computation to explain, so the app computes what the figures themselves show: when they
// turn, the periods of rise and fall, and how they relate to the other series of the chart
// and to the same series of the other groups (countries). It never names a cause.
const r4 = (x) => Number(x.toPrecision(4)), diffOf = (a, b) => r4(Math.round((b - a) * 1e6) / 1e6);
const signed = (x) => `${x > 0 ? "+" : ""}${sig(x)}`;
const pointsOf = (xs, ys) => xs.map((x, i) => [x, ys[i]]).filter((p) => Number.isFinite(p[0]) && typeof p[1] === "number" && Number.isFinite(p[1])).sort((a, b) => a[0] - b[0]);
const unitIn = (title) => String(title ?? "").match(/\[([^\]]+)\]\s*$/)?.[1] ?? null;

// The periods between the turning points. A turn counts when the series then moves back by at
// least `share` of its whole range, so that small wobbles stay in their period.
export function seriesPeriods(xs, ys, share = 0.15, most = 8) {
  const pts = pointsOf(xs, ys);
  if (pts.length < 2) return [];
  const vals = pts.map((p) => p[1]), range = vals.reduce((a, b) => Math.max(a, b)) - vals.reduce((a, b) => Math.min(a, b));
  if (range === 0) return [{ from: pts[0][0], to: pts.at(-1)[0], start: vals[0], end: vals[0], change: 0, direction: "level" }];
  const min = share * range, turns = [0];
  let hi = 0, lo = 0, dir = 0;
  for (let i = 1; i < pts.length; i++) {
    if (vals[i] > vals[hi]) hi = i;
    if (vals[i] < vals[lo]) lo = i;
    if (dir >= 0 && vals[hi] - vals[i] >= min && hi < i) { if (hi !== turns.at(-1)) turns.push(hi); dir = -1; lo = i; hi = i; }
    else if (dir <= 0 && vals[i] - vals[lo] >= min && lo < i) { if (lo !== turns.at(-1)) turns.push(lo); dir = 1; hi = i; lo = i; }
  }
  const last = dir > 0 ? hi : dir < 0 ? lo : turns.at(-1);
  if (last !== turns.at(-1)) turns.push(last);
  if (turns.at(-1) !== pts.length - 1) turns.push(pts.length - 1);
  if (turns.length - 1 > most && share < 0.6) return seriesPeriods(xs, ys, share * 1.5, most);
  return turns.slice(1).map((t, k) => {
    const a = pts[turns[k]], b = pts[t], change = diffOf(a[1], b[1]);
    return { from: a[0], to: b[0], start: a[1], end: b[1], change, direction: Math.abs(change) < min ? "about level" : change > 0 ? "rises" : "falls" };
  });
}

// Two series on the points both have between from and to: the change of each, how often they
// move the same way, and the gap (only when both are in the same unit).
function pairOf(a, b, from, to, sameUnit) {
  const other = new Map(b), both = a.filter((p) => other.has(p[0])).map((p) => [p[0], p[1], other.get(p[0])]);
  const span = both.filter((p) => p[0] >= from && p[0] <= to);
  if (span.length < 2) return null;
  let same = 0;
  for (let i = 1; i < both.length; i++) if (Math.sign(diffOf(both[i - 1][1], both[i][1])) === Math.sign(diffOf(both[i - 1][2], both[i][2]))) same++;
  const gaps = both.map((p) => [p[0], diffOf(p[2], p[1])]), big = gaps.reduce((x, g) => (Math.abs(g[1]) > Math.abs(x[1]) ? g : x));
  return { from: span[0][0], to: span.at(-1)[0], start: span[0][2], end: span.at(-1)[2], change: diffOf(span[0][2], span.at(-1)[2]), own: diffOf(span[0][1], span.at(-1)[1]), same, steps: both.length - 1,
    ...(sameUnit ? { gap: r4(gaps.reduce((s, g) => s + g[1], 0) / gaps.length), most: big[1], mostAt: big[0] } : {}) };
}

// What a year on the axis of source figures means today (owner, 2026-12-22): the tiles and the
// facts say it in the same words. "" for a year that is over.
export function yearStatus(year, now, many = false) {
  if (now === null || year < now) return "";
  return year === now ? "year not over yet" : many ? "future years, not measurements" : "future year, not a measurement";
}

// year: the year the question names, or null. others: the other series of the chart
// [{title, xs, ys, relation}]; peers: {by, name, rows: [{name, xs, ys}]}, the same series for
// the other values of a column. now: the current year; it and later years are named as such (null: x is no year).
export function sourceSeriesFacts({ title, xName = "year", xs, ys, year = null, others = [], peers = null, now = null }) {
  const pts = pointsOf(xs, ys);
  if (pts.length < 2) return { text: "", notes: [], tables: {} };
  const periods = seriesPeriods(xs, ys), first = pts[0][0], last = pts.at(-1)[0];
  const step = pts.slice(1).map((p, i) => [pts[i][0], p[0], diffOf(pts[i][1], p[1])]);
  const say = (p) => `${p.direction === "about level" || p.direction === "level" ? "stays about level" : p.direction} from ${sig(p.start)} in ${xnum(p.from)} to ${sig(p.end)} in ${xnum(p.to)}${p.change ? ` (${signed(p.change)})` : ""}`;
  const text = [`${title} ${periods.map(say).join(", then ")}.`], notes = [], tables = {};
  tables.periods = { columns: [`from ${xName}`, `to ${xName}`, "start", "end", "change", "direction"], rows: periods.map((p) => [p.from, p.to, p.start, p.end, p.change, p.direction]), num_rows: periods.length };
  const up = step.reduce((a, s) => (s[2] > a[2] ? s : a)), down = step.reduce((a, s) => (s[2] < a[2] ? s : a));
  notes.push(`Largest moves of ${title} in one step: ${[up[2] > 0 && `${signed(up[2])} from ${xnum(up[0])} to ${xnum(up[1])}`, down[2] < 0 && `${signed(down[2])} from ${xnum(down[0])} to ${xnum(down[1])}`].filter(Boolean).join("; ") || "none"}.`);
  // Said early: a tool result for the language model is cut off at its end.
  const future = now === null ? [] : pts.filter((p) => p[0] > now).map((p) => p[0]), ahead = [];
  if (pts.some((p) => p[0] === now)) ahead.push(`${xnum(now)} (${yearStatus(now, now)})`);
  if (future.length) ahead.push(`${xnum(future[0])}${future.length > 1 ? ` to ${xnum(future.at(-1))}` : ""} (${yearStatus(future[0], now, future.length > 1)})`);
  if (ahead.length) text.push(`${title} has values for ${ahead.join(" and ")}.`);
  // Compare from the year asked for, else from the largest turn, else from the start.
  const turn = periods.length > 1 ? periods.slice(1).reduce((a, p) => (Math.abs(p.change) > Math.abs(a.change) ? p : a)).from : first;
  const from = year !== null && pts.some((p) => p[0] >= year && p[0] < last) ? pts.find((p) => p[0] >= year)[0] : turn;
  const a = pts.find((p) => p[0] === from), b = pts.at(-1);
  if (from !== first) text.push(`After ${xnum(from)} it goes from ${sig(a[1])} to ${sig(b[1])} in ${xnum(b[0])} (${signed(diffOf(a[1], b[1]))}).`);
  const compare = (list, sameUnit) => list.map((o) => ({ ...o, pair: pairOf(pts, pointsOf(o.xs, o.ys), from, last, sameUnit(o)) })).filter((o) => o.pair);
  const dir = (p) => (p.change === 0 ? "does not change" : p.change > 0 ? "rises" : "falls"), way = (p) => (Math.sign(p.change) === Math.sign(p.own) ? "the same direction" : "another direction");
  const unit = unitIn(title);
  const paras = [text.splice(0).join(" ")];
  const sources = compare(others, (o) => (unit && unitIn(o.title) === unit) || !!o.relation);
  if (sources.length) {
    for (const o of sources) {
      const p = o.pair;
      text.push(`${o.title} ${dir(p)} from ${sig(p.start)} in ${xnum(p.from)} to ${sig(p.end)} in ${xnum(p.to)} (${signed(p.change)}), ${way(p)}${p.gap === undefined ? "" : p.most === 0 ? "; the two are equal everywhere" : Math.abs(p.gap) < 0.01 * Math.abs(p.start || 1) ? `; the two are nearly equal, at most ${sig(Math.abs(p.most))} apart (${xnum(p.mostAt)})` : `; ${title} is on average ${sig(Math.abs(p.gap))} ${p.gap >= 0 ? "higher" : "lower"}, and they differ most in ${xnum(p.mostAt)} (${sig(Math.abs(p.most))})`}.`);
      notes.push(`${title} and ${o.title} move the same way in ${p.same} of ${p.steps} steps.${o.relation ? ` ${o.relation}` : ""}`);
    }
    tables.other_series = { columns: ["series", "from", "to", "start", "end", "change", "direction", "same way (steps)", "steps", "mean gap", "largest gap", "largest gap at"],
      rows: sources.map(({ title: t, pair: p }) => [t, p.from, p.to, p.start, p.end, p.change, dir(p), p.same, p.steps, p.gap ?? null, p.most ?? null, p.mostAt ?? null]), num_rows: sources.length };
  }
  if (text.length) paras.push(text.splice(0).join(" "));
  const groups = peers ? compare(peers.rows, () => false) : [];
  if (groups.length) {
    const own = diffOf(a[1], b[1]), sorted = [...groups].sort((x, y) => x.pair.change - y.pair.change), alike = groups.filter((g) => Math.sign(g.pair.change) === Math.sign(own)).length;
    const one = (g) => `${g.name} ${sig(g.pair.start)} to ${sig(g.pair.end)} (${signed(g.pair.change)})`;
    text.push(`The same series for the other values of ${peers.by}, ${xnum(from)} to ${xnum(last)}: ${alike} of ${groups.length} ${alike === 1 ? "goes" : "go"} the same direction as ${peers.name} (${signed(own)}): ${(sorted.length > 8 ? [...sorted.slice(0, 4), ...sorted.slice(-4)] : sorted).map(one).join(", ")}${sorted.length > 8 ? "; the others lie in between" : ""}.`);
    tables.other_groups = { columns: [peers.by, "from", "to", "start", "end", "change"], rows: [[peers.name, from, last, a[1], b[1], own], ...sorted.map((g) => [g.name, g.pair.from, g.pair.to, g.pair.start, g.pair.end, g.pair.change])].slice(0, 13), num_rows: groups.length + 1 };
  }
  if (text.length) paras.push(text.splice(0).join(" "));
  return { text: [...paras, ...text].join("\n\n"), notes, tables };
}

// The same series for the other values of a text column of the table it comes from: the group
// whose values are the charted ones is this series, the others are its peers. null when no
// column splits the table that way.
export function peersOf({ columns, rows }, xName, variable, xs, ys) {
  const xi = columns.indexOf(xName), vi = columns.indexOf(variable), own = new Map(pointsOf(xs, ys));
  if (xi < 0 || vi < 0 || own.size < 2) return null;
  for (let k = 0; k < columns.length; k++) {
    if (k === xi || k === vi || !rows.some((r) => typeof r[k] === "string")) continue;
    const by = new Map();
    let clean = true;
    for (const r of rows) {
      if (r[k] === null || r[k] === "" || r[xi] === null) continue;
      const g = by.get(r[k]) ?? by.set(r[k], new Map()).get(r[k]);
      if (g.has(r[xi])) { clean = false; break; } // more rows per x: this column alone does not tell the series apart
      g.set(r[xi], r[vi]);
    }
    if (!clean || by.size < 2) continue;
    const me = [...by].find(([, g]) => [...own].every(([x, y]) => g.get(x) === y));
    if (me) return { by: columns[k], name: String(me[0]), rows: [...by].filter(([n]) => n !== me[0]).map(([n, g]) => ({ name: String(n), xs: [...g.keys()], ys: [...g.values()] })) };
  }
  return null;
}

// The steps that only read, reshape or select: figures behind them are still those of the
// source. A computed column is one only when its expression passes a column on (no arithmetic).
const RESHAPES = /^(io\..+|data\.(cast|dates|dedupe|distinct|filter|fuzzy_join|head|join|pivot|recode|sample|select|sort|split|stack|text|top_n|unpivot|validate))$/;
export const passesOn = (expr) => !/[-+*/%<>=]|\b(if|and|or|not|in)\b/.test(String(expr ?? "").replace(/"[^"]*"|'[^']*'|`[^`]*`/g, "x").replace(/^\s*-/, "")) && !/\b(round|min|max|abs|sqrt|exp|log|log10|pow|floor|ceil|sum|mean)\s*\(/.test(String(expr ?? ""));
// chain: the steps behind a chart; made: the steps the variable was made by (its origin and what that reads).
export function isSourceData(chain, made, variable) {
  if (!chain.some((s) => s.module.startsWith("io."))) return false;
  return chain.every((s) => RESHAPES.test(s.module) || (s.module === "data.compute" && ((!made.includes(s) && s.params?.name !== variable) || passesOn(s.params?.expr))));
}
