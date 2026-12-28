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
// The data tools of the assistant (owner, 2026-12-27): find_data (what is there) and query_data (one form
// over one table: join, where, group_by, calculate, sort, limit; the app applies them in that order). The
// language model fills in the form, the app reads and calculates and says in words what it did. The
// pipeline, its runs, messages, variants and scenarios are tables too (ws.js appTables).
// A table here: {id, title, columns: [name], rows: [[…]], names: {column: readable name}, about}.
// Pure, no DOM; tested in Node: tests/data-query.test.mjs.
import { rx } from "../locales/index.js";
import { nameList, nameMeant, readAs } from "./name-slips.js";
import { nearNames, tableNamed, rowsNamed, rowNames, bareWords, namedRows, scoredTables } from "./result-lookup.js";

export const COMPARE = ["=", "not", ">", ">=", "<", "<=", "contains", "empty", "not empty"];
export const CALCULATE = ["count", "sum", "mean", "median", "min", "max", "std", "different"];
export const MAX_SHOWN = 40;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isEmpty = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));
const fold = (s) => bareWords(s).join(" ");
const list = (x) => [x ?? []].flat().filter((v) => v !== null && v !== undefined && v !== "");
const quote = (v) => (typeof v === "number" ? String(v) : `“${v}”`);
const fault = (text) => Object.assign(new Error(text), { cause: "ask" }); // what was asked does not fit: no fault in the data

// ------------------------------------------------------------ names
// The table that is meant, or an error with the names that come closest.
export function findTable(tables, name) {
  const titles = Object.fromEntries(tables.map((t) => [t.id, t.title])), id = tableNamed(tables.map((t) => t.id), name, titles);
  if (id) return tables.find((t) => t.id === id);
  const near = nearNames(tables.map((t) => t.id), name);
  throw fault(`there is no table “${name}”. ${near.length ? `Did you mean ${near.join(" or ")}? ` : ""}find_data lists the tables.`);
}
// The column that is meant: its own name, its readable name, or the only one with these words.
export function findColumn(t, name) {
  const want = String(name ?? "").trim().replace(/^["'`“]+|["'`”]+$/g, ""), cols = t.columns, called = (c) => t.names?.[c] ?? "";
  if (cols.includes(want)) return want;
  const only = (f) => { const x = cols.filter(f); return x.length === 1 ? x[0] : null; }, w = fold(want.replace(/_/g, " "));
  const flat = (c) => fold(String(c).replace(/_/g, " "));
  return only((c) => c.toLowerCase() === want.toLowerCase()) ?? only((c) => w && flat(c) === w) ?? only((c) => w && fold(called(c)) === w)
    ?? only((c) => w && fold(called(c).replace(/\([^)]*\)/g, " ")) === w) ?? only((c) => w.length > 2 && ` ${flat(c)} ${fold(called(c))} `.includes(` ${w} `));
}
function column(t, name) {
  const c = findColumn(t, name);
  if (c) return c;
  const near = nearNames([...t.columns, ...Object.values(t.names ?? {}).filter(Boolean)], name);
  throw fault(`${t.id} has no column “${name}”. ${near.length ? `Closest: ${near.join(", ")}. ` : ""}Its columns: ${t.columns.slice(0, 30).join(", ")}${t.columns.length > 30 ? ", …" : ""}.`);
}
// The column that names a row (municipality, country): text, with a different value in most rows. A name goes before a code.
export function labelColumn(t) {
  const of = t.columns.map((c, j) => {
    const v = t.rows.map((r) => r[j]).filter((x) => !isEmpty(x)), text = v.length > 0 && v.every((x) => typeof x === "string"), seen = new Set(v).size;
    return { c, j, text, share: v.length ? seen / t.rows.length : 0, code: v.length > 0 && v.filter((x) => /\d/.test(x)).length > v.length / 2 };
  }).filter((x) => x.text && x.share > 0.5);
  return (of.find((x) => !x.code) ?? of[0])?.c ?? null;
}
// The rows a name stands for. A name can also be a word in another column: Utrecht is a town, and the province of 25 other
// towns. Then the row that is called that goes first (owner, 2026-12-28).
export function rowsCalled(t, name) {
  const rows = t.rows ?? [], hits = rowsNamed({ rows }, name);
  if (hits.length < 2 || typeof name !== "string") return hits;
  const j = t.columns.indexOf(labelColumn({ ...t, rows })), bare = (v) => fold(String(v ?? "").replace(/\([^)]*\)/g, " ")), asked = [fold(name), bare(name)];
  const own = j < 0 ? [] : hits.filter((i) => asked.includes(fold(String(rows[i][j] ?? ""))) || asked.includes(bare(rows[i][j])));
  return own.length ? own : hits;
}

// ------------------------------------------------------------ the form
// "bevolking > 20000" as a text is read too: a small model writes a filter that way.
export function readFilter(f) {
  if (typeof f !== "string") return { column: f?.column, is: IS_WORDS[String(f?.is ?? "=").toLowerCase()] ?? f?.is ?? "=", value: f?.value };
  const m = /^\s*(.+?)\s*(>=|<=|<>|!=|==|=|>|<|\bis not empty\b|\bnot empty\b|\bis empty\b|\bempty\b|\bcontains\b|\bis not\b|\bnot\b|\bis\b)\s*(.*)$/i.exec(f);
  if (!m) throw fault(`the filter “${f}” is not understood: give column, is and value`);
  const raw = m[3].trim().replace(/^["'“]+|["'”]+$/g, "");
  return { column: m[1].replace(/^["'“]+|["'”]+$/g, ""), is: IS_WORDS[m[2].toLowerCase()] ?? m[2].toLowerCase(), value: /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw };
}
// The filters of a form. "a = 1 and b = 2" in one text is two filters.
export const filtersOf = (where) => list(where).flatMap((f) => (typeof f === "string" && f.split(/\s+and\s+/i).every((x) => /[=<>]|\b(?:is|not|empty|contains)\b/i.test(x)) ? f.split(/\s+and\s+/i) : [f])).map(readFilter);
const IS_WORDS = { "==": "=", is: "=", "is not": "not", "!=": "not", "<>": "not", like: "contains", "is empty": "empty", "is not empty": "not empty" };

// How the text a person or a language model gives for a value finds the values of a column: as written,
// without capitals and dots ("Laren (NH)" is Laren (NH.)), else the only value that starts with it or holds its words.
export function valueMeant(values, asked) {
  const all = [...new Set(values.filter((v) => typeof v === "string"))], w = fold(asked);
  if (all.includes(String(asked))) return [String(asked)];
  const same = all.filter((v) => fold(v) === w && w);
  if (same.length) return same;
  const bare = all.filter((v) => fold(v.replace(/\([^)]*\)/g, " ")) === w && w);
  if (bare.length) return bare;
  const inside = all.filter((v) => w.length > 2 && ` ${fold(v)} `.includes(` ${w} `));
  return inside.length === 1 ? inside : [];
}
const AVERAGE = /^(?:the\s+)?\(?\s*(?:select\s+)?(avg|average|mean|median)\s*(?:\(\s*"?([^")]+?)"?\s*\))?(?:\s+from\s+[\w."]+)?\s*\)?$/i;
function keeper(t, f, show) {
  const { is, value } = f, c = column(t, f.column), j = t.columns.indexOf(c), name = c;
  if (!COMPARE.includes(is)) throw fault(`is must be one of ${COMPARE.join(", ")}, not ${quote(is)}`);
  if (is === "empty" || is === "not empty") return { keep: (r) => isEmpty(r[j]) === (is === "empty"), text: `${name} is ${is}`, column: c, empty: is === "empty" };
  if (isEmpty(value)) throw fault(`the filter on ${c} needs a value`);
  const vals = t.rows.map((r) => r[j]).filter((v) => !isEmpty(v)), numeric = vals.length > 0 && vals.every((v) => typeof v === "number");
  if (is === "contains") { const w = fold(value); return { keep: (r) => !isEmpty(r[j]) && fold(r[j]).includes(w), text: `${name} contains ${quote(value)}`, column: c }; }
  if (numeric) {
    // "above average": the average of all rows of the column, also written as (SELECT avg(x) FROM t).
    const avg = AVERAGE.exec(String(value).trim()), of = avg && (!avg[2] || findColumn(t, avg[2]) === c) ? (/^med/i.test(avg[1]) ? "median" : "mean") : null;
    const x = of ? calculate(of, vals) : typeof value === "number" ? value : Number(String(value).trim());
    if (!Number.isFinite(x)) throw fault(`${c} holds numbers, so it cannot be compared with ${quote(value)}`);
    const test = { "=": (v) => v === x, not: (v) => v !== x, ">": (v) => v > x, ">=": (v) => v >= x, "<": (v) => v < x, "<=": (v) => v <= x }[is];
    return { keep: (r) => isNum(r[j]) && test(r[j]), text: `${name} ${is} ${of ? `the ${of} ${show(Number(x.toPrecision(6)))}` : show(x)}`, column: c };
  }
  if (is === "=" || is === "not") {
    // several values at once: ["Laren", "Blaricum"]
    const whole = list(value), parts = whole.length === 1 && !valueMeant(vals, whole[0]).length ? String(whole[0]).split(/\s+or\s+|\s*,\s*/i).filter(Boolean) : whole, asked = parts.length > 1 && parts.every((v) => valueMeant(vals, v).length) ? parts : whole, read = [], hits = asked.map((v) => { const hit = valueMeant(vals, v), near = hit.length ? null : nameMeant(v, nameList(vals))?.name; if (near) read.push({ said: String(v), name: near }); return near ? valueMeant(vals, near) : hit; }), none = asked.filter((_, i) => !hits[i].length);
    if (none.length) { const near = nearNames([...new Set(vals.map(String))], String(none[0])); throw fault(`no row of ${t.id} has ${quote(none[0])} in ${c}. ${near.length ? `Closest: ${near.join(", ")}.` : `It holds, for example, ${[...new Set(vals.map(String))].slice(0, 6).join(", ")}.`}`); }
    const set = new Set(hits.flat());
    return { keep: (r) => (is === "=" ? set.has(r[j]) : !isEmpty(r[j]) && !set.has(r[j])), text: `${name} ${is === "not" ? "is not" : "="} ${[...set].slice(0, 5).join(" or ")}`, column: c, one: is === "=" && set.size === 1, read };
  }
  const x = String(value), cmp = (v) => String(v).localeCompare(x, "en", { numeric: true });
  const test = { ">": (n) => n > 0, ">=": (n) => n >= 0, "<": (n) => n < 0, "<=": (n) => n <= 0 }[is];
  return { keep: (r) => !isEmpty(r[j]) && test(cmp(r[j])), text: `${name} ${is} ${x}`, column: c };
}

// "species = Gentoo" and "species = Adelie": no row is both, so the rows of either are meant.
function eitherOf(t, all) {
  const out = [];
  for (const f of all) {
    const c = f.is === "=" && !isEmpty(f.value) ? findColumn(t, f.column) : null, j = t.columns.indexOf(c), twin = c && t.rows.some((r) => typeof r[j] === "string") ? out.find((x) => x.is === "=" && findColumn(t, x.column) === c) : null;
    if (twin) twin.value = [...new Set([...list(twin.value), ...list(f.value)])]; else out.push({ ...f });
  }
  return out;
}
// One statistic over the values of a column that are there.
export function calculate(what, values) {
  const v = values.filter(isNum), n = v.length, sum = () => v.reduce((a, b) => a + b, 0);
  if (what === "count") return values.filter((x) => !isEmpty(x)).length;
  if (what === "different") return new Set(values.filter((x) => !isEmpty(x))).size;
  if (!n) return null;
  if (what === "sum") return sum();
  if (what === "mean") return sum() / n;
  if (what === "min") return v.reduce((a, b) => (b < a ? b : a));
  if (what === "max") return v.reduce((a, b) => (b > a ? b : a));
  if (what === "median") { const s = [...v].sort((a, b) => a - b); return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
  if (n < 2) return null;
  const m = sum() / n;
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1));
}

// A second table next to the first: every row of the first stays (left join). What is lost or added is said.
export function joinTables(a, b, on) {
  const shared = a.columns.filter((c) => b.columns.includes(c));
  const pick = on ? [column(a, on), column(b, on)] : ((c) => (c ? [c, c] : null))(shared.find((c) => a.rows.length && typeof a.rows[0][a.columns.indexOf(c)] === "string" && new Set(b.rows.map((r) => r[b.columns.indexOf(c)])).size === b.rows.length) ?? shared[0]);
  if (!pick) throw fault(`${a.id} and ${b.id} have no column with the same name to join on; give join_on`);
  const [ka, kb] = [a.columns.indexOf(pick[0]), b.columns.indexOf(pick[1])], key = (v) => (typeof v === "string" ? fold(v) : v), at = new Map();
  for (const r of b.rows) if (!isEmpty(r[kb])) { const k = key(r[kb]); if (!at.has(k)) at.set(k, []); at.get(k).push(r); }
  const more = b.columns.map((c, j) => ({ c, j })).filter((x) => x.j !== kb), called = more.map((x) => (a.columns.includes(x.c) ? `${x.c} (${b.id.replace(/\.data$/, "")})` : x.c));
  const rows = [];
  let none = 0;
  for (const r of a.rows) {
    const hit = isEmpty(r[ka]) ? [] : at.get(key(r[ka])) ?? [];
    if (!hit.length) { none++; rows.push([...r, ...more.map(() => null)]); }
    for (const h of hit) { rows.push([...r, ...more.map((x) => h[x.j])]); if (rows.length > 500000) throw fault(`joining ${a.id} and ${b.id} on ${pick[0]} gives more than 500,000 rows: ${pick[0]} does not name one row in either table`); }
  }
  const notes = [];
  if (none) notes.push(`${none} of ${a.rows.length} rows of ${a.id} have no match in ${b.id}; the columns of ${b.id} are empty there.`);
  if (rows.length > a.rows.length) notes.push(`The join added rows: ${a.rows.length} became ${rows.length}, because ${pick[1]} stands more than once in ${b.id}. A sum or a count of ${a.id} is then too high.`);
  return { table: { id: a.id, title: a.title, columns: [...a.columns, ...called], rows, names: { ...Object.fromEntries(more.map((x, i) => [called[i], b.names?.[x.c]])), ...a.names } }, notes, on: pick[0] };
}

const ORDER = { highest: -1, lowest: 1, descending: -1, ascending: 1, desc: -1, asc: 1 };
const compare = (a, b, way) => (isEmpty(a) ? (isEmpty(b) ? 0 : 1) : isEmpty(b) ? -1 : way * (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "en", { numeric: true })));

// A form as it is meant: a column among the statistics (["max", "amount"], "max(amount)") goes to the columns.
const ALSO = { average: "mean", avg: "mean", stdev: "std", sd: "std", total: "sum", minimum: "min", maximum: "max", number: "count", rows: "count", distinct: "different" };
export function readForm(form = {}) {
  const columns = [...list(form.columns)], calculate = [];
  for (const x of list(form.calculate).map(String)) {
    const [, fn, of] = /^\s*(\p{L}+)\s*\(\s*(.*?)\s*\)\s*$/u.exec(x) ?? [], name = (fn ?? x).trim().toLowerCase(), stat = ALSO[name] ?? name;
    if (!CALCULATE.includes(stat)) { if (list(form.calculate).length > 1 || !columns.length) columns.push(x); else calculate.push(x); continue; }
    calculate.push(stat);
    if (of && of !== "*") columns.push(of);
  }
  // {"columns":["count"],"calculate":["count"]}: the count itself is meant, not a column of that name.
  const counted = calculate.includes("count") ? columns.filter((c) => !/^\s*(?:\*|rows?|count(?:\s*\(.*\))?)\s*$/i.test(String(c))) : columns;
  return { ...form, columns: [...new Set(counted)], calculate: [...new Set(calculate)] };
}

// The columns a form needs of its first table, so that only those are read of a large one; null: all.
export function columnsUsed(t, form) {
  if (form.join || (!list(form.columns).length && !list(form.calculate).length)) return null;
  const names = [...list(form.columns), ...list(form.group_by), ...filtersOf(form.where).map((f) => f.column), form.sort].filter((x) => typeof x === "string").map((n) => findColumn(t, n)).filter(Boolean);
  return [...new Set(names)];
}

// Runs the form on tables that are whole. t: the first table, other: the joined one.
// -> {text, notes, columns, rows (at most limit), total, table}
export function queryTable(t, form = {}, { other = null, show = String } = {}) {
  const notes = [], said = [];
  if (other) { const j = joinTables(t, other, form.join_on); t = j.table; notes.push(...j.notes); said.push(`joined with ${other.id} on ${j.on}`); }
  const all = t.rows.length, filters = eitherOf(t, filtersOf(form.where)).map((f) => keeper(t, f, show));
  for (const x of filters.flatMap((f) => f.read ?? [])) notes.push(readAs(x));
  const at = (c) => t.columns.indexOf(c);
  let rows = filters.length ? t.rows.filter((r) => filters.every((f) => f.keep(r))) : t.rows;
  if (filters.length) said.push(`only ${filters.map((f) => f.text).join(" and ")}`);
  // The percentage is of the rows that have a value there: a town without a figure is neither above nor below.
  const known = t.rows.filter((r) => filters.every((f) => f.empty || !isEmpty(r[at(f.column)]))).length;
  const share = known ? ` (${show(Number((100 * rows.length / known).toPrecision(4)))}%${known < all ? ` of the ${show(known)} with a value in ${[...new Set(filters.map((f) => f.column))].join(" and ")}` : ""})` : "";
  const from = `${t.id}${said.length ? ` (${said.join("; ")})` : ""}: ${filters.length ? `${show(rows.length)} of ${show(all)}` : show(all)} row${(filters.length ? all : rows.length) === 1 ? "" : "s"}${filters.length && rows.length && rows.length < all ? share : ""}`;
  // Where one value is missing: rows without a single figure (a town that no longer exists) are told apart, and come last.
  const gap = filters.find((f) => f.empty), nums = gap ? t.columns.map((c, j) => j).filter((j) => j !== at(gap.column) && t.rows.some((r) => isNum(r[j]))) : [];
  if (nums.length > 1) {
    const bare = (r) => nums.every((j) => isEmpty(r[j])), some = rows.filter((r) => !bare(r)), n = rows.length - some.length, own = labelColumn(t);
    if (n && some.length) { rows = [...some, ...rows.filter(bare)]; notes.push(`${show(n)} of these rows have no figure at all, in no column. Only ${gap.column} is missing in ${show(some.length)}${own ? `: ${some.slice(0, 8).map((r) => r[at(own)]).join(", ")}${some.length > 8 ? ", …" : ""}` : ""}.`); }
  }
  form = readForm(form);
  let stats = form.calculate;
  for (const s of stats) if (!CALCULATE.includes(s)) throw fault(`calculate must be one of ${CALCULATE.join(", ")}, not ${quote(s)}`);
  const groups = [...new Set(list(form.group_by).map((c) => column(t, c)))], own = labelColumn(t);
  let cols = [...new Set(list(form.columns).map((c) => column(t, c)))];
  if (form.sort && !form.order && ORDER[String(form.sort).toLowerCase()] && !findColumn(t, form.sort)) form = { ...form, order: form.sort };
  if (form.sort && ORDER[String(form.sort).toLowerCase()] && !findColumn(t, form.sort)) form = { ...form, sort: null }; // {"sort":"highest"}
  const way = form.order ? ORDER[String(form.order).toLowerCase()] : null;
  if (form.order && !way) throw fault("order is highest or lowest");
  // "Per province the highest value, and of which town": groups, an order and a figure ask for the highest of each group.
  const isFigure = (c) => c && !groups.includes(c) && rows.some((r) => isNum(r[at(c)]));
  if (groups.length && !stats.length && way) { const c = cols.find(isFigure) ?? (form.sort ? [findColumn(t, form.sort)].find(isFigure) : null); if (c) { stats = [way < 0 ? "max" : "min"]; cols = [c]; } }
  // Names and groups beside a figure are no columns to calculate with: the figure is meant.
  if (stats.some((s) => !["count", "different"].includes(s)) && cols.some(isFigure)) cols = cols.filter(isFigure);
  // A short table is shown whole, and so is a series of years: ten of its fourteen would end the story in 2020.
  const whole = rows.length <= 16 || (rows.length <= MAX_SHOWN && t.columns.some((c) => rx("^{when_column}$", "iu").test(c.replace(/_/g, " "))));
  let limit = Math.max(1, Math.min(MAX_SHOWN, Math.round(Number(form.limit)) || (groups.length ? 15 : whole ? MAX_SHOWN : 10)));
  if (!rows.length) return { text: `${from}. No row fits, so there is no figure.`, notes, columns: [], rows: [], total: 0 };
  let columns, out, what;
  if (stats.length || groups.length) {
    const todo = stats.length ? stats : ["count"];
    if (!cols.length && todo.some((s) => s !== "count")) throw fault(`name the column to calculate ${todo.filter((s) => s !== "count").join(" and ")} of (columns)`);
    const texts = cols.filter((c) => !rows.some((r) => isNum(r[at(c)]))), sums = todo.filter((s) => !["count", "different"].includes(s));
    if (sums.length && texts.length) throw fault(`${texts.join(", ")} of ${t.id} holds text, so ${sums.join(" and ")} cannot be calculated; choose count or different, or a column with numbers`);
    const figs = todo.flatMap((s) => (s === "count" && (!cols.length || groups.length) ? [{ s, c: null, name: "rows" }] : cols.map((c) => ({ s, c, name: `${s}_${c}` }))));
    const by = new Map();
    for (const r of rows) { const k = JSON.stringify(groups.map((g) => r[at(g)] ?? null)); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    columns = [...groups, ...figs.map((f) => f.name)];
    if (groups.length && !columns.includes("rows")) columns.push("rows");
    out = [...by.entries()].map(([k, rs]) => [...JSON.parse(k), ...figs.map((f) => (f.c === null ? rs.length : calculate(f.s, rs.map((r) => r[at(f.c)])))), ...(groups.length && !figs.some((f) => f.name === "rows") ? [rs.length] : [])]);
    what = `${figs.map((f) => (f.c === null ? "number of rows" : `${f.s === "std" ? "standard deviation" : f.s === "different" ? "number of different values" : f.s === "count" ? "number of values" : f.s} of ${f.c}`)).join(", ")}${groups.length ? ` per ${groups.join(" and ")}, ${show(out.length)} group${out.length === 1 ? "" : "s"}` : ""}`;
    // The highest or lowest of all rows: in which row it stands, for "which step took longest".
    const one = groups.length && figs.length === 1 && ["max", "min"].includes(figs[0].s) && own && !groups.includes(own) && figs[0].c !== own && by.size < rows.length ? figs[0] : null;
    if (one) { // of every group, too; “limit 1” would leave one of the twelve provinces
      limit = Math.max(limit, 15);
      const each = [...by.values()], n = groups.length;
      if (by.size > 1) notes.push(`Every ${groups.join(" and ")} has its own ${own}: these ${show(by.size)} rows are the answer, not only the first. The person sees them in a table.`);
      columns.splice(n, 0, own);
      out = out.map((x, i) => [...x.slice(0, n), x[n] === null ? null : each[i].filter((r) => r[at(one.c)] === x[n]).map((r) => r[at(own)]).slice(0, 3).join(", "), ...x.slice(n)]);
    }
    if (!groups.length && own) for (const f of figs.filter((x) => ["max", "min"].includes(x.s) && x.c !== own)) {
      const best = out[0][columns.indexOf(f.name)], hit = best === null ? [] : rows.filter((r) => r[at(f.c)] === best).map((r) => r[at(own)]);
      if (figs.length === 1 && hit.length === 1) { columns = [own, ...columns]; out = [[hit[0], ...out[0]]]; } else if (hit.length) notes.push(`${f.name} stands at ${own} = ${hit.slice(0, 5).join(", ")}${hit.length > 5 ? ` and ${hit.length - 5} more` : ""}.`);
    }
    if (!groups.length) for (const c of cols) { const [hi, lo] = ["max", "min"].map((s) => out[0][columns.indexOf(`${s}_${c}`)]); if (isNum(hi) && isNum(lo)) notes.push(`The highest ${c} minus the lowest: ${show(Number((hi - lo).toPrecision(12)))}.`); }
    const gaps = cols.map((c) => [c, rows.filter((r) => isEmpty(r[at(c)])).length]).filter(([, n]) => n);
    if (gaps.length) notes.push(`Empty and not counted: ${gaps.map(([c, n]) => `${n} in ${c}`).join(", ")}.`);
    // the groups in order of the figure, unless a column is named
    const key = form.sort ? sortKey(columns, form.sort, () => { const c = findColumn(t, form.sort); return c && groups.includes(c) ? c : figs.find((f) => f.c === c)?.name ?? null; }) : groups.length && way ? figs[0].name : null;
    if (key) { const j = columns.indexOf(key), w = way ?? (groups.includes(key) ? 1 : -1); out.sort((a, b) => compare(a[j], b[j], w)); what += `, ${orderWords(out, j, w)} ${key} first`; }
    else if (groups.length) out.sort((a, b) => compare(a[0], b[0], 1));
  } else {
    const key = form.sort ? column(t, form.sort) : way && cols.length ? cols.find((c) => rows.some((r) => isNum(r[at(c)]))) ?? cols[0] : null, label = labelColumn(t);
    const w = way ?? (key && rows.some((r) => isNum(r[at(key)])) ? -1 : 1);
    // without columns: the name of the row, what was asked for, then the first others
    const wanted = cols.length ? [...new Set([label, ...cols, key].filter(Boolean))] : [...new Set([label, key, ...filters.map((f) => f.column), ...t.columns].filter(Boolean))].slice(0, rows.length === 1 ? 24 : 8);
    columns = wanted;
    let sorted = key ? [...rows].sort((a, b) => compare(a[at(key)], b[at(key)], w)) : rows;
    // The first rows of a table can be the ones without a figure; read like that the column looks empty. Those come last.
    if (!key && cols.length && !gap) {
      const bare = (r) => cols.filter((c) => c !== label).every((c) => isEmpty(r[at(c)])), n = cols.some((c) => c !== label) ? sorted.filter(bare).length : 0;
      if (n && n < sorted.length) { sorted = [...sorted.filter((r) => !bare(r)), ...sorted.filter(bare)]; notes.push(`${show(sorted.length - n)} rows have a value in ${cols.filter((c) => c !== label).join(" or ")}; the ${show(n)} without one come last.`); }
    }
    out = sorted.map((r) => wanted.map((c) => r[at(c)] ?? null));
    what = `${key ? `${orderWords(sorted, at(key), w)} ${key} first` : "in the order of the table"}`;
    if (!cols.length && wanted.length < t.columns.length) notes.push(`Not shown: ${t.columns.filter((c) => !wanted.includes(c)).slice(0, 20).join(", ")}. Name them in columns.`);
  }
  const total = out.length, shown = out.slice(0, limit), names = columns.filter((c) => t.names?.[c]).map((c) => `${c} = ${t.names[c]}`);
  if (names.length) notes.push(`Names: ${names.join("; ")}.`);
  // The figure on the edge stands in more rows than are shown: "the lowest" is then not one row.
  const text = `${from}. ${what[0].toUpperCase()}${what.slice(1)}.${total > shown.length ? ` The first ${shown.length} of ${show(total)} are shown.` : ""}`;
  return { text, notes, columns, rows: shown, total, label: labelColumn(t) };
}
const orderWords = (rows, j, way) => (rows.some((r) => isNum(r[j])) ? (way < 0 ? "highest" : "lowest") : way < 0 ? "last" : "first");
function sortKey(columns, name, own) {
  const n = String(name).trim().toLowerCase(), hit = columns.find((c) => c.toLowerCase() === n) ?? own() ?? columns.find((c) => c.toLowerCase().endsWith(`_${n}`) || c.toLowerCase().startsWith(`${n}_`)) ?? (n === "count" ? columns.find((c) => c === "rows") : null);
  if (!hit) throw fault(`cannot sort on “${name}”; the result has ${columns.join(", ")}`);
  return hit;
}

// ------------------------------------------------------------ find_data
// What a column holds, in a few words: its readable name, type, range and empty values.
export function columnFacts(t, c) {
  const j = t.columns.indexOf(c), v = t.rows.map((r) => r[j]), full = v.filter((x) => !isEmpty(x)), nums = full.filter(isNum), empty = v.length - full.length;
  const base = { column: c, ...(t.names?.[c] ? { name: t.names[c] } : {}) };
  if (!full.length) return { ...base, type: v.length ? "empty" : "unknown", empty };
  if (nums.length === full.length) return { ...base, type: "number", min: calculate("min", nums), max: calculate("max", nums), empty };
  const seen = [...new Set(full.map(String))];
  return { ...base, type: "text", different: seen.length, examples: seen.slice(0, 3), empty };
}
const factLine = (f, show) => `${f.column}${f.name ? ` = ${f.name}` : ""}: ${f.type === "number" ? `number, ${show(f.min)} to ${show(f.max)}` : f.type === "text" ? `text, ${f.different} different, such as ${f.examples.map((x) => (x.length > 40 ? `${x.slice(0, 39)}…` : x)).join(", ")}` : f.type}${f.empty ? `, ${f.empty} empty` : ""}`;

// One table in full.
export function describeTable(t, { show = String, max = 24 } = {}) {
  const n = t.num_rows ?? t.rows.length, part = t.rows.length < n;
  return { text: `${t.id}${t.title && t.title !== t.id ? ` “${t.title}”` : ""}: ${show(n)} rows, ${t.columns.length} columns.${t.about ? ` ${t.about}` : ""}${part && t.rows.length ? ` Minimum, maximum and empty values are of the first ${show(t.rows.length)} rows.` : ""}`,
    notes: [...t.columns.slice(0, max).map((c) => factLine(columnFacts(t, c), show)), ...(t.columns.length > max ? [`${t.columns.length - max} more columns: ${t.columns.slice(max).join(", ")}`] : [])] };
}
// The tables that fit words, best first (order: ids in that order), with where the words stand in the values.
export function listTables(tables, words, { order = [], max = 6, show = String } = {}) {
  const ids = [...order.filter((id) => tables.some((t) => t.id === id)), ...(order.length || words ? [] : tables.map((t) => t.id))], rows = tables.map((t) => [t, words ? rowNames(t, words) : []]).filter(([, r]) => r.length);
  const w = new Set(bareWords(words).filter((x) => x.length > 2)), inNames = words ? tables.filter((t) => [t.id, t.title, ...t.columns, ...Object.values(t.names ?? {})].some((n) => bareWords(String(n ?? "").replace(/[_.]/g, " ")).some((x) => w.has(x)))).map((t) => t.id) : [];
  const inRows = rows.map(([t]) => t.id), pick = [...new Set([...ids, ...inRows, ...inNames])];
  if (!pick.length) return { text: `No table fits “${words}”. The model has ${tables.length} tables: ${tables.slice(0, 40).map((t) => t.id).join(", ")}${tables.length > 40 ? ", …" : ""}.`, notes: [] };
  const line = (id) => { const t = tables.find((x) => x.id === id), hit = rows.find(([x]) => x.id === id)?.[1]; return `${id}${t.title && t.title !== id ? ` “${t.title}”` : ""}: ${t.num_rows === null ? "" : `${show(t.num_rows ?? t.rows.length)} rows; `}${t.columns.slice(0, 14).join(", ")}${t.columns.length > 14 ? `, … ${t.columns.length - 14} more` : ""}${hit ? `; has the row ${hit.slice(0, 3).join(", ")}` : ""}`; };
  return { text: words ? `${pick.length} table${pick.length === 1 ? "" : "s"} fit “${words}”, best first:` : `${tables.length} tables:`, notes: [...pick.slice(0, max).map(line), ...(pick.length > max ? [`Also: ${pick.slice(max, max + 30).join(", ")}${pick.length > max + 30 ? ", …" : ""}`] : [])] };
}

// The figures or texts a question asks of one row it names ("Welk type is Utrecht?"): the form that reads them, without a
// language model; null when it names no row, more than one, or no column. order: the ids of the tables, best first.
export function namedFigures(q, tables, order = []) {
  const ids = order.length ? order : tables.map((t) => t.id), of = Object.fromEntries(tables.filter((t) => t.rows?.length).map((t) => [t.id, t]));
  const names = Object.keys(namedRows(of, q));
  if (names.length !== 1) return null;
  const said = ` ${bareWords(q).join(" ")} `, inName = new Set(bareWords(names[0]));
  for (const id of ids) {
    const t = of[id], label = t && labelColumn(t);
    if (!label || t.rows.filter((r) => valueMeant([r[t.columns.indexOf(label)]], names[0]).length).length !== 1) continue;
    const cols = t.columns.filter((c) => c !== label && [c, t.names?.[c]].some((n) => { const w = bareWords(String(n ?? "").replace(/_/g, " ").replace(/\([^)]*\)/g, " ")).filter((x) => !inName.has(x)); return w.length > 0 && w.join("").length > 2 && said.includes(` ${w.join(" ")} `); }));
    if (cols.length) return { table: id, columns: cols.slice(0, 4), where: [{ column: label, is: "=", value: names[0] }], text: cols.every((c) => t.rows.every((r) => typeof r[t.columns.indexOf(c)] !== "number")) };
  }
  return null;
}

// ------------------------------------------------------------ query_sql
// One statement that only reads. It runs in a database in memory that holds copies of the tables it names, without files
// or network (data.sql); what is not a question to those tables is refused before it runs.
// -> {kind: "tables" | "describe" | "select", table?, sql, names: [as written after FROM and JOIN]}
const NO_TEXT = /'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g;
const TABLE_AT = /\b(from|join)\s+("[^"]+"(?:\."?[\p{L}\p{N}_]+"?)?|[\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)?)(\s*\()?/giu;
const ROW_MAKERS = /^(?:range|generate_series|unnest)$/i;
// Certainly a statement, not a sentence that begins with such a word ("select the best from these"): when it cannot be run, the person hears why.
export const isStatement = (q) => /^\s*(?:(?:SELECT|WITH)\s[\s\S]*\bFROM\b|DELETE\s+FROM\s|DROP\s+(?:TABLE|VIEW)\s|INSERT\s+INTO\s|UPDATE\s+\S+\s+SET\s|(?:CREATE|ALTER)\s+(?:OR\s+REPLACE\s+)?(?:TEMP\s+)?(?:TABLE|VIEW)\s|COPY\s+[\s\S]*\bTO\b|(?:ATTACH|INSTALL|LOAD|PRAGMA|EXPLAIN)\s+\S)/.test(q)
  || /^\s*(?:select\s+(?:\*|count\s*\(|[\s\S]*\bfrom\s+(?:'|[a-z_]+\s*\())|drop\s+table\s+\S+\s*;?\s*$|delete\s+from\s+\S+\s*(?:;|where\b[\s\S]*[=<>]|$)|insert\s+into\s+\S+[\s\S]*\b(?:values|select)\b|update\s+\S+\s+set\s+\S+\s*=)/i.test(q);
export function readSql(text) {
  const sql = String(text ?? "").trim().replace(/^```(?:sql)?\s*|\s*```$/g, "").trim().replace(/;\s*$/, ""), bare = sql.replace(NO_TEXT, (m) => (m[0] === "'" ? "''" : " "));
  if (!sql) throw fault("sql is empty: write one SELECT");
  if (bare.includes(";")) throw fault("only one statement at a time");
  if (/^show\s+(?:all\s+)?tables$/i.test(bare.trim())) return { kind: "tables", sql, names: [] };
  const one = /^(?:describe|desc|summarize|show)\s+(?:table\s+)?("[^"]+"|[\p{L}_][\p{L}\p{N}_.]*)$/iu.exec(bare.trim());
  if (one) return { kind: "describe", table: one[1].replace(/"/g, ""), sql, names: [] };
  const start = /^\s*\(*\s*(\p{L}+)/u.exec(bare)?.[1]?.toLowerCase() ?? "";
  if (!["select", "with"].includes(start) || /\b(?:insert\s+into|delete\s+from|merge\s+into|update\s+\S+\s+set)\b/i.test(bare)) throw fault("this tool only reads: one SELECT (also WITH … SELECT), SHOW TABLES, DESCRIBE or SUMMARIZE. Nothing was changed");
  const own = new Set([...bare.matchAll(/(?:\bwith\s+(?:recursive\s+)?|,\s*)"?([\p{L}_][\p{L}\p{N}_]*)"?\s*(?:\([^()]*\)\s*)?as\s*(?:(?:not\s+)?materialized\s*)?\(/giu)].map((m) => m[1].toLowerCase())), names = [];
  for (const m of bare.matchAll(TABLE_AT)) {
    if (m[3]) { if (!ROW_MAKERS.test(m[2])) throw fault(`${m[2]}(…) is not a table of this model; files and addresses cannot be read here`); continue; }
    if (/\bextract\s*\(\s*\p{L}+\s*$/iu.test(bare.slice(0, m.index)) || own.has(m[2].toLowerCase())) continue;
    names.push(m[2]);
  }
  if (bare.match(/\b(?:from|join)\s+''/i)) throw fault("files and addresses cannot be read here; name a table of this model");
  return { kind: "select", sql, names: [...new Set(names)] };
}
// The statement with a plain name for every table ("breed.data" becomes breed_data) and the table each name stands for.
export function sqlTables(read, tables) {
  const used = [];
  let sql = read.sql;
  for (const name of read.names) {
    const t = findTable(tables, name.replace(/"/g, "")), alias = name.replace(/"/g, "").replace(/[^\p{L}\p{N}_]+/gu, "_");
    if (!used.some((u) => u.alias.toLowerCase() === alias.toLowerCase())) used.push({ alias, table: t });
    if (name !== alias) sql = sql.split(/('(?:[^']|'')*')/).map((x, i) => (i % 2 ? x : x.split(name).join(alias))).join("");
  }
  if (!used.length) throw fault("the statement names no table; SHOW TABLES gives them");
  if (used.length > 5) throw fault("at most five tables in one statement");
  return { sql, used };
}

// Two columns that a statement joins on (a.code = b.town) of which no value is in both: the join finds nothing, and
// that is said with the columns that do share their values. used: [{alias, table with rows}] -> a text or null.
export function emptyJoin(sql, used) {
  const name = (a) => { const m = new RegExp(`\\b(?:from|join)\\s+"?([\\p{L}\\p{N}_]+)"?\\s+(?:as\\s+)?${a}\\b`, "iu").exec(sql)?.[1] ?? a; return used.find((u) => u.alias.toLowerCase() === m.toLowerCase())?.table; };
  for (const m of sql.matchAll(/([\p{L}_][\p{L}\p{N}_]*)\."?([\p{L}_][\p{L}\p{N}_]*)"?\s*=\s*([\p{L}_][\p{L}\p{N}_]*)\."?([\p{L}_][\p{L}\p{N}_]*)"?/giu)) {
    const a = name(m[1]), b = name(m[3]), x = a && findColumn(a, m[2]), y = b && findColumn(b, m[4]);
    if (!x || !y || a === b) continue;
    const of = (t, c) => new Set(t.rows.map((r) => r[t.columns.indexOf(c)]).filter((v) => !isEmpty(v))), va = of(a, x), vb = of(b, y);
    if ([...va].some((v) => vb.has(v))) continue;
    const same = a.columns.filter((c) => b.columns.includes(c) && [...of(a, c)].some((v) => typeof v === "string" && of(b, c).has(v)));
    return `No value of ${x} in ${a.id} is a value of ${y} in ${b.id}, so this join finds nothing.${same.length ? ` They do share the values of ${same.slice(0, 3).join(", ")}: join on ${same[0]}.` : ""}`;
  }
  return null;
}

// ------------------------------------------------------------ which question is for these tools
// The groups of a column with so many rows, the largest first: [[value, rows]].
export function groupsWith(t, { column, is, than }) {
  const j = colsHere(t).indexOf(column), by = new Map(), fits = { ">": (n) => n > than, ">=": (n) => n >= than, "<": (n) => n < than, "<=": (n) => n <= than }[is];
  for (const r of t.rows) if (!isEmpty(r[j])) by.set(r[j], (by.get(r[j]) ?? 0) + 1);
  return [...by].filter(([, n]) => fits(n)).sort((a, b) => b[1] - a[1]);
}
const colsHere = (t) => t.columns ?? t.schema.map((x) => x.name);
// "How many provinces have more than 30 municipalities?": groups of rows are counted, by the number of their rows. The
// first word is a column whose values come back in many rows, the last one the column that names the rows.
export function countsGroups(q, tables, about = {}) {
  const m = rx("{count_groups}", "iu").exec(q);
  if (!m) return null;
  const words = m[0].split(/\s+/), one = words.pop();
  const is = rx("{at_least}").test(m[0]) ? ">=" : rx("{at_most}").test(m[0]) ? "<=" : rx("{fewer_than}").test(m[0]) ? "<" : ">", than = Number(/\d[\d.,]*/.exec(m[0])[0].replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", "."));
  const same = (c, w) => { const a = bareWords(String(c)).join(" "), b = bareWords(w).join(" "); return a.length > 3 && b.startsWith(a.slice(0, Math.max(4, a.length - 1))) && b.length <= a.length + 3; };
  const hits = Object.entries(tables).map(([id, t]) => {
    if (!(t.rows?.length > 9)) return null;
    const cols = colsHere(t), of = (w) => cols.findIndex((c) => same(c, w)), g = words.map(of).find((i) => i >= 0) ?? -1, n = of(one), rowsOf = n < 0 && [id.replace(/\.data$/, ""), ...bareWords(about[id]?.title ?? "")].some((x) => same(x, one)); // "more than 100 penguins" of the table penguins
    return g >= 0 && (n >= 0 || rowsOf) && g !== n && new Set(t.rows.map((r) => r[g])).size < t.rows.length / 2 && (rowsOf || new Set(t.rows.map((r) => r[n])).size > t.rows.length / 2) ? { id, table: id.replace(/\.data$/, ""), column: cols[g], rows: t.rows.length, is, than } : null;
  }).filter(Boolean);
  return hits.sort((a, b) => b.rows - a.rows)[0] ?? null;
}
// How a statement looks for what a question asks; only the one that fits is shown, another shape leads a model astray.
const SHAPES = [["beside_average", 'A value beside an average: {"sql":"SELECT count(*) FROM t WHERE x > (SELECT avg(x) FROM t)"}'], ["ask_share", 'A percentage: {"sql":"SELECT 100.0 * count(*) FILTER (WHERE x > 5) / count(*) FROM t"}'], ["ask_range", 'A difference: {"sql":"SELECT max(x) - min(x) FROM t"}'], ["top_of_each", 'The highest of every group: {"sql":"SELECT g, arg_max(name, x) AS name, max(x) AS x FROM t GROUP BY g"}']];
// A question about the data or the pipeline: the tools that answer it and, in words for the language model,
// where to look; null for any other question. tables: {id: {columns or schema, rows}}; about: as for
// fittingTables; simulation: its own tools read a variable over time and say why it changes.
export function dataHints(q, { tables = {}, about = {}, labels = {}, simulation = false, app = [], form = null, sources = {} } = {}) {
  if (rx("{follow_too}").test(q) && rx("{about_pipeline}").test(q)) return null; // “And the step mass too” goes on with the change before it and asks for no data
  const named = namedRows(tables, q), at = (n) => { const i = fold(q).indexOf(bareWords(n)[0]); return i < 0 ? Infinity : i; }, names = Object.keys(named).sort((a, b) => at(a) - at(b) || a.localeCompare(b)), why = rx("{why}").test(q);
  if (names.length && (names.length > 1 || why || rx("{outliers}").test(q)) && (why || rx("{deviates}").test(q))) {
    const [a, b] = names, both = names.length > 1 ? named[a].filter((t) => named[b].includes(t)) : named[a];
    if (both.length) return { tools: ["compare_row", "query_data"], text: `The question is about the row${b ? "s" : ""} ${names.slice(0, 2).join(" and ")}: call compare_row with row ${JSON.stringify(a)}${b ? ` and with ${JSON.stringify(b)}` : ""}; it finds the table itself.` };
  }
  if (simulation && !names.length) return null;
  if (!names.length && rx("{outliers}").test(q)) return { tools: ["compare_row", "query_data", "find_data"], text: "The question is about the rows that deviate: call compare_row without row for those." };
  if (rx("{from_where}").test(q) && app.some((t) => t.id === "data_sources")) return { tools: ["query_data", "find_data"], text: 'Where the data comes from stands in the table data_sources: call query_data with {"table":"data_sources","columns":["title","source","licence"]}.' };
  if (rx("{about_pipeline}").test(q) && app.length) return { tools: ["query_data", "find_data"], text: `The question may be about the pipeline itself: these are tables for query_data too: ${app.map((t) => `${t.id} (${t.columns.join(", ")})`).join("; ")}.` };
  if (rx("{log_level}").test(q) && app.some((t) => t.id === "messages")) return { tools: ["query_data", "find_data"], text: 'The log is the table messages (at, level, source, step, message); level is INFO, WARN or ERROR. For the warnings call query_data with {"table":"messages","where":["level = WARN"]}, for the errors with level = ERROR.' };
  if (rx("{which_step}").test(q) && app.some((t) => t.id === "steps")) return { tools: ["query_data", "find_data"], text: `The steps of the pipeline are the table steps (${app.find((t) => t.id === "steps").columns.join(", ")}): query_data on it, sorted on a column (seconds, highest) or with a filter such as "name contains fill".` };
  if (rx("{is_missing}").test(q)) return { tools: ["query_data", "find_data"], text: 'The question is about values that are not there: query_data with the filter "<column> is empty" gives those rows, with calculate count their number.' };
  const best = scoredTables(tables, q, about, labels), top = best[0];
  const pool = { ...tables, ...sources }; // the data of the model too: a row per penguin stands in no result
  const many = countsGroups(q, pool, about);
  if (many) return { tools: ["query_sql", "query_data", "find_data"], text: `The question counts how many ${many.column} have ${many.is} ${many.than} rows in the table ${many.table}: call query_sql with {"sql":"SELECT count(*) AS n FROM (SELECT ${many.column} FROM ${many.table} GROUP BY ${many.column} HAVING count(*) ${many.is} ${many.than})"}.` };
  const shapes = SHAPES.filter(([key]) => rx(`{${key}}`).test(q));
  if (shapes.length || rx("{ask_sql}").test(q)) {
    // The tables with the columns that the question names come first, those with many rows before a table of totals.
    const said = bareWords(q), fits = (id) => colsHere(pool[id]).filter((c) => [c, ...[labels[c] ?? []].flat()].some((n) => { const all = bareWords(String(n).replace(/_/g, " ")), w = all.some((x) => x.length > 2) ? all.filter((x) => x.length > 2) : all; return w.length > 0 && w.every((x) => said.some((y) => y === x || (x.length > 4 && y.startsWith(x)))); })).length;
    const colWords = new Set(Object.values(pool).flatMap((t) => colsHere(t).flatMap((c) => bareWords(String(c).replace(/_/g, " "))))), named = (id) => { const w = id.replace(/\.data$/, "").toLowerCase(); return said.includes(w) && !colWords.has(w); }; // “mass” is a column first
    const ids = Object.keys(pool).filter((id) => pool[id].rows?.length), place = (id) => { const k = best.findIndex((x) => x.id === id); return k < 0 ? 1e6 : k; };
    const some = ids.map((id) => ({ id, n: fits(id), few: pool[id].rows.length < 30 ? 1 : 0, called: named(id) ? 1 : 0 })).sort((a, b) => b.called - a.called || a.few - b.few || b.n - a.n || place(a.id) - place(b.id)).filter((x, i, sorted) => x.called || sorted[0].n < 2 || x.n >= sorted[0].n).filter((x, i, left) => !x.few || !left.some((y) => !y.few)).slice(0, 3); // a table that lacks a column of the question only misleads
    const word = new RegExp(`(?<![\\p{L}\\p{N}])${rx("{calc_per}").source}\\s+([\\p{L}_]{3,})`, "iu").exec(q)?.at(-1), per = word && some[0] ? colsHere(pool[some[0].id]).find((c) => bareWords(c).join(" ") === bareWords(word).join(" ")) : null;
    // a value that the question names, such as a province: in which column it stands
    const kinds = [], first = some[0] ? pool[some[0].id] : null, text = ` ${said.join(" ")} `;
    if (first) colsHere(first).forEach((c, j) => { const v = [...new Set(first.rows.map((x) => x[j]))].filter((x) => typeof x === "string" && x.length > 2); if (v.length > 1 && v.length <= 60 && v.length < first.rows.length / 2) { const hit = v.filter((x) => text.includes(` ${bareWords(x).join(" ")} `)); if (hit.length === 1 && kinds.length < 2 && !kinds.some((x) => x.v === hit[0])) kinds.push({ v: hit[0], c }); } });
    return { tools: /\b(?:sql|query)\b/i.test(q) ? ["query_sql", "find_data"] : ["query_sql", "query_data", "find_data"], text: `One SELECT of query_sql can calculate this. Tables: ${some.map(({ id }) => `${id.replace(/\.data$/, "")} (${colsHere(pool[id]).slice(0, 30).join(", ")})`).join("; ")}.${shapes.map(([, text]) => ` ${text}.`).join("")} Use the real names of the table and the columns.${per ? ` The question asks it per ${per}: put ${per} in the SELECT and GROUP BY ${per}.` : ""}${kinds.length ? ` ${kinds.map((x) => `${quote(x.v)} is a value of the column ${x.c}`).join("; ")}; query_data on ${some[0].id.replace(/\.data$/, "")} with where [${kinds.map((x) => JSON.stringify(`${x.c} = ${x.v}`)).join(", ")}] counts those rows and says their percentage.` : ""}` };
  }
  return names.length || (top && top.score >= 1) ? { tools: ["query_data", "find_data", "compare_row"], text: form ? `The question names a row and what to read of it: query_data ${JSON.stringify({ table: form.table, columns: form.columns, where: form.where.map((f) => `${f.column} ${f.is} ${f.value}`) })}, when that is all it asks.` : "" } : null;
}
