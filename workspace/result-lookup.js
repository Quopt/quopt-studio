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
// Finding a figure in the result tables of the last run by name: a row ("Gentoo", 2025,
// "last") and a column (its name or its label). The language model names what a person
// names, not the step and the output, so both are searched over all tables (read_result,
// and read_variable and read_series when the name is no variable of a simulation).
// Pure, no DOM; tested in Node: tests/result-lookup.test.mjs.

// Words without the dot at the end of an abbreviation: “Laren (NH.)” is asked for as “Laren (NH)”.
export const bareWords = (s) => words(s).map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean);
const words = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}.]+/u).filter(Boolean);
const same = (a, b) => a.length > 0 && a.join(" ") === b.join(" ");
const within = (a, b) => a.length > 0 && a.every((w) => b.includes(w));
const colsOf = (t) => (t.schema ?? t.columns ?? []).map((c) => (typeof c === "string" ? c : c.name));
export const columnsOf = colsOf;
const HIDDEN = /\.(labels|structure)$/; // names and links of a chart or a model, no figures

// How well a name fits: 3 the same, 2 the same without its unit "[persons]" or "(x 1 000)", 1 all its words are in there.
function fits(asked, ...names) {
  const a = words(asked), bare = (s) => words(String(s).replace(/\[[^\]]*\]|\([^)]*\)/g, " "));
  let best = 0;
  for (const n of names) if (n) best = Math.max(best, same(a, words(n)) ? 3 : same(bare(asked), bare(n)) ? 2 : within(a, words(n)) ? 1 : 0);
  return best;
}

// The labels of columns: what the charts call them ({step}.labels) and the titles of the variables.
export function labelsOf(tables, titles = {}) {
  const out = {};
  const add = (k, v) => { if (v && String(v) !== k) (out[k] ??= new Set()).add(String(v)); };
  for (const [k, v] of Object.entries(titles)) add(k, v);
  for (const [k, t] of Object.entries(tables ?? {})) if (k.endsWith(".labels")) for (const r of t.rows ?? []) add(String(r[0]), r[1]);
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}

// One line per result table: what there is to read. At most `max` tables of `maxCols` columns.
// question: the tables that fit it come first (fittingTables); titles: what those are, by table.
export function resultCard(tables, { max = 8, maxCols = 8, question = "", about = {} } = {}) {
  const all = Object.keys(tables ?? {}).filter((k) => !HIDDEN.test(k) && colsOf(tables[k]).length);
  if (!all.length) return "";
  const fit = question && all.length > max ? fittingTables(tables, question, about).filter((k) => all.includes(k)) : [], keys = [...fit, ...all.filter((k) => !fit.includes(k))];
  // Rows in order of time (0, 10, 20): from where to where, so that a number of rows is not taken for a time.
  const span = (k) => { const x = tables[k].rows.map((r) => r[0]); return x.length > 2 && x.length === (tables[k].num_rows ?? x.length) && x.every((v, i) => typeof v === "number" && (!i || v > x[i - 1])) ? `, ${colsOf(tables[k])[0]} ${x[0]} to ${x.at(-1)}` : ""; };
  const line = (k) => { const c = colsOf(tables[k]), n = tables[k].num_rows ?? tables[k].rows.length, title = fit.includes(k) && about[k]?.title ? ` “${about[k].title}”` : ""; return `${k}${title} (${n} row${n === 1 ? "" : "s"}${span(k)}: ${c.slice(0, maxCols).join(", ")}${c.length > maxCols ? `, … ${c.length - maxCols} more columns, found by name` : ""})`; };
  return `Result tables of the last run, for read_result${fit.length ? ", those that fit the question first" : ""}: ${keys.slice(0, max).map(line).join("; ")}${keys.length > max ? `; … ${keys.length - max} more` : ""}.`;
}

// The names in the text columns of a table, for a question that names one; kept per table.
const NAMES = new WeakMap();
function namesOf(t) {
  if (NAMES.has(t)) return NAMES.get(t);
  const out = new Map(), cols = colsOf(t);
  cols.forEach((_, j) => {
    const v = new Set(t.rows.map((r) => r[j]).filter((x) => typeof x === "string" && x.length > 2 && x.length <= 60 && /\p{L}/u.test(x)));
    // A column of names, a different one in most rows: “yes” and “Rome” of a kind column name no row.
    if (v.size > 2 && v.size > t.rows.length / 2) for (const x of v) {
      const full = bareWords(x).join(" "), short = bareWords(x.replace(/\([^)]*\)/g, " ")).join(" ");
      if (full) out.set(full, x);
      if (short && short !== full) out.set(short, out.has(short) ? null : x); // “Laren” is Laren (NH.) while there is one
    }
  });
  NAMES.set(t, out);
  return out;
}
// The names of rows in one table that a text holds. capital: only where the text has the capital of the name.
export function rowNames(t, text, capital = false) {
  const said = String(text ?? ""), q = ` ${bareWords(said).join(" ")} `;
  return [...namesOf(t)].filter(([w, x]) => x && q.includes(` ${w} `) && (!capital || /^\P{Lu}/u.test(x) || said.includes(x.split(/[\s(]/)[0]))).map(([, x]) => x).filter((x, i, all) => all.indexOf(x) === i);
}
// The row names a question holds: {name: [tables]}. Written with a capital there as in the table; without
// any, a name of five letters or more also counts in small letters.
export function namedRows(tables, question) {
  const strict = rowsIn(tables, question, 0);
  return Object.keys(strict).length ? strict : rowsIn(tables, question, 5);
}
function rowsIn(tables, question, small) {
  const said = String(question ?? ""), q = ` ${bareWords(said).join(" ")} `, out = {};
  for (const [key, t] of Object.entries(tables ?? {})) {
    if (HIDDEN.test(key)) continue;
    const hits = [...namesOf(t)].filter(([w, x]) => x && q.includes(` ${w} `) && (/^\P{Lu}/u.test(x) || said.includes(x.split(/[\s(]/)[0]) || (small && w.length >= small)));
    for (const [w, x] of hits) if (!hits.some(([v]) => v !== w && v.length > w.length && ` ${v} `.includes(` ${w} `))) (out[x] ??= []).includes(key) || out[x].push(key);
  }
  return out;
}

// The tables that fit a question, best first: its words in the title, the columns or what the notebook
// says with the figures of the table (a word that few tables have counts for more), a row it names, and
// the tables that a fitting one was made from. about: {table: {title, text, from: [tables]}}.
export function scoredTables(tables, question, about = {}, labels = {}) {
  const keys = Object.keys(tables ?? {}).filter((k) => !HIDDEN.test(k)), stem = (w) => (w.length > 5 ? w.slice(0, Math.max(5, Math.ceil(w.length * 0.75))) : w);
  const asked = [...new Set(bareWords(question).filter((w) => w.length > 2).map(stem))];
  const docs = Object.fromEntries(keys.map((k) => { const a = about[k] ?? {}, c = colsOf(tables[k]); const set = (x) => new Set(bareWords(String(x).replace(/_/g, " ")).map(stem)); return [k, { name: set([k.replace(/\./g, " "), a.title ?? "", ...c, ...c.flatMap((x) => labels[x] ?? [])].join(" ")), text: set(a.text ?? "") }]; }));
  const has = (k, w) => (docs[k].name.has(w) ? 1 : docs[k].text.has(w) ? 0.8 : 0), rare = Object.fromEntries(asked.map((w) => [w, Math.log(1 + keys.length / (1 + keys.filter((k) => has(k, w)).length))]));
  const named = new Set(Object.values(namedRows(tables, question)).flat());
  const own = Object.fromEntries(keys.map((k) => [k, asked.reduce((s, w) => s + has(k, w) * rare[w], 0) + (named.has(k) ? 1.5 : 0)]));
  const score = Object.fromEntries(keys.map((k) => [k, own[k] + Math.max(0, ...keys.filter((x) => (about[x]?.from ?? []).includes(k)).map((x) => own[x] / 2))]));
  return keys.map((k, i) => ({ id: k, i, score: score[k] })).filter((x) => x.score > 0.5).sort((a, b) => b.score - a.score || a.i - b.i);
}
export const fittingTables = (...args) => scoredTables(...args).map((x) => x.id);

// The table a name means: “breed.data”, “breed” (the only or the main result of that step) or its title.
export function tableNamed(ids, name, titles = {}) {
  const n = String(name ?? "").trim().toLowerCase();
  if (!n) return null;
  const by = (f) => ids.filter(f);
  return by((id) => id.toLowerCase() === n)[0] ?? by((id) => id.toLowerCase() === `${n}.data`)[0] ?? ((x) => (x.length === 1 ? x[0] : null))(by((id) => id.toLowerCase().startsWith(`${n}.`)))
    ?? ((x) => (x.length === 1 ? x[0] : null))(by((id) => String(titles[id] ?? "").trim().toLowerCase() === n));
}
// The names closest to one that is not there, for an error that helps.
export function nearNames(all, name, max = 4) {
  const n = String(name ?? "").toLowerCase(), pairs = (s) => { const x = ` ${s.toLowerCase()} `; return new Set([...x].map((c, i) => x.slice(i, i + 2)).slice(0, -1)); }, a = pairs(n);
  const letters = (s) => [...s.toLowerCase()].sort().join(""); // Larne is Laren
  return [...new Set(all)].map((x) => { const b = pairs(x), bare = x.replace(/\([^)]*\)/g, "").trim(); return { x, s: letters(bare) === letters(n) ? 0.99 : (2 * [...a].filter((p) => b.has(p)).length) / (a.size + b.size) }; }).filter((x) => x.s >= 0.4).sort((p, q) => q.s - p.s).slice(0, max).map((x) => x.x);
}

export function rowsNamed(t, row) {
  const n = t.rows.length, r = words(row).join(" ");
  if (/^(the )?(last|end|final|latest)( (row|period|value|year|of the run))?$/.test(r)) return n ? [n - 1] : [];
  if (/^(the )?(first|start|begin)( (row|period|value|year|of the run))?$/.test(r)) return n ? [0] : [];
  const num = typeof row === "number" ? row : /^-?\d+(\.\d+)?$/.test(String(row).trim()) ? Number(row) : null;
  let best = 0, hits = [];
  t.rows.forEach((x, i) => {
    let s = 0;
    x.forEach((v, j) => {
      if (num !== null) { if (Number(v) === num && v !== null && v !== "" && (typeof v === "string" || j === 0 || Number.isInteger(num))) s = Math.max(s, j === 0 ? 3 : typeof v === "string" ? 2 : 1); }
      else if (typeof v === "string") s = Math.max(s, fits(row, v));
    });
    if (s > best) { best = s; hits = [i]; } else if (s && s === best) hits.push(i);
  });
  return hits;
}

const isEmpty = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));
const folded = (s) => bareWords(s).join(" ");
// The column that names a row (municipality, country): text, with a different value in most rows. A name goes before a code.
export function labelColumn(t) {
  const of = colsOf(t).map((c, j) => {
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
  const j = colsOf(t).indexOf(labelColumn({ ...t, rows })), bare = (v) => folded(String(v ?? "").replace(/\([^)]*\)/g, " ")), asked = [folded(name), bare(name)];
  const own = j < 0 ? [] : hits.filter((i) => asked.includes(folded(String(rows[i][j] ?? ""))) || asked.includes(bare(rows[i][j])));
  return own.length ? own : hits;
}

// The row a question names, for a call that left the row out: “How much did customer BEST3
// spend?” names BEST3. Only a name in the text columns of the table counts, as whole words;
// null when there is none or more than one.
export function rowInQuestion(t, question) {
  const q = ` ${bareWords(question).join(" ")} `, named = new Set();
  for (const r of t.rows) for (const v of r) if (typeof v === "string" && bareWords(v).length && q.includes(` ${bareWords(v).join(" ")} `)) named.add(v);
  const longest = [...named].filter((a) => ![...named].some((b) => b !== a && within(words(a), words(b))));
  return longest.length === 1 ? longest[0] : null;
}

// {step, output, row, column} -> {key, table, col, rows, partial} of the best table, or null.
export function findResult(tables, { step = null, output = null, row = null, column = null } = {}, labels = {}) {
  let best = null;
  for (const [key, t] of Object.entries(tables ?? {})) {
    const [s, ...o] = key.split(".");
    if (HIDDEN.test(key) || (step && s !== step) || (output && o.join(".") !== output)) continue;
    const cols = colsOf(t);
    let col = -1, cs = 0;
    if (column !== null) { cols.forEach((c, j) => { const f = fits(column, c, ...(labels[c] ?? [])); if (f > cs) { cs = f; col = j; } }); if (!cs) continue; }
    const rows = row === null ? null : rowsCalled(t, row);
    if (rows && !rows.length) continue;
    const score = cs * 10 + (rows ? (rows.length === 1 ? 2 : 1) : 0);
    if (!best || score > best.score) best = { key, table: t, col, rows, score, partial: (t.num_rows ?? t.rows.length) > t.rows.length };
  }
  return best;
}

// Why a row was not found: the name of a column was given as the row, or the table has other
// rows. Names what can be asked, or "" when nothing is close.
export function rowHint(tables, { step = null, output = null, row = null, column = null } = {}, labels = {}, max = 12) {
  if (row === null) return "";
  const inside = (ask) => findResult(tables, { step, output, ...ask }, labels) ?? findResult(tables, ask, labels);
  const names = (t, j) => { const v = [...new Set(t.rows.map((r) => r[j]).filter((x) => x !== null).map(String))]; return `${v.slice(0, max).join(", ")}${v.length > max ? `, … ${v.length - max} more` : ""}`; };
  const hit = column !== null ? inside({ column }) : null;
  const t = hit?.table ?? (typeof row === "string" ? inside({ column: row })?.table : null), key = hit?.key ?? (t && inside({ column: row }).key);
  if (!t) return "";
  const cols = colsOf(t), j = cols.findIndex((c) => fits(row, c, ...(labels[c] ?? [])) >= 2);
  if (j >= 0 && j !== hit?.col) return `“${row}” is a column of ${key}, not a row. Give one of its values as row: ${names(t, j)}.`;
  const k = cols.findIndex((c, i) => i !== hit?.col);
  return k < 0 ? "" : `${key} has the rows (${cols[k]}): ${names(t, k)}.`;
}

// The found figure as a fact block: a sentence with the value first, then the rows.
export function lookUp(tables, ask, { labels = {}, titles = {}, show = String, value = (x) => x, limit = 10, question = "" } = {}) {
  const lab = { ...labelsOf(tables, titles), ...labels };
  let hit = findResult(tables, ask, lab);
  if (!hit) return null;
  const name = (ask.row ?? null) === null && question ? rowInQuestion(hit.table, question) : null;
  if (name !== null) { ask = { ...ask, row: name }; hit = { ...hit, rows: rowsCalled(hit.table, name) }; }
  const { key, table: t, col, partial } = hit, cols = colsOf(t), n = t.num_rows ?? t.rows.length;
  const called = (j) => { const l = (lab[cols[j]] ?? [])[0]; return l ? `${l} (${cols[j]})` : cols[j]; };
  const keyCol = cols.findIndex((c, j) => j !== col && (j === 0 || t.rows.every((r) => typeof r[j] === "string")));
  const at = (i) => (keyCol < 0 ? `row ${i + 1}` : `${cols[keyCol]} ${show(t.rows[i][keyCol])}`);
  const wide = cols.map((_, j) => j).filter((j) => col < 0 || j === col || j === keyCol || t.rows.every((r) => typeof r[j] === "string")).slice(0, 12);
  if (col >= 0 && !wide.includes(col)) wide[wide.length - 1] = col;
  const block = (idx) => ({ [key]: { columns: wide.map((j) => cols[j]), rows: idx.map((i) => wide.map((j) => value(t.rows[i][j]))), num_rows: idx.length } });
  const cut = partial ? [`Only the first ${show(t.rows.length)} of ${show(n)} rows were kept, so the last row and the extremes are of those.`] : [];
  if (hit.rows) {
    const idx = hit.rows.slice(0, limit), one = hit.rows.length === 1, i = hit.rows[0];
    const text = one ? (col >= 0 ? `${called(col)} is ${show(t.rows[i][col])} at ${at(i)}, in result ${key}.` : `Result ${key}, ${at(i)}: ${wide.filter((j) => j !== keyCol).map((j) => `${cols[j]} ${show(t.rows[i][j])}`).join(", ")}.`)
      : `${show(hit.rows.length)} of ${show(n)} rows of result ${key} hold “${ask.row}”${hit.rows.length > idx.length ? `; the first ${idx.length} are shown` : ""}.`;
    return { text, notes: cut, tables: one ? {} : block(idx) };
  }
  const nums = t.rows.map((r, i) => [i, r[col]]).filter(([, v]) => typeof v === "number" && Number.isFinite(v));
  const last = t.rows.length - 1;
  if (!nums.length) return { text: `${called(col)} in result ${key} has ${show(n)} rows.`, notes: cut, tables: block(t.rows.slice(0, limit).map((_, i) => i)) };
  const lo = nums.reduce((a, b) => (b[1] < a[1] ? b : a)), hi = nums.reduce((a, b) => (b[1] > a[1] ? b : a));
  const few = t.rows.length <= limit;
  // A table with a row per name (customer, country): the figure asked for is that of one name, so say that it is missing.
  if (!few && keyCol >= 0 && t.rows.every((r) => typeof r[keyCol] === "string")) {
    return { text: `No row was given: ${called(col)} in result ${key} has a value for each of ${show(n)} rows. For one ${cols[keyCol]}, call read_result again with column “${cols[col]}” and row, the name of that ${cols[keyCol]}. Over all rows the lowest is ${show(lo[1])} (${at(lo[0])}) and the highest ${show(hi[1])} (${at(hi[0])}).`, notes: cut, tables: {} };
  }
  return { text: `${called(col)} in result ${key} (${show(n)} rows): ${show(t.rows[0][col])} in the first row (${at(0)}), ${show(t.rows[last][col])} in the last row (${at(last)}); lowest ${show(lo[1])} (${at(lo[0])}), highest ${show(hi[1])} (${at(hi[0])}).${few ? "" : " For another row: read_result with column and row."}`,
    notes: cut, tables: few ? block(t.rows.map((_, i) => i)) : {} };
}
