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
// The number check (owner, 2026-12-24: the assistant never shows a wrong number). Every number in
// a text of a language model is traced to where it comes from: a table of the data or a result, a
// text the app wrote or a tool gave, a source on the internet, the question itself, or a sum the
// text makes with two such numbers, which is calculated again here. A number that cannot be traced
// is not shown. The same check for every language model and every route (assistant.js, agent.js).
//
// What it cannot see: whether a number that does occur answers the question that was asked. Only
// when a sentence names one row of a table (a country, a year) and its number stands in other rows
// alone, the number counts as misplaced.
// Pure, no DOM; tested in Node: tests/number-check.test.mjs.
import { rx, PACKS } from "../locales/index.js";

const fold = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
const wordsOf = (s) => fold(s).replace(/_/g, " ").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const has = (key, s) => rx(`(?<![\\p{L}\\p{N}]){${key}}(?![\\p{L}\\p{N}])`, "iu").test(s);

// ------------------------------------------------------------ numbers in a text
const SCALES = [["num_thousand", 1e3], ["num_million", 1e6], ["num_billion", 1e9], ["num_trillion", 1e12]];
const URLS = /https?:\/\/[^\s<>"“”]+|\b(?:doi:\s*)?10\.\d{4,9}\/\S+/giu;
const blank = (s) => " ".repeat(s.length);
// Month names by language, for "3 March 2024": number of the month by its name.
let months = null;
function monthNames() {
  if (months) return months;
  months = new Map();
  for (const lang of ["en", "nl"]) for (const style of ["long", "short"]) for (let m = 0; m < 12; m++) {
    months.set(fold(new Intl.DateTimeFormat(lang, { month: style, timeZone: "UTC" }).format(Date.UTC(2024, m, 15))).replace(/\.$/, ""), m + 1);
  }
  return months;
}
const pad = (n) => String(n).padStart(2, "0");
// Numbers written in words from eleven on ("twenty-five"): below that they are too
// often no figure ("one of the two charts").
let spelled = null;
function numberWords() {
  if (spelled) return spelled;
  spelled = new Map();
  for (const { words: w } of PACKS) {
    w.num_teens.forEach((x, i) => spelled.set(fold(x), 11 + i));
    w.num_tens.forEach((x, i) => {
      spelled.set(fold(x), 20 + 10 * i);
      w.num_units.forEach((u, k) => { for (const y of w.num_tens_unit) spelled.set(fold(y.replace("{ten}", x).replace("{unit}", u)), 21 + 10 * i + k); });
    });
  }
  return spelled;
}

// The ways a written number can be read: "1.234" is 1234 in Dutch and 1.234 in English.
function readings(tok) {
  const s = tok.replace(/[\u00a0\u202f '’]/g, ""), out = new Map();
  const add = (t) => { if (/^\d+(?:\.\d+)?$/.test(t)) out.set(t, { v: Number(t), dec: (t.split(".")[1] ?? "").length }); };
  const dots = (s.match(/\./g) ?? []).length, commas = (s.match(/,/g) ?? []).length;
  const group = (sep) => new RegExp(`^\\d{1,3}(?:\\${sep}\\d{3})+(?:[.,]\\d+)?$`).test(s);
  if (!dots && !commas) add(s);
  if (dots && commas) { if (s.lastIndexOf(".") > s.lastIndexOf(",")) add(s.replace(/,/g, "")); else add(s.replace(/\./g, "").replace(",", ".")); }
  if (commas && !dots) { if (group(",")) add(s.replace(/,/g, "")); if (commas === 1) add(s.replace(",", ".")); }
  if (dots && !commas) { if (group(".")) add(s.replace(/\./g, "")); if (dots === 1) add(s); }
  return [...out.values()];
}

// Every number of a text: [{raw, at, end, reads: [{v, dec}], sign, percent, scale, year, about, date?, time?}].
export function numbersIn(text) {
  let t = String(text ?? "").replace(URLS, blank).replace(/\u2212/g, "-");
  const out = [], cut = (at, end) => { t = t.slice(0, at) + blank(t.slice(at, end)) + t.slice(end); };
  // dates and times first: their parts are no numbers of their own
  const take = (re, read) => { for (const m of [...t.matchAll(re)]) { const x = read(m); if (x) { out.push({ raw: m[0].trim(), at: m.index, end: m.index + m[0].length, reads: [], ...x }); cut(m.index, m.index + m[0].length); } } };
  take(/(?<![\p{L}\p{N}.-])(\d{4})-(\d\d)(?:-(\d\d))?(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?Z?)?(?![\p{L}\p{N}]|-\d)/gu, (m) => (Number(m[2]) >= 1 && Number(m[2]) <= 12 ? { date: `${m[1]}-${m[2]}${m[3] ? `-${m[3]}` : ""}` } : null));
  take(/(?<![\p{L}\p{N}.-])(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?![\p{L}\p{N}])/gu, (m) => ({ date: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, or: `${m[3]}-${pad(m[1])}-${pad(m[2])}` }));
  take(/(?<![\p{L}\p{N}])(\d{1,2})(?:st|nd|rd|th|e)?\s+(?:of\s+)?(\p{L}{3,9})\.?(?:\s+(\d{4}))?(?![\p{L}\p{N}])/gu, (m) => { const k = monthNames().get(fold(m[2])); return k && Number(m[1]) <= 31 ? { date: `${m[3] ?? ""}-${pad(k)}-${pad(m[1])}` } : null; });
  take(/(?<![\p{L}\p{N}])(\p{L}{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?(?![\p{L}\p{N}]|[.,]\d)/gu, (m) => { const k = monthNames().get(fold(m[1])); return k && Number(m[2]) <= 31 && Number(m[2]) >= 1 ? { date: `${m[3] ?? ""}-${pad(k)}-${pad(m[2])}` } : null; });
  take(/(?<![\p{L}\p{N}:])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?![\p{L}\p{N}:])/gu, (m) => ({ time: m[0] }));
  for (const m of t.matchAll(/(?<![\p{L}\p{N}_]|\d[.,])(\d{1,3}(?:[\u00a0\u202f'’ ]\d{3})+(?:[.,]\d+)?(?![\d])|\d[\d.,]*\d|\d)(?:[eE]([+-]?\d{1,3})(?![\p{L}\p{N}])|\s?[x×]\s?10\^?(-?\d{1,3})(?!\d))?/gu)) {
    // "[1]", "1. " and "2) " at the start of a line number a list
    const lead = t.slice(0, m.index), after = t.slice(m.index + m[0].length);
    if (/(?:^|\n)\s*[([]?$/.test(lead) && /^\d{1,2}$/.test(m[1]) && /^[.)\]](?:\s|$)/.test(after)) continue;
    const plain = /^\d{1,3}(?: \d{3})+/.test(m[1]); // "12 345" may also be two numbers
    const say = /^\s?(%|‰)/.exec(after)?.[1] ?? "", next = after.slice(0, 24), scale = SCALES.find(([k]) => rx(`^[ \\u00a0-]?{${k}}(?![\\p{L}\\p{N}])`, "iu").test(next))?.[1] ?? 1;
    const exp = Number(m[2] ?? m[3] ?? 0), before = t.slice(Math.max(0, m.index - 24), m.index);
    const x = { at: m.index, end: m.index + m[0].length, sign: /(?:^|[\s(\[“"'=:~≈<>≤≥])[-–]$/u.test(before) ? -1 : 1,
      percent: !!say || rx("^[ \\u00a0-]?{num_percent}(?![\\p{L}\\p{N}])", "iu").test(next), scale: scale * 10 ** exp, about: rx("{num_about}[ \\u00a0]*[-–€$£]?$", "iu").test(before) || /[~≈±]\s?$/.test(before),
      rank: rx("(?<![\\p{L}\\p{N}]){num_rank}\\s+$", "iu").test(before) || /^(?:st|nd|rd|th|e|de|ste)(?![\p{L}\p{N}])/u.test(after) };
    const put = (raw, at, reads, more = {}) => out.push({ ...x, raw, at, end: at + raw.length, reads, year: scale === 1 && !exp && !x.percent && /^(?:1[5-9]|2[0-4])\d\d$/.test(raw), ...more });
    if (plain) put(m[1], m.index, readings(m[1]), { parts: m[1].split(" ") }); else put(m[0], m.index, readings(m[1]));
  }
  // in words: "twenty-five", "honderd"; "twelve" only with nothing of a name around it
  for (const m of t.matchAll(/(?<![\p{L}\p{N}-])\p{L}+(?:-\p{L}+)?(?![\p{L}\p{N}])/gu)) {
    const v = numberWords().get(fold(m[0]));
    if (v === undefined) continue;
    const next = t.slice(m.index + m[0].length, m.index + m[0].length + 24), scale = SCALES.find(([k]) => rx(`^[ -]{${k}}(?![\\p{L}\\p{N}])`, "iu").test(next))?.[1] ?? 1, before = t.slice(Math.max(0, m.index - 24), m.index);
    out.push({ raw: m[0], at: m.index, end: m.index + m[0].length, reads: [{ v, dec: 0 }], sign: 1, percent: rx("^[ -]?{num_percent}(?![\\p{L}\\p{N}])", "iu").test(next), scale, year: false, about: rx("{num_about}[ ]*$", "iu").test(before) });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ------------------------------------------------------------ what is known
const colNames = (t) => (t.schema ?? t.columns ?? []).map((c) => (typeof c === "string" ? c : c.name));
// tables: {key: {schema or columns, rows, num_rows}} the language model could read; texts: what the app or
// a tool said; question: the person's words; numbers: loose ones (a filter of the pipeline).
// The tables in what a tool said, as toolText (context-budget.js) writes them: a number in one belongs to its row,
// also when the language model asked for it itself (S gave the 123 of Gentoo to the island Torgersen, 2026-12-25).
// -> {rest: the text without them, tables}
export function tablesIn(text) {
  const lines = String(text ?? "").split("\n"), rest = [], tables = {};
  for (let i = 0; i < lines.length; i++) {
    const head = /^Table (.+) \((\d+) rows(?:; [^)]*)?\):$/.exec(lines[i]), columns = lines[i + 1]?.split(" | ") ?? [];
    if (!head || columns.length < 2) { rest.push(lines[i]); continue; }
    const rows = [];
    let j = i + 2;
    for (; j < lines.length; j++) { const r = lines[j].split(" | "); if (r.length !== columns.length) break; rows.push(r.map((v) => (v === "" ? null : /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v) ? Number(v) : v))); }
    if (!rows.length) { rest.push(lines[i]); continue; }
    tables[head[1]] = { columns, rows, num_rows: Number(head[2]), told: true };
    rest.push(head[0].replace(/^Table (.+) \(/, "$1 ("));
    i = j - 1;
  }
  return { rest: rest.join("\n"), tables };
}
export function knownFacts({ tables = {}, texts = [], question = "", numbers = [] } = {}) {
  const values = [], dates = new Set(), times = new Set(), names = new Set();
  const date = (d) => { dates.add(d); const [y, m, x] = d.split("-"); if (y) { values.push({ v: Number(y), from: "date" }); if (m) dates.add(`${y}-${m}`); } if (m && x) dates.add(`-${m}-${x}`); };
  const say = (text, from) => {
    for (const n of numbersIn(text)) {
      if (n.date) { date(n.date); if (n.or) date(n.or); } else if (n.time) times.add(n.time);
      else for (const r of [...n.reads, ...(n.parts ?? []).flatMap(readings)]) { values.push({ v: n.sign * r.v * n.scale, from, percent: n.percent }); if (n.scale !== 1) values.push({ v: n.sign * r.v, from, percent: n.percent }); }
    }
    for (const m of String(text).matchAll(/[\p{L}_]*\d[\p{L}\d_]*/gu)) if (/\p{L}/u.test(m[0])) names.add(fold(m[0]));
  };
  const list = Object.entries(tables).map(([key, t]) => ({ key, cols: colNames(t), rows: t.rows ?? [], n: t.num_rows ?? t.rows?.length ?? 0, told: !!t.told }));
  for (const [k, t] of list.entries()) {
    say([t.key, ...t.cols].join(" ; "), "text");
    values.push({ v: t.n, from: "count" }, { v: t.rows.length, from: "count" }, { v: t.cols.length, from: "count" });
    t.cols.forEach((_, j) => { if (t.rows.some((r) => typeof r[j] === "string")) values.push({ v: new Set(t.rows.map((r) => r[j]).filter((x) => x !== null && x !== "")).size, from: "count" }); });
    t.rows.forEach((r, i) => r.forEach((v, j) => {
      if (typeof v === "number" && Number.isFinite(v)) values.push({ v, from: "cell", table: k, row: i, col: j });
      else if (typeof v === "string" && /\d/.test(v)) { const w = values.length; say(v, "cell"); for (let q = w; q < values.length; q++) Object.assign(values[q], { table: k, row: i, col: j }); }
    }));
  }
  for (const s of texts) if (s) say(s, "text");
  say(question, "question");
  for (const v of numbers) if (Number.isFinite(v)) values.push({ v, from: "text" });
  // numbers that stand in thousands or millions, by the words around them
  const all = [question, ...texts, ...list.flatMap((t) => [t.key, ...t.cols])].join(" "), inUnits = [/(?<!\d)1[.,\s]?000(?!\d)/.test(all) || /[\p{L}\d]_k(?![\p{L}\d_])|(?<![\p{L}\d])k\s?[€$£]|[€$£]\s?k(?![\p{L}\d])/iu.test(all) /* mean_income_k, “Mean income (k€)” */ || has("num_thousand", all) ? 1e3 : 0, has("num_million", all) ? 1e6 : 0].filter(Boolean);
  return { values, dates, times, names, tables: list, inUnits, urls: urlsIn([question, ...texts]), question };
}

// ------------------------------------------------------------ one number
// How far a value may be off: half of the last digit that is written. "about 1,200" and round
// numbers from a thousand on may stand for a value close by.
function room(x, dec, n) {
  const half = 0.5 * 10 ** -dec, zeros = dec || n.year ? 0 : /0*$/.exec(String(Math.round(x)))[0].length;
  let tol = half;
  if (zeros && x) tol = Math.max(half, Math.min(0.5 * 10 ** zeros, x * (n.about ? 0.05 : x >= 1000 ? 0.005 : 0)));
  else if (n.about && n.year && x % 10 === 0) tol = 5;
  return tol * (1 + 1e-9) + Math.abs(x) * 1e-12;
}
function hits(n, facts, falls) {
  const out = [];
  for (const { v: raw, dec } of n.reads) {
    const x = raw * n.scale, tol = room(raw, dec, n) * n.scale;
    for (const f of facts.values) {
      const whole = Number.isInteger(f.v), near = (a, t) => Math.abs(a - n.sign * x) <= t || (n.sign > 0 && a < 0 && falls && Math.abs(-a - x) <= t);
      // a whole number stands for itself, unless it was rounded on purpose
      const ok = near(f.v, whole && !dec && n.scale === 1 && tol < 1 ? 1e-9 * Math.max(1, Math.abs(f.v)) : tol)
        || (n.percent && !f.percent && Math.abs(f.v) <= 10 && (!whole || f.v === 1) && near(f.v * 100, tol))
        || (n.scale > 1 && facts.inUnits.some((u) => u <= n.scale && near(f.v * u, tol)));
      if (ok) out.push(f);
    }
  }
  return out;
}
// A sum the sentence makes itself: the difference, total, ratio, share or change of two numbers in it
// that are known. It is calculated again here; the one that was changed from is the base.
function derived(n, others, falls) {
  if (!n.reads.length) return false;
  const vals = others.filter((o) => o.found.length && o.n.reads.length).map((o) => ({ v: o.found[0].v, year: o.n.year }));
  if (vals.length < 2 || vals.length > 8) return false;
  for (const { v: raw, dec } of n.reads) {
    const x = raw * n.scale, tol = room(raw, dec, n) * n.scale, eq = (y) => Number.isFinite(y) && Math.abs(Math.abs(y) - x) <= tol;
    for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) {
      const a = vals[i], b = vals[j], hi = Math.max(a.v, b.v), lo = Math.min(a.v, b.v);
      if (a.v === b.v || a.year !== b.year) continue;
      if (a.year) { if (!n.percent && eq(hi - lo)) return true; continue; }
      if (n.percent ? eq((100 * (hi - lo)) / Math.abs(falls ? hi : lo)) || eq((100 * lo) / hi) || eq(100 * (hi - lo)) || eq(hi - lo) : eq(hi - lo) || eq(hi + lo) || (lo > 0 && x > 1 && eq(hi / lo))) return true;
    }
  }
  return false;
}

// ------------------------------------------------------------ a text
const NO_END = /(?:\b(?:ca|approx|e\.g|i\.e|bijv|nr|no|st|dr|vs|incl|excl|max|min|avg|gem|resp|fig|ca\.|o\.a|d\.w\.z|t\.o\.v)|\b\p{L})\.$/iu;
// The sentences of a text, with the white space that follows them, so that they join to the same text.
export function sentencesOf(text) {
  const out = [];
  let cur = "";
  const pieces = String(text ?? "").split(/(?<=[.!?][”"')\]]?\s+)|(?<=\n)/u);
  for (const [i, p] of pieces.entries()) {
    cur += p;
    // “Laren (NH.) met 886”: what goes on in small letters or a number after a bracket is the same sentence
    if (/\n\s*$/.test(p) || (!(/[.!?][)\]]\s*$/.test(p) && /^[\p{Ll}\d]/u.test(pieces[i + 1] ?? "")) && /[.!?][”"')\]]?\s*$/u.test(p) && !NO_END.test(cur.trim()) && !/(?:^|\n)\s*\d{1,2}[.)]\s*$/.test(cur))) { out.push(cur); cur = ""; }
  }
  if (cur) out.push(cur);
  return out;
}
// The one row a sentence speaks of, per column of a table: a name, or a year of its first column.
function rowsNamed(sentence, nums, t) {
  const w = ` ${wordsOf(sentence).join(" ")} `, out = [];
  t.cols.forEach((c, j) => {
    const vals = [...new Set(t.rows.map((r) => r[j]).filter((v) => v !== null && v !== undefined && v !== ""))];
    if (vals.length < 2) return;
    let named = null;
    if (vals.every((v) => typeof v === "string")) named = vals.filter((v) => wordsOf(v).length && String(v).length > 2 && w.includes(` ${wordsOf(v).join(" ")} `));
    else if (vals.every((v) => Number.isInteger(v)) && (j === 0 || rx("^{when_column}$", "iu").test(fold(c))) && vals.length === new Set(vals).size && vals.every((v) => v >= 1500 && v < 2500)) named = vals.filter((v) => nums.some((n) => n.year && n.reads[0]?.v === v));
    if (named?.length === 1) out.push({ col: j, value: named[0] });
  });
  return out;
}

// "In Noord-Holland 925, then Rozendaal in Gelderland with 747": the sentence names several rows by one column, and
// this row is one of them. Another column that names only one of those rows is no reason to refuse the others.
function severalRows(sentence, t, row) {
  const w = ` ${wordsOf(sentence).join(" ")} `, said = (v) => typeof v === "string" && v.length > 2 && wordsOf(v).length > 0 && w.includes(` ${wordsOf(v).join(" ")} `);
  return t.cols.some((_, j) => said(t.rows[row][j]) && new Set(t.rows.map((r) => r[j])).size === t.rows.length && t.rows.filter((r) => said(r[j])).length > 1);
}
// "Torgersen has the most penguins, 123": the sentence names a row of one table, and the number stands in another table,
// at a row with a name (Gentoo) that neither the sentence nor the question has.
function elsewhere(f, sentence, facts) {
  const t = facts.tables[f.table], says = ` ${wordsOf(`${sentence} ${facts.question}`).join(" ")} `, isName = (v) => typeof v === "string" && /\p{L}/u.test(v);
  const key = t.cols.findIndex((_, j) => j !== f.col && t.rows.length > 1 && t.rows.every((r) => isName(r[j])) && new Set(t.rows.map((r) => r[j])).size === t.rows.length);
  if (key < 0 || says.includes(` ${wordsOf(t.rows[f.row][key]).join(" ")} `)) return null;
  for (const o of facts.tables) if (o !== t) { const r = rowsNamed(sentence, [], o).find((x) => isName(x.value) && !t.rows.some((y) => y.includes(x.value))); if (r) return r; }
  return null;
}
// "Which island has the most penguins?" and "Dream has the most, 124": a sentence that says so of one row of a whole
// table, while no number it gives of that row is the highest (or lowest) of its column.
function notTheMost(sentence, nums, seen, facts) {
  if (!rx("^(?:{ask_lead}[ ,]*)*{calc_which}(?![\\p{L}\\d])", "iu").test(facts.question.trim()) || !has("calc_most", facts.question) || !has("calc_most", sentence) || has("calc_than", sentence)) return null;
  const up = has("stat_max", sentence) || has("rank_high", sentence), down = has("stat_min", sentence) || has("rank_low", sentence);
  let hit = null;
  for (const x of seen) for (const f of x.found) {
    if (f.from !== "cell") return null;
    const t = facts.tables[f.table], named = rowsNamed(sentence, nums, t).filter((r) => typeof r.value === "string" && t.rows.filter((y) => y[r.col] === r.value).length === 1), col = t.rows.map((r) => r[f.col]);
    const of = named.some((r) => t.rows[f.row][r.col] === r.value);
    if (t.rows.length < 2 || t.rows.length !== t.n || !col.every((v) => typeof v === "number") || (!of && !severalRows(sentence, t, f.row))) continue;
    const max = Math.max(...col), min = Math.min(...col);
    if ((!down || up) && f.v === max) return null;
    if ((!up || down) && f.v === min) return null;
    if (of) hit ??= { raw: x.n.raw, row: String(named[0].value) };
  }
  return hit;
}

// -> {numbers, bad: [as written], misplaced: [{raw, row}], sentences: [{text, bad: [..]}]}
export function traceNumbers(text, facts) {
  const sentences = sentencesOf(text).map((s) => ({ text: s, bad: [] })), misplaced = [];
  let total = 0, before = [];
  for (const s of sentences) {
    const falls = has("num_falls", s.text), nums = numbersIn(s.text), seen = nums.map((n) => ({ n, found: [] }));
    for (const x of seen) {
      const { n } = x;
      total++;
      if (n.date) { x.ok = facts.dates.has(n.date) || (n.or && facts.dates.has(n.or)); continue; }
      if (n.time) { x.ok = facts.times.has(n.time); continue; }
      x.found = hits(n, facts, falls);
      x.ok = x.found.length > 0 || (n.rank && n.reads[0]?.v <= 10);
      // "3D" and "12 345" as two numbers
      if (!x.ok) { const m = /^\p{L}+/u.exec(s.text.slice(n.end)); x.ok = !!m && facts.names.has(fold(n.raw + m[0])); }
      if (!x.ok && n.parts) x.ok = n.parts.every((p) => hits({ ...n, reads: readings(p), scale: 1 }, facts, falls).length);
    }
    for (const x of seen) if (!x.ok && !x.n.date && !x.n.time) x.ok = derived(x.n, [...before, ...seen.filter((y) => y !== x)], falls);
    for (const x of seen) {
      if (!x.ok) { s.bad.push(x.n.raw); continue; }
      if (!x.found.length || x.found.some((f) => f.from !== "cell") || has("num_compare", s.text)) continue;
      // it stands in tables only: in the row the sentence speaks of?
      const wrong = (f) => rowsNamed(s.text, nums, facts.tables[f.table]).find((r) => r.col !== f.col && facts.tables[f.table].rows[f.row][r.col] !== r.value && !(facts.tables[f.table].told && typeof r.value === "number")); // a tool gives a few moments of a run: "since 2000 it grew to 7.9"
      const off = x.found.map((f) => (severalRows(s.text, facts.tables[f.table], f.row) ? null : wrong(f)) ?? elsewhere(f, s.text, facts));
      if (off.every(Boolean)) { s.bad.push(x.n.raw); misplaced.push({ raw: x.n.raw, row: String(off[0].value) }); }
    }
    const not = notTheMost(s.text, nums, seen, facts);
    if (not) { s.bad.push(not.raw); misplaced.push(not); }
    before = seen.filter((x) => x.ok).slice(-4);
  }
  return { numbers: total, bad: [...new Set(sentences.flatMap((s) => s.bad))], misplaced, sentences };
}
// The text without the sentences whose number is not known.
export function onlyKnown(text, facts) {
  const r = traceNumbers(text, facts), kept = r.sentences.filter((s) => !s.bad.length).map((s) => s.text).join("").trim();
  return { text: r.bad.length ? kept : String(text ?? "").trim(), bad: r.bad, misplaced: r.misplaced, numbers: r.numbers };
}

// ------------------------------------------------------------ links
const cleanUrl = (u) => { let s = String(u).replace(/[.,;:!?)\]}>”"'*]+$/u, ""); try { s = decodeURI(s); } catch { /* as it is */ } return s.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\/$/, ""); };
// Links the app did not get from a source are taken out; "[text](link)" keeps its text.
export function onlyLinks(text, urls) {
  const known = new Set([...urls].map(cleanUrl)), removed = [];
  const ok = (u) => { if (known.has(cleanUrl(u))) return true; removed.push(u); return false; };
  const out = String(text ?? "").replace(/\[([^\]]*)\]\((https?:\/\/[^\s)]+(?:\([^\s)]*\)[^\s)]*)?)\)/g, (m, label, u) => (ok(u) ? m : label))
    .replace(/(?<!\]\()(?:https?:\/\/|www\.)[^\s<>"“”]+/gi, (u) => (ok(u) ? u : /[.,;:!?)]+$/.exec(u)?.[0] ?? ""));
  return { text: removed.length ? out.replace(/\(\s*\)/g, "").replace(/[ \t]{2,}/g, " ").replace(/\s+([.,;!?])/g, "$1").trim() : out, removed };
}
export const urlsIn = (texts) => [...texts].flatMap((t) => String(t).match(/https?:\/\/[^\s<>"“”]+/g) ?? []);

// ------------------------------------------------------------ what a language model gives a tool
// Numbers a calculation or a text for the model may not make up: they come from the question or
// from what a tool said. Settings of a step are no figures and are not checked here.
const TEXTS = ["text", "title", "note", "question", "answer", "description", "label", "value"];
export function madeUp(tool, args, { changes = false, facts }) {
  const bad = [], one = (v) => { if (typeof v === "number" && Number.isFinite(v) && traceNumbers(String(v), facts).bad.length) bad.push(String(v)); };
  if (tool === "compute") { one(args.a); one(args.b); }
  if (tool === "calculate_once" || tool === "query_data") for (const f of [args.where ?? []].flat()) { const v = f?.value; if (typeof v === "number") one(v); else if (typeof v === "string" && /^-?[\d.,]+$/.test(v.trim())) bad.push(...traceNumbers(v, facts).bad); }
  if (tool === "add_table_data") { if (!rx("{num_example}", "iu").test(`${args.name ?? ""} ${args.title ?? ""}`)) bad.push(...traceNumbers(String(args.text ?? "").replace(/[,;\t]/g, "\n"), facts).bad); } else if (changes) {
    for (const k of TEXTS) if (typeof args?.[k] === "string" && /\p{L}/u.test(args[k])) bad.push(...traceNumbers(args[k].replace(/\{\{[^{}]*\}\}/g, " "), facts).bad);
  }
  return [...new Set(bad)];
}

// ------------------------------------------------------------ an answer that lost a sentence
// The page, every export and the tools say that a sentence was left out and why. What was in it is
// kept nowhere: a stored cell goes into the notebook, its exports and the model file, and what a tool
// reads there counts as known.
export const LEFT_OUT = "A sentence was left out here: a number in it is not in the data or a result.";
// Whether to say so with this answer: not when it warns about its numbers itself (cells of before the check).
export const saysLeftOut = (a) => !!a?.before && !a.bad?.length && !!(a.left_out?.count ?? a.left_out?.length);
// A cell to keep: how many numbers were left out and why, not which.
export function cellToKeep(c) {
  const left = c?.answer?.left_out;
  if (!left || (!Array.isArray(left) && Object.keys(left).every((k) => k === "count" || k === "why"))) return c;
  const { left_out, ...answer } = c.answer, count = Array.isArray(left) ? left.length : Number(left.count) || 0;
  return { ...c, answer: count ? { ...answer, left_out: { count, why: LEFT_OUT } } : answer };
}
// A line of the log for a language model: without the numbers that the check refused. The person
// still sees them in the log.
export const REFUSED = ["numbers not in the facts", "left out with their sentence", "told that these numbers are not in the results"];
export const logWithoutRefused = (msg) => String(msg ?? "").replace(new RegExp(`(${REFUSED.join("|")}): [^;]*`, "g"), "$1");
