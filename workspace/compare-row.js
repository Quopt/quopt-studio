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
// Why a row is unlike the others (owner, 2026-12-27): per number column how far the row is from the
// mean of all rows, in standard deviations, and its rank; or, with a second row, what the two differ in.
// The app computes, the language model only tells. compare_row in ws.js finds the table.
// Pure, no DOM; tested in Node: tests/compare-row.test.mjs.

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// The columns that measure something: numbers that differ, no row number or code, and no number of a
// group (whole numbers with a few values in many rows). names: only these, as the person asked.
export function measures(t, { names = null, when = () => false, isKey = -1 } = {}) {
  const out = [];
  t.columns.forEach((name, j) => {
    if (j === isKey || (names && !names.includes(name))) return;
    const v = t.rows.map((r) => r[j]).filter(isNum), seen = new Set(v);
    if (v.length < 3 || seen.size < 2 || t.rows.some((r) => r[j] !== null && r[j] !== undefined && r[j] !== "" && typeof r[j] !== "number")) return;
    if (!names) {
      if (when({ name })) return;
      const whole = v.every(Number.isInteger);
      if (whole && t.rows.length >= 30 && seen.size <= 10) return; // a group, a yes or no
      if (whole && seen.size === v.length && v.every((x, i) => !i || x === v[i - 1] + 1)) return; // 1, 2, 3, …: a row number
    }
    const m = mean(v), sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
    if (sd > 1e-12 * Math.max(1, Math.abs(m))) out.push({ name, j, mean: m, sd, n: v.length, values: v });
  });
  return out;
}

// Columns that are called by the code of an office (TOD285, 1050010_5) and have no readable name; a year is no code.
export const mostlyCodes = (columns, names = {}) => { const n = columns.filter((c) => /^[A-Z]{0,4}\d{3,}(?:_\d+)?$/.test(c) && !/^(?:1[5-9]|2[01])\d\d$/.test(c) && !names[c]).length; return n > columns.length / 2; };
// A table with a row per name and period (country, year): only the rows of one period can be compared.
// {table, period} with the period of the row asked for: the given one, else the last.
export function onePeriod(t, rows, when, period = null) {
  const j = t.columns.findIndex((name) => when({ name }));
  if (j < 0 || rows.length < 2) return { table: t, rows, period: null };
  const mine = rows.map((i) => t.rows[i][j]).filter((x) => x !== null && x !== undefined);
  const at = period !== null ? mine.find((x) => String(x) === String(period)) : mine.reduce((a, b) => (b > a ? b : a), mine[0]);
  if (at === undefined) return { table: t, rows: [], period };
  const keep = t.rows.map((r, i) => i).filter((i) => t.rows[i][j] === at);
  return { table: { ...t, rows: keep.map((i) => t.rows[i]) }, rows: keep.map((i, k) => (rows.includes(i) ? k : -1)).filter((k) => k >= 0), period: at, column: t.columns[j] };
}

// One row against all rows, or against row b. Largest difference first.
export function compareRows(t, a, b = null, o = {}) {
  const cols = measures(t, o), of = (i, c) => t.rows[i][c.j];
  const rows = cols.filter((c) => isNum(of(a, c)) && (b === null || isNum(of(b, c)))).map((c) => {
    const x = of(a, c), base = b === null ? c.mean : of(b, c);
    return { column: c.name, value: x, base, sds: (x - base) / c.sd, rank: 1 + c.values.filter((v) => v > x).length, low: 1 + c.values.filter((v) => v < x).length, n: c.n };
  }).sort((p, q) => Math.abs(q.sds) - Math.abs(p.sds));
  const total = rows.reduce((s, r) => s + r.sds ** 2, 0);
  return { rows: rows.map((r) => ({ ...r, share: total ? (100 * r.sds ** 2) / total : 0 })), empty: cols.filter((c) => !isNum(of(a, c))).map((c) => c.name) };
}

// How far every row is from the mean over all number columns together (the root of the mean square of
// its distances in standard deviations), furthest first. Rows with fewer than half of the columns are left out.
export function mostUnlike(t, n = 5, o = {}) {
  const cols = measures(t, o);
  return t.rows.map((r, i) => {
    const z = cols.filter((c) => isNum(r[c.j])).map((c) => ({ column: c.name, sds: (r[c.j] - c.mean) / c.sd, value: r[c.j] }));
    return { i, far: z.length && z.length >= cols.length / 2 ? Math.sqrt(z.reduce((s, x) => s + x.sds ** 2, 0) / z.length) : -1, top: z.sort((p, q) => Math.abs(q.sds) - Math.abs(p.sds)).slice(0, 3) };
  }).filter((x) => x.far >= 0).sort((p, q) => q.far - p.far).slice(0, n);
}

// The words. show(number) -> text; called(column) -> its readable name.
const one = (x) => String(Math.round(Math.abs(x) * 10) / 10);
const side = (s) => `${one(s)} standard deviations ${s < 0 ? "below" : "above"}`;
const place = (r) => (r.rank === 1 ? `the highest of ${r.n}` : r.low === 1 ? `the lowest of ${r.n}` : r.rank <= r.n / 2 ? `number ${r.rank} of ${r.n} from the top` : `number ${r.low} of ${r.n} from the bottom`);
export function compareText({ rows, empty }, { a, b = null, table, n, period = null, show, called = (c) => c, max = 6, overall = null }) {
  const top = rows.slice(0, max), rest = rows.slice(max), at = period !== null ? ` (${period})` : "";
  const head = b === null ? `${a} against all ${n} rows of ${table}${at}, largest deviation first:` : `${a} against ${b} in ${table}${at}, largest difference first:`;
  const line = (r) => (b === null ? `${called(r.column)}: ${show(r.value)}, the mean is ${show(r.base)}; ${side(r.sds)} the mean, ${place(r)}`
    : `${called(r.column)}: ${a} ${show(r.value)}, ${b} ${show(r.base)}; ${a} is ${show(Math.abs(r.value - r.base))} ${r.sds < 0 ? "lower" : "higher"} (${one(r.sds)} standard deviations)`);
  return [head, ...top.map((r) => `- ${line(r)}`), ...(rest.length ? [`Smaller ${b === null ? "deviations" : "differences"}: ${rest.map((r) => called(r.column)).join(", ")}.`] : []), ...(empty.length ? [`No value: ${empty.map(called).join(", ")}.`] : []),
    ...(overall ? [`All ${rows.length} columns together: ${overall.place === 1 ? `${a} is furthest from the mean of all rows` : `${a} is number ${overall.place} of ${overall.of} furthest from the mean`}.`] : []),
    "This shows in what the row differs, not what caused it."].join("\n");
}
export function unlikeText(list, { table, n, label, period = null, show, called = (c) => c }) {
  return [`The rows of ${table}${period !== null ? ` (${period})` : ""} furthest from the mean of all ${n} rows, over all number columns together, furthest first:`,
    ...list.map((x) => `- ${label(x.i)}: ${x.top.filter((y, i) => !i || Math.abs(y.sds) >= 1).map((y) => `${called(y.column)} ${show(y.value)} (${side(y.sds)} the mean)`).join(", ")}`),
    "This shows in what the rows differ, not what caused it."].join("\n");
}
