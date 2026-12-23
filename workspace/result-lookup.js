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

const words = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}.]+/u).filter(Boolean);
const same = (a, b) => a.length > 0 && a.join(" ") === b.join(" ");
const within = (a, b) => a.length > 0 && a.every((w) => b.includes(w));
const colsOf = (t) => (t.schema ?? t.columns ?? []).map((c) => (typeof c === "string" ? c : c.name));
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
export function resultCard(tables, { max = 8, maxCols = 8 } = {}) {
  const keys = Object.keys(tables ?? {}).filter((k) => !HIDDEN.test(k) && colsOf(tables[k]).length);
  if (!keys.length) return "";
  // Rows in order of time (0, 10, 20): from where to where, so that a number of rows is not taken for a time.
  const span = (k) => { const x = tables[k].rows.map((r) => r[0]); return x.length > 2 && x.length === (tables[k].num_rows ?? x.length) && x.every((v, i) => typeof v === "number" && (!i || v > x[i - 1])) ? `, ${colsOf(tables[k])[0]} ${x[0]} to ${x.at(-1)}` : ""; };
  const line = (k) => { const c = colsOf(tables[k]), n = tables[k].num_rows ?? tables[k].rows.length; return `${k} (${n} row${n === 1 ? "" : "s"}${span(k)}: ${c.slice(0, maxCols).join(", ")}${c.length > maxCols ? `, … ${c.length - maxCols} more columns, found by name` : ""})`; };
  return `Result tables of the last run, for read_result: ${keys.slice(0, max).map(line).join("; ")}${keys.length > max ? `; … ${keys.length - max} more` : ""}.`;
}

function rowsNamed(t, row) {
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

// The row a question names, for a call that left the row out: “How much did customer BEST3
// spend?” names BEST3. Only a name in the text columns of the table counts, as whole words;
// null when there is none or more than one.
export function rowInQuestion(t, question) {
  const q = ` ${words(question).join(" ").replace(/\.(?= |$)/g, "")} `, named = new Set();
  for (const r of t.rows) for (const v of r) if (typeof v === "string" && words(v).length && q.includes(` ${words(v).join(" ")} `)) named.add(v);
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
    const rows = row === null ? null : rowsNamed(t, row);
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
  if (name !== null) { ask = { ...ask, row: name }; hit = { ...hit, rows: rowsNamed(hit.table, name) }; }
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
