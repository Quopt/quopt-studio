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
//
// "Calculate the standard deviation of the price per region": one or more statistics of a
// column, asked in words, that the app calculates once without changing the model (owner,
// 2026-12-24). No language model is used. Every word of the question must have a place
// (a statistic, a column, a group, the table, or a word without meaning here); when one is
// left over the question asks for more than this, and it goes the way it always went.
import { rx, words as phrases } from "../locales/index.js";

export const STATS = ["mean", "median", "std", "variance", "sum", "min", "max"]; // what stats.aggregate gives; the variance is the square of std
const E = "(?![\\p{L}\\p{N}])", B = "(?<![\\p{L}\\p{N}])";
const split = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const stem = (w) => (w.length > 4 ? w.replace(/(?:en|es|s|e|n)$/, "") : w.replace(/s$/, ""));
const same = (a, b) => a === b || (a.length > 2 && b.length > 2 && stem(a) === stem(b));

// Is this a question for statistics at all? Cheap; the words are looked at in calculation().
export const asksStatistic = (q) => [...STATS, "range"].some((k) => rx(`${B}{stat_${k}}${E}`, "iu").test(String(q ?? "")));
export const asksToCalculate = (q) => rx(`^(?:{ask_lead}[ ,]*)*{calc_word}${E}`, "iu").test(String(q ?? "").trim());

// sources: [{id, title, columns: [{name, number}], more: other names of the table}]
// last: {source, columns} of the calculation before this one ("and the median?").
// -> {source, columns, stats, group} | {ask: "column", stats, source} | {none: why}
export function calculation(text, sources, last = null) {
  const q = String(text ?? "").trim();
  if (!asksStatistic(q)) return { none: "no statistic is named" };
  if (/[?!.]\s+\S/u.test(q.replace(/\b(?:st|std|gem|avg)\./gi, "x"))) return { none: "more than one sentence" };
  // the names of columns first: a column named "total" is no statistic
  let rest = ` ${q.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[_]/g, " ").replace(/[^\p{L}\p{N}.]+/gu, " ").replace(/\.(?=\s|$)/g, " ").replace(/\s+/g, " ")} `;
  const best = [];
  for (const s of sources) {
    const r = inSource(rest, s, last?.source === s.id ? last : null);
    if (r) best.push(r);
  }
  // no column named and numbers in more than one table: ask, do not choose
  if (best.length > 1 && best.every((r) => !r.named)) return { ask: "column", source: null, stats: best[0].stats, group: null, choices: [...new Set(best.flatMap((r) => r.choices ?? r.columns))] };
  const full = best.filter((r) => r.columns?.length && (r.named || best.every((x) => !x.named)));
  const top = Math.max(...full.map((r) => r.score)), pick = full.filter((r) => r.score === top);
  if (pick.length === 1) { const { named, ...r } = pick[0]; return r; }
  if (pick.length > 1) return { none: `the column stands in more than one table (${pick.map((r) => r.source).join(", ")})` };
  if (best.length === 1 && best[0].ask) { const { named, ...r } = best[0]; return r; }
  return { none: "not every word of the question has a place" };
}

function inSource(rest, s, last) {
  let score = 0, group = null;
  const cols = s.columns.map((c) => ({ ...c, parts: split(c.name.replace(/_/g, " ")) }));
  const cut = (re, by = " ") => { const m = rest.match(re); if (m) rest = rest.replace(re, by); return m; };
  // Word by word: a column name of several words ("rent per month"), "per" with a column (the
  // group), a column name of one word; the other words stay.
  const found = [], w = split(rest), free = [], number = cols.filter((c) => c.number), PER = rx("^{calc_per}$", "iu");
  const take = (hit) => { if (!found.includes(hit.col.name)) found.push(hit.col.name); score += hit.n + (hit.exact ? 2 : 1); free.push("|"); };
  for (let i = 0; i < w.length;) {
    const hit = longest(w, number, i);
    if (hit?.n > 1) { take(hit); i += hit.n; continue; }
    const n = [2, 1].find((k) => PER.test(w.slice(i, i + k).join(" ")) && longest(w, cols, i + k));
    if (n && !group) { const g = longest(w, cols, i + n); group = g.col.name; score += g.exact ? 2 : 1; free.push("|"); i += n + g.n; continue; }
    if (hit && !(isStat(w[i]) && !hit.whole)) { take(hit); i += 1; continue; }
    free.push(w[i++]);
  }
  if (found.includes(group)) return null;
  rest = ` ${free.join(" ")} `;
  const stats = [];
  for (const k of [...STATS, "range"]) { const at = rest.search(rx(`${B}{stat_${k}}${E}`, "iu")); if (at >= 0) { stats.push([at, k]); while (cut(rx(`${B}{stat_${k}}${E}`, "iu"))); } }
  if (!stats.length) return null;
  // what is left must mean nothing here, or name the table
  const named = [...split(s.id.replace(/_/g, " ")), ...split(s.title)], filler = rx(`^{calc_filler}$`, "iu");
  const left = split(rest).filter((x) => x.length > 1 && !filler.test(x));
  const inTable = (x) => named.some((n) => same(n, x));
  let over = left;
  // part of a column's name, when one column only has that word: "the price" for unit_price
  if (!found.length && over.length) {
    const has = (x, o) => x.parts.some((p) => same(p, o)), c = number.filter((x) => x.name !== group && over.some((o) => has(x, o)) && over.every((o) => has(x, o) || inTable(o)));
    if (c.length === 1) { found.push(c[0].name); over = over.filter((o) => !has(c[0], o)); score += 1; }
    else if (c.length > 1) return null;
  }
  if (over.some(inTable)) score += 1;
  over = over.filter((x) => !inTable(x));
  if (over.length) return null;
  const list = stats.sort((a, b) => a[0] - b[0]).flatMap(([, k]) => (k === "range" ? ["min", "max"] : [k])).filter((k, i, a) => a.indexOf(k) === i);
  if (found.length) return { source: s.id, columns: found, stats: list, group, score, named: true };
  if (last) return { source: s.id, columns: last.columns, stats: list, group: group ?? last.group ?? null, score: score + 0.5, named: true };
  const open = number.filter((c) => c.name !== group);
  if (open.length === 1) return { source: s.id, columns: [open[0].name], stats: list, group, score };
  return open.length ? { ask: "column", source: s.id, stats: list, group, choices: open.map((c) => c.name), score } : null;
}
const isStat = (w) => STATS.some((k) => rx(`^{stat_${k}}$`, "iu").test(w));
// The column whose name starts at place i, all its words in order: the longest one.
function longest(w, cols, i) {
  let best = null;
  for (const c of cols) {
    const n = c.parts.length;
    if (!n || i + n > w.length) continue;
    const exact = c.parts.every((p, k) => p === w[i + k]);
    if (!exact && !c.parts.every((p, k) => same(p, w[i + k]))) continue;
    if (!best || n > best.n || (n === best.n && exact && !best.exact)) best = { col: c, n, exact, whole: n === 1 && exact };
  }
  return best;
}
export const knowsStatWords = () => STATS.every((k) => phrases(`stat_${k}`).length);

// The settings of the step stats.aggregate that calculates it.
const FN = { variance: "std", different: "count_distinct" }; // the variance is the square of std
export const figureColumn = (k, column) => (k === "count" ? "rows" : `${FN[k] ?? k}_${column}`);
export function aggregateParams({ columns, stats, group }) {
  if (!columns.length) return { ...(group ? { group_by: [group] } : {}), aggregates: [{ fn: "count", name: "rows" }] };
  const fns = [...new Set(stats.map((k) => FN[k] ?? k))];
  return { ...(group ? { group_by: [group] } : {}), aggregates: columns.flatMap((column) => [...fns.map((fn) => ({ fn, column })), { fn: "count", column }, { fn: "missing", column }]) };
}
// The figures by name, from the table of that step: [{group, column, stats: {mean: …}, count, missing}].
export function figuresOf({ columns, stats, group }, table) {
  const names = (table.schema ?? table.columns).map((c) => (typeof c === "string" ? c : c.name)), at = (row, n) => row[names.indexOf(n)];
  if (!columns.length) return table.rows.map((row) => ({ ...(group ? { group: at(row, group) } : {}), column: null, stats: { count: at(row, "rows") }, count: at(row, "rows"), missing: 0 }));
  return table.rows.flatMap((row) => columns.map((column) => ({
    ...(group ? { group: at(row, group) } : {}), column,
    stats: Object.fromEntries(stats.map((k) => { const v = at(row, figureColumn(k, column)); return [k, k === "variance" && typeof v === "number" ? v * v : v ?? null]; })),
    count: at(row, `count_${column}`), missing: at(row, `missing_${column}`),
  })));
}
