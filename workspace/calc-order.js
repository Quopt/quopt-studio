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
// "What do these cars cost on average?": a question in free words that a calculation or one
// figure of a table can answer (owner, 2026-12-24). The language model only fills in an order:
// which column, which operation, which group and filter, by the names in a list. The app
// checks the order against the table and the question, calculates it, and writes the figures.
// The same list, text and checks for every language model; "none" leaves the question free.
import { rx, words as phrases, language, bareForm } from "../locales/index.js";
import { STATS } from "./calc-once.js";

const text = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/_/g, " ");
const parts = (s) => text(s).split(/[^\p{L}\p{N}.]+/u).map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean);
const stem = (w) => (w.length > 4 ? w.replace(/(?<=.{4})(?:ing|ed)$|(?:en|es|s|e|n)$/, "") : w);
const same = (a, b) => a === b || (a.length > 2 && b.length > 2 && (`${a}s` === b || `${b}s` === a)) || (a.length > 2 && b.length > 2 && stem(a) === stem(b));
const near = (a, b) => same(a, b) || (a.length > 4 && b.length > 4 && stem(a).slice(0, Math.max(4, Math.ceil(a.length * 0.7))) === stem(b).slice(0, Math.max(4, Math.ceil(a.length * 0.7))));
// The same word with another ending, in the language of the question ("rode" for "rood").
const bent = (question) => { const lang = language(question); return (a, b) => near(a, b) || (a.length > 2 && b.length > 2 && !!lang.inflections && bareForm(a, lang) === bareForm(b, lang)); };
// A slip of the finger: one letter too many, one too few or two swapped, in a long word that starts the
// same. Never another letter in its place, which makes another word ("north", "worth").
const slip = (a, b) => {
  if (a.length < b.length) [a, b] = [b, a];
  if (b.length < 5 || a.length < 6 || a[0] !== b[0] || a === b || a.length - b.length > 1) return false;
  let i = 0; while (i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length && a.length >= 7 && /[aeiou]/.test(a[i]) && /[aeiou]/.test(b[i]) && a.slice(i + 1) === b.slice(i + 1)) return true; // one other vowel in a long word is the same word in a sister language: pinguins, penguins
  return a.length === b.length ? a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2) : a.slice(i + 1) === b.slice(i);
};
const cut = (s, n = 40) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const inside = (q, name) => name.length > 0 && q.some((_, i) => i + name.length <= q.length && name.every((w, k) => same(w, q[i + k])));
const figure = (v) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(5))));

export const DO = ["none", "value", "mean", "median", "sum", "min", "max", "std", "variance", "count", "different", "row"];
export const IS = ["=", "not", "<", "<=", ">", ">="];
const SAME_IS = { "": "=", "==": "=", in: "=", "!=": "not", "<>": "not", "≠": "not", "≤": "<=", "≥": ">=" };
export const ORDER_SCHEMA = { type: "object", properties: {
  do: { type: "string", enum: DO }, table: { type: "integer" }, column: { type: "string" }, per: { type: "string", default: "" }, limits: { type: "array", items: { type: "string" }, default: [] },
  where: { type: "array", items: { type: "object", properties: { column: { type: "string" }, is: { type: "string", enum: IS }, value: { type: "string" } }, required: ["column", "is", "value"] }, default: [] },
  pick: { type: "string", enum: ["all", "highest", "lowest"], default: "all" }, n: { type: "integer", default: 1 }, or: { type: "string", default: "" },
}, required: ["do", "table", "column", "per", "limits", "where", "pick", "n", "or"] };

// Does the question ask for a figure, or for what has one? The words stand in locales/.
const LEAD = "^(?:{ask_lead}[ ,]*)*(?:{figure_lead}[ ,]+)*";
export const asksFigure = (q) => !rx(`${LEAD}{give_each}`, "iu").test(String(q ?? "").trim()) && rx("^(?:{ask_lead}[ ,]*)*(?:{figure_lead}[ ,]+)*{figure_ask}(?![\\p{L}\\d])", "iu").test(String(q ?? "").trim())
  || [...STATS, "range"].some((k) => rx(`(?<![\\p{L}\\p{N}]){stat_${k}}(?![\\p{L}\\p{N}])`, "iu").test(String(q ?? "")));

// sources: [{id, title, rows (number of rows), columns: [{name, label, number, values: the different values that are known, all: are those all of them}]}]
// -> {tables: [{no, id, title, rows, cols}], left: columns that did not fit}
// A table that its maker calls “Chart only: …” (MODEL_FOR_AI.md) mixes points, lines and scales, so a
// figure from it is wrong: it is left out, unless the question gives its name between quotes.
export const chartOnly = (s) => /^\s*chart only\b/i.test(s.title ?? "");
export function orderList(question, given, max = 40) {
  const quoted = namedTables(question, given), sources = given.filter((s) => !chartOnly(s) || quoted.includes(s));
  const q = parts(question), score = (s) => parts(s).filter((w) => w.length > 2 && q.some((x) => near(x, w))).length;
  const all = [], asked = namedTables(question, sources);
  for (const [k, s] of sources.entries()) for (const [j, c] of s.columns.entries()) {
    const named = !c.number && (c.values ?? []).some((v) => typeof v === "string" && inside(q, parts(v)));
    all.push({ k, j, s, c, n: Math.max(score(c.name), score(c.label)) * 3 + score(s.title) + (named ? 2 : 0) + (asked.includes(s) ? 1000 : 0) });
  }
  // A table whose columns the question names comes whole when it can: its text columns say what a row is.
  const best = sources.map((_, k) => Math.max(0, ...all.filter((x) => x.k === k).map((x) => x.n)));
  const kept = new Set([...all].sort((a, b) => b.n + best[b.k] - a.n - best[a.k] || a.k - b.k || a.j - b.j).slice(0, max));
  const tables = [];
  for (const x of all) if (kept.has(x)) {
    let t = tables.find((y) => y.id === x.s.id);
    if (!t) tables.push(t = { no: tables.length + 1, id: x.s.id, title: x.s.title, rows: x.s.rows, source: x.s, cols: [] });
    t.cols.push(x.c);
  }
  return { tables, left: all.length - kept.size };
}
// The rows of a table that share the most words with the question: a name such as saving_rate often
// stands next to a text that says what it is.
const inQuotes = (question) => [...String(question).matchAll(/[“”"„«‘]([^“”"„«»‘’]{2,})[“”"»’]/gu)].map((m) => m[1].trim());
// "How many rows does the table “resources” have?": the tables with that name, in quotes or next to a word for a table.
export function namedTables(question, sources) {
  const q = parts(question), quoted = inQuotes(question).map(parts), word = (w) => rx("^{the_data}$", "iu").test(w ?? "");
  const says = (n) => { const p = parts(n); return p.length > 0 && !p.every(word) && (quoted.some((x) => x.length === p.length && x.every((w, i) => same(w, p[i]) || slip(w, p[i]))) || q.some((_, i) => inside(q.slice(i, i + p.length), p) && (word(q[i - 1]) || word(q[i + p.length])))); };
  return sources.filter((s) => says(s.title) || says(s.id));
}
const plainWord = (w) => w.length < 3 || /^\d/.test(w) || ["calc_filler", "calc_small", "figure_ask"].some((k) => rx(`^{${k}}$`, "iu").test(w));
export function rowsLike(source, question, n = 3) {
  const { names, rows } = source.records ?? {}, q = [...new Set(parts(question))].filter((w) => !plainWord(w) && !STATS.some((k) => rx(`^{stat_${k}}$`, "iu").test(w)));
  if (!rows?.length || !q.length || !names.some((_, j) => rows.some((r) => typeof r[j] === "string" && /\s/.test(r[j])))) return [];
  const all = rows.map((r) => { const w = r.flatMap((v) => (typeof v === "string" ? parts(v) : [])); return { r, score: q.filter((x) => w.some((y) => near(x, y))).length }; }), best = Math.max(...all.map((x) => x.score)), top = all.filter((x) => x.score === best);
  return best >= Math.min(2, q.length) && top.length <= n ? top.map((x) => Object.fromEntries(names.map((k, j) => [k, x.r[j]]))) : [];
}
function describe(c, q) {
  const v = c.values ?? [];
  if (c.number) { const n = v.filter((x) => typeof x === "number"); return n.length ? `number, ${figure(n.reduce((a, b) => Math.min(a, b)))} to ${figure(n.reduce((a, b) => Math.max(a, b)))}` : "number"; }
  const hit = (x) => (inside(q, parts(x)) ? 1 : 0), first = [...v].filter((x) => x !== null && x !== "").sort((a, b) => hit(b) - hit(a)).slice(0, v.length <= 8 ? 8 : 5);
  return `text${first.length ? `: ${first.map((x) => cut(x, 28)).join(", ")}${v.length > first.length ? `, … (${v.length} different)` : ""}` : ""}`;
}
export function orderMessages(list, question) {
  const q = parts(question);
  const shown = list.tables.map((t) => `Table ${t.no}: “${cut(t.title, 70)}”${t.rows ? ` (${t.rows} rows)` : ""}\n${t.cols.map((c) => `  - ${c.name}${c.label && c.label !== c.name ? ` = ${cut(c.label, 60)}` : ""} (${describe(c, q)})`).join("\n")}${rowsLike(t.source, question).map((r) => `\n  a row with words of the question: ${Object.entries(r).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${k} = ${cut(v, 60)}`).join(", ")}`).join("")}`).join("\n");
  return [
    { role: "system", content: "You turn a question about tables into one calculation order. An app calculates it; you never calculate and never answer the question yourself. The question may use other words than the tables, or another language: think of what the words mean. Write JSON only." },
    { role: "user", content: `${shown}

The person asks: ${String(question).trim()}

Write {"do": …, "table": …, "column": …, "per": …, "limits": […], "where": […], "pick": …, "n": …, "or": …}
- do: value (one figure as it stands in the table), mean, median, sum (total), min, max, std, variance, count (how many rows), different (how many different kinds or values the column has), row (which row has the highest or lowest value of the column). none: when no column here can answer the question, or when it asks for advice, an opinion, an explanation, or what a word means.
- table: the number of the table. Use the columns of that table only.
- column: the name of the column to calculate with, exactly as in the list; "" for count.
- per: the name of the column to group by, "" when there is no group. “Which group has the highest average”: per is that group and pick is highest.
- limits: the words of the question that say which rows count: a name, a kind, a place, a year, a limit; [] when it is about all rows.
- where: one condition for each of those limits, such as {"column": "a name from the list", "is": "=", "value": "…"}, with a value from the list, also when the question says it in other words; [] for all rows.
- pick: highest or lowest with row, or with per; else all. n: how many of them, usually 1.
- or: the name of another column that fits the question just as well, "" when there is none.` },
  ];
}

// The order as the app runs it, or what is wrong with it (said to the model, which may try once more).
// again: the model has heard this fault and wrote the same limits.
// -> {calc, or: another column or null, loose: words that limit and have no condition} | {none: true} | {fault: "…"}
const rankOf = (out) => (out.pick === "highest" || out.pick === "lowest" ? out.pick : null);
export function readOrder(list, out, question, again = false) {
  let act = String(out?.do ?? "none");
  if (act === "none" || !DO.includes(act)) return { none: true };
  // A name as it stands in the list, or the only column with this name or label in another table.
  const no = Number(out.table), said = list.tables.find((t) => t.no === no) ?? (list.tables.length === 1 ? list.tables[0] : null);
  const named = (n) => { const v = String(n ?? "").trim().replace(/^(["'“‘`])(.*)["'”’`]$/, "$2").trim(); return /^(?:0|none|null|-)?$/i.test(v) ? null : v; };
  const inTable = (t, n) => t.cols.find((c) => c.name === n) ?? t.cols.find((c) => text(c.name).trim() === text(n).trim() || (c.label && text(c.label).trim() === text(n).trim())) ?? (/\S = \S/.test(n) ? inTable(t, n.split(" = ")[0].trim()) : null); // “population = Population [million]”: the name with its label, as the list shows them
  const at = (n, home = said) => { // first in the table of the column that is calculated
    if (!named(n)) return null;
    for (const t of new Set([home, said])) { const here = t && (inTable(t, named(n)) ?? (t.source.again ?? []).find((x) => !x.number && text(x.name).trim() === text(named(n)).trim())); if (here) return { table: t, column: here }; }
    const all = list.tables.map((t) => ({ table: t, column: inTable(t, named(n)) })).filter((x) => x.column);
    return all.length === 1 ? all[0] : null;
  };
  let c = at(out.column);
  let per = at(out.per, c?.table ?? said), grouped = !!named(out.per);
  const where = Array.isArray(out.where) ? out.where.filter((w) => w && (named(w.column) || String(w.value ?? "") !== "")) : [];
  let conds = where.map((w) => ({ ...w, at: at(w.column, c?.table ?? said) }));
  const known = said ? `; table ${said.no} has ${said.cols.map((x) => x.name).slice(0, 25).join(", ")}` : "";
  // A "column" that is the name of a row ("mean_strength" in a table with a name and a value per row): that row.
  if (!c && said && named(out.column)) {
    const x = rowOf(said, named(out.column));
    if (x && (!named(out.per) || per?.column === x.by)) { c = { table: said, column: x.figure }; per = null; grouped = false; conds = [...conds.filter((w) => w.at?.table === said && w.at.column !== x.by && w.at.column !== x.figure), { column: x.by.name, is: "=", value: x.value, at: { table: said, column: x.by } }]; if (act !== "count" && !namesStatistic(question)) act = "value"; }
  }
  // "Which level has the highest average" compares all levels: one of them that the question does not name is no limit.
  // Nor is one species, left from the question before, a limit of "how many are there per species".
  if (per && ((rankOf(out) && asksWhich(question)) || rx("(?<![\\p{L}\\p{N}]){calc_per}(?![\\p{L}\\p{N}])", "iu").test(question))) conds = conds.filter((w) => w.at?.column !== per.column || w.is === "not" || inside(parts(question), parts(w.value)));
  // Conditions that only say again what the column is, by its row in the table that describes the model, or the
  // figure itself next to the row that has it ("name = sensitivity, value = 0.95"), choose no rows.
  if (c && conds.some((w) => w.at?.table !== c.table && text(w.value).trim() === text(c.column.name).trim())) conds = conds.filter((w) => w.at?.table === c.table);
  if (c?.column.number && conds.some((w) => w.at && !w.at.column.number && String(w.is ?? "=").trim() === "=")) conds = conds.filter((w) => w.at?.column !== c.column || String(w.is ?? "=").trim() !== "=" || parts(question).includes(text(w.value).trim()));
  // A column that this table does not have, while other tables have all that the order names: say which, so that the next order can be right.
  const asks = [out.column, out.per, ...where.map((w) => w.column)].filter(named), homes = list.tables.filter((t) => t !== said && asks.every((n) => inTable(t, named(n)))).map((t) => t.no).slice(0, 4);
  const lacks = (n) => (homes.length ? `“${n}” is no column of table ${out.table ?? "?"}; table ${homes.join(" and table ")} ${homes.length > 1 ? "have" : "has"} ${[...new Set(asks)].join(", ")}` : `“${n ?? ""}” is no column in the list${known}`);
  if (!c && act !== "count") return { fault: lacks(out.column) };
  if (grouped && !per) return { fault: `per: ${lacks(out.per)}` };
  const bad = conds.find((w) => !w.at);
  if (bad) return { fault: `where: ${lacks(bad.column)}` };
  let table = c?.table ?? per?.table ?? conds[0]?.at.table ?? said;
  if (!table) return { fault: "say which table to count" };
  // A question that names a table is about that one, and about no other.
  const meant = namedTables(question, list.tables.map((t) => t.source)), theirs = list.tables.filter((t) => meant.includes(t.source));
  if (theirs.length && !theirs.includes(table)) {
    if (theirs.length > 1 || act !== "count" || per || conds.length) return { fault: `the question names the table “${cut(theirs[0].title)}”; use table ${theirs.map((t) => t.no).join(" or ")}` };
    table = theirs[0]; c = null;
  }
  // A name in quotes that no table has: the rows of another table are not the answer.
  const strange = act === "count" && !conds.length && !meant.length && rx("(?<![\\p{L}\\p{N}]){figure_ask}\\s+{row_word}(?![\\p{L}\\p{N}])", "iu").test(question) ? inQuotes(question).find((x) => !list.tables.some((t) => t.source.columns.some((y) => [y.name, y.label, ...(y.values ?? [])].some((v) => text(v).trim() === text(x).trim())))) : null;
  if (strange) return { fault: `there is no table “${cut(strange)}” in the list; the tables are ${list.tables.map((t) => `“${cut(t.title)}”`).join(", ")}; write do “none” when none of them is meant` };
  const other = [per, ...conds.map((w) => w.at)].find((x) => x && x.table !== table);
  if (other) return { fault: `${other.column.name} stands in table ${other.table.no} and not in table ${table.no}; use columns of one table` };
  if ((!["count", "different", "value"].includes(act) || (act === "value" && rankOf(out))) && !c.column.number) return { fault: `${c.column.name} holds texts; column must be the one with the numbers to calculate with${act === "row" || act === "max" || act === "min" || rankOf(out) ? `. To find which ${c.column.name} has the highest or lowest: per is ${c.column.name}, column is what to add up or average (do: sum or mean), and pick says highest or lowest` : ""}` };
  // "Which type is Utrecht?": the text in the row that the question names is the answer.
  const itsText = act === "value" && c && !c.column.number && !asksExtreme(question, c.column) && conds.some((w) => w.at.column !== c.column && !w.at.column.number && String(w.is ?? "=").trim() === "=" && inside(parts(question), parts(w.value)));
  if (!per && !itsText && ["count", "different", "value"].includes(act) && c && !c.column.number && rx("^(?:{ask_lead}[ ,]*)*{calc_which}(?![\\p{L}\\d])", "iu").test(String(question).trim())) return { fault: `the question asks which ${c.column.name}, not how many rows there are: name in column the numbers to calculate with, in per ${c.column.name}, and say with pick highest or lowest` };
  // The question names another column by its whole label ("the money deposited"), and this one not at all.
  const said2 = (col) => labelParts(col).length > 1 && inside(parts(question), labelParts(col)), told2 = (col) => said2(col) || inside(parts(question), parts(col.name));
  if (c?.column.number && !per && !told2(c.column)) {
    const x = list.tables.flatMap((t) => t.cols.filter((y) => y.number && said2(y)).map((column) => ({ table: t, column })));
    if (x.length === 1 && conds.every((w) => w.at?.table === x[0].table)) { c = x[0]; table = c.table; }
  }
  // "How many are graduated at the end?" is no number of rows: a column with that name holds it for every moment.
  const timed = per && isWhen(per.column) && !rx("(?<![\\p{L}\\p{N}]){calc_per}(?![\\p{L}\\p{N}])", "iu").test(question); // a group by moment that nobody asked for
  if (act === "count" && (!per || timed) && !namesStatistic(question)) {
    const x = list.tables.filter((t) => momentsOf(t)).flatMap((t) => t.cols.filter((y) => y.number && !plainName(y.name) && y.name !== momentsOf(t).name && named2(question, y.name)).map((column) => ({ table: t, column }))).sort((a, b) => parts(b.column.name).length - parts(a.column.name).length);
    const w = x.length && (x.length === 1 || parts(x[0].column.name).length > parts(x[1].column.name).length) ? momentsOf(x[0].table) : null;
    const n = w && besides(question, w, x[0].column), one = w && (n !== null ? { column: w.name, is: "=", value: String(n) } : edgeOf(question) ? null : undefined);
    if (w && one !== undefined) { c = x[0]; table = c.table; per = null; act = "value"; conds = one ? [{ ...one, at: { table, column: w } }] : []; }
  }
  // "How many kinds of products" counts the different ones, not the rows.
  if (act === "count" && c && !c.column.number && !per && !c.column.values?.some((v) => v === null) && rx("(?<![\\p{L}\\p{N}]){calc_kinds}(?![\\p{L}\\p{N}])", "iu").test(question) && parts(question).some((w) => parts(c.column.name).some((x) => same(w, x)))) act = "different";
  if (act === "count" && per && per.column === c?.column) c = null; // the rows per type
  if (per && per.column === c?.column) return { fault: "per is the same column as the one to calculate; use another column, or leave it empty" };
  // "At the end", "at the start": the last or first moment of a table with one row per moment.
  const edge = edgeOf(question);
  const series = momentsOf(table), clock = edge && series !== c?.column ? series : null, moment = clock ? clock.values.reduce((a, b) => (edge === "end" ? Math.max(a, b) : Math.min(a, b))) : null;
  // "The glucose at the end of the run" is the figure of that moment, not the highest of the run.
  if (moment !== null && c?.column.number && ["max", "min", "row"].includes(act) && !asksExtreme(question, c.column)) act = "value";
  const q = parts(question), digits = parts(String(question).replace(/(?<=\d)[,](?=\d{3}(?!\d))/g, "")).filter((w) => /^\d/.test(w)).map(Number), filters = [];
  for (const [w] of String(question).matchAll(/(?<![\d.])\d{1,3}(?:\.\d{3})+(?![\d.]*\d)/g)) digits.push(Number(w.replace(/\./g, ""))); // “100.000 inwoners”: a dot as the thousands mark
  for (const w of conds) {
    const col = w.at.column, is = SAME_IS[String(w.is ?? "=").trim()] ?? String(w.is).trim(), raw = String(w.value ?? "").trim();
    if (!IS.includes(is)) return { fault: `where: is must be one of ${IS.join(", ")}` };
    if (col.number) {
      const v = Number(raw.replace(/(?<=\d),(?=\d{3}\b)/g, "").match(/-?\d+(?:\.\d+)?/)?.[0] ?? NaN);
      if (!Number.isFinite(v)) return { fault: `where: the column ${col.name} holds numbers, “${cut(raw)}” is none` };
      if ((col === clock || (edge && !clock && isWhen(col))) && !digits.includes(v)) continue; // the moment itself is added below
      if (!digits.some((d) => d === v || d === -v)) { // a limit nobody asked for, next to one that was asked for, is left out
        if (conds.some((x) => x !== w && x.at.column === col && digits.includes(Number(x.value)))) continue;
        if (act === "value" && col === c?.column && table.rows === 1 && is === "=") continue; // the figure itself, in a table of one row
        return { fault: `where: the number ${raw} is not in the question` };
      }
      // "After 50 years" of a run that ends at 50 is its last moment: nothing lies beyond it.
      const last = is === ">" && col === momentsOf(table) && col.values.every((x) => x <= v) && col.values.includes(v);
      filters.push({ column: col.name, is: last ? "=" : is, value: v });
    } else {
      if (is !== "=" && is !== "not") return { fault: `where: the column ${col.name} holds texts; only = and not fit` };
      let v = findValue(col, raw);
      if (v === null) { // the value stands in one other column of this table: that column is meant
        const at = table.source.columns.filter((x) => x !== col && !x.number && x.values?.length && findValue({ ...x, all: true }, raw) !== null);
        if (at.length === 1) { filters.push({ column: at[0].name, is, value: findValue({ ...at[0], all: true }, raw) }); continue; }
      }
      if (v === null) return { ...(inside(q, parts(raw)) ? { missing: raw } : {}), fault: `where: “${cut(raw)}” does not stand in the column ${col.name}; it holds ${(col.values ?? []).slice(0, 12).map((x) => cut(x, 28)).join(", ")}` };
      if (is === "=" && col === c?.column && act === "value" && col.values?.includes(v)) return { none: true }; // "the product where the product is sourdough" says nothing
      filters.push({ column: col.name, is, value: v });
    }
  }
  // "What is the ultimately recoverable oil?": the row that says so in full, also when the order names no row or another one.
  const row = act === "value" && (!per || !per.column.number) && c?.column.number && filters.every((f) => f.is === "=" && typeof f.value === "string") ? rowTold(table, c.column, question) : null;
  if (row && per?.column.name === row.column) per = null;
  if (row && !per && !filters.some((f) => f.column === row.column && f.value === row.value)) filters.splice(0, filters.length, row);
  if (clock && act === "value" && !filters.some((f) => f.column === clock.name)) filters.push({ column: clock.name, is: "=", value: moment });
  // The same in a table with one row per moment for every kind ("graduated at the last period").
  const summed = act === "sum" && !per && !namesStatistic(question); // "how many are loyal at the end": no total of all periods
  if (edge && !clock && (act === "value" || summed) && table.source.records && filters.some((f) => f.is === "=")) {
    const { names, rows } = table.source.records, mine = rows.filter((r) => filters.every((f) => f.is !== "=" || r[names.indexOf(f.column)] === f.value));
    const col = mine.length > 2 && table.source.columns.find((x) => x.number && x !== c.column && isWhen(x) && !filters.some((f) => f.column === x.name) && new Set(mine.map((r) => r[names.indexOf(x.name)])).size === mine.length);
    if (col) { act = "value"; filters.push({ column: col.name, is: "=", value: mine.map((r) => r[names.indexOf(col.name)]).reduce((a, b) => (edge === "end" ? Math.max(a, b) : Math.min(a, b))) }); }
  }
  // Every value of a column that is known in full limits nothing.
  for (const col of table.source.columns) {
    const all = (col.values ?? []).filter((v) => v !== null && v !== ""), mine = filters.filter((f) => f.column === col.name && f.is === "=");
    if (!col.number && col.all !== false && all.length > 1 && all.every((v) => mine.some((f) => f.value === v))) filters.splice(0, filters.length, ...filters.filter((f) => !mine.includes(f)));
  }
  // "Deaths per 10000" names that column, and not the column deaths.
  if (c) {
    const mine = parts(c.column.name), fuller = table.source.columns.find((x) => x !== c.column && x.number && c.column.number && parts(x.name).length > mine.length && inside(q, parts(x.name)) && mine.every((w) => parts(x.name).some((y) => same(y, w))));
    if (fuller) return { fault: `the question names the column ${fuller.name}, not ${c.column.name}` };
    // The same for a column of another table, named in full while this one is not.
    // Not when that name is a row here ("the mean for likes_puzzles", one row per item), or says which row it is.
    if (c.column.number && act !== "count" && !(plainName(c.column.name) && filters.some((f) => typeof f.value === "string" && inside(q, parts(f.value))))) for (const t of list.tables) {
      const x = t !== table && t.cols.find((y) => y.number && y.name !== c.column.name && parts(y.name).length > 1 && !plainName(y.name) && inside(q, parts(y.name)) && !filters.some((f) => typeof f.value === "string" && parts(f.value).join(" ") === parts(y.name).join(" ")) && !table.source.columns.some((z) => z.name === y.name) && !(plainName(c.column.name) && inside(describes(table, filters).flatMap(parts), parts(y.name))) && !(inside(q, mine) && mine.length >= parts(y.name).length));
      if (x && !(act === "sum" && inside(q, mine) && nothingToAdd(t, filters))) return { fault: `the question names the column ${x.name}, which stands in table ${t.no}, not ${c.column.name}; use table ${t.no}` };
    }
  }
  // A total that finds one row has nothing to add up (a setting per link of a chain). When the question does not name that
  // column in full, and another table with the same rows has the part it does name (cost, next to holding_cost), that is meant.
  if (c?.column.number && act === "sum" && (!per || filters.some((f) => f.is === "=" && f.column === per.column.name)) && filters.length && !inside(q, parts(c.column.name)) && nothingToAdd(table, filters)) {
    const row = (t, f) => [...t.source.columns, ...(t.source.again ?? [])].find((y) => !y.number && f.is === "=" && y.values?.includes(f.value)); // the same firm, also when that column has another name there
    const x = list.tables.filter((t) => t !== table && filters.every((f) => row(t, f))).flatMap((t) => t.source.columns.filter((y) => y.number && parts(y.name).every((w) => parts(c.column.name).includes(w)) && inside(q, parts(y.name))).map((y) => ({ t, name: y.name, near: parts(t.title).filter((w) => w.length > 3 && q.includes(w)).length })));
    const at = x.filter((y) => y.name === x[0].name), best = Math.max(...at.map((y) => y.near)); // the table whose title has most words of the question
    if (at.length) return { fault: `${c.column.name} is one figure in table ${table.no}, so there is nothing to add up; the question names the column ${x[0].name}: use ${x[0].name} of ${at.filter((y) => y.near === best).map(({ t }) => `table ${t.no} (“${cut(t.title, 70)}”, where ${filters.map((f) => `${row(t, f).name} = ${cut(f.value)}`).join(" and ")})`).join(" or ")}` };
  }
  // A name of the question that this table does not hold, while another table with the same column does.
  const names = new Set([...String(question).matchAll(/(?<=[\p{L}\p{N},]\s+)\p{Lu}[\p{L}]{2,}/gu)].map((m) => text(m[0]).trim()));
  if (c) for (const t of list.tables) {
    if (t === table || !t.source.columns.some((x) => x.name === c.column.name)) continue;
    const has = (y) => t.source.columns.find((x) => !x.number && (x.values ?? []).some((v) => text(v).trim() === y || (names.has(y) && inside(parts(v), [y]))));
    const word = q.find((y) => y.length > 2 && has(y) && !means(y, table) && ![...table.source.columns, ...(table.source.again ?? [])].some((x) => !x.number && (x.values ?? []).some((v) => inside(parts(v), [y]))));
    if (word) return { fault: `the question names “${word}”, which stands in table ${t.no} (column ${has(word).name}) and not in table ${table.no}; use table ${t.no}` };
  }
  // Figures and names of the question that the order leaves out would give the figure of something else.
  const used = new Set(filters.map((f) => text(f.value))), groups = new Set([per?.column.name]);
  // A row that is the total of the other rows would count everything twice.
  const whole = c?.column.number && ["sum", "mean", "median", "max", "min", "row"].includes(act) ? totalRow(table, c.column.name) : null;
  if (whole && !filters.some((f) => f.column === whole.column)) {
    if (act === "sum" && !per) { act = "value"; filters.push({ column: whole.column, is: "=", value: whole.value }); }
    else filters.push({ column: whole.column, is: "not", value: whole.value });
  }
  // What the other texts of the chosen row say needs no condition of its own.
  const told = new Set(describes(table, filters).map(text));
  for (const col of table.source.columns) {
    if (filters.some((f) => f.column === col.name)) continue;
    if (groups.has(col.name)) { // "the accuracy on the test set", counted per set: that set is meant
      const one = !col.number && !rx("^(?:{ask_lead}[ ,]*)*{calc_which}(?![\\p{L}\\d])", "iu").test(String(question).trim()) ? (col.values ?? []).filter((x) => typeof x === "string" && x.length > 2 && inside(q, parts(x)) && !means(x, table) && !leftAside(question, x)) : [];
      if (one.length === 1 && col.all !== false && col.values.length > 1) filters.push({ column: col.name, is: "=", value: one[0] });
      if (one.length === 1 || !isWhen(col)) continue;
    }
    // "After 1 period", "month 2": the number next to the name of the column.
    const beside = col.number && isWhen(col) && c?.column !== col ? digits.filter((d) => (col.values ?? []).includes(d) && [[String(d), text(col.name).trim()], [text(col.name).trim(), String(d)]].some((w) => inside(q, w))) : [];
    if (beside.length === 1) { filters.push({ column: col.name, is: "=", value: beside[0] }); continue; }
    // "After 30 years": the model calls it a limit, and the run has that moment.
    const limit = col === momentsOf(table) && !groups.has(col.name) ? digits.filter((d) => col.values.includes(d) && (Array.isArray(out.limits) ? out.limits : []).some((x) => parts(x).length > 1 && parts(x).includes(String(d)) && inside(q, parts(x)))) : [];
    if (limit.length === 1) { filters.push({ column: col.name, is: "=", value: limit[0] }); continue; }
    if (groups.has(col.name)) continue;
    if (!col.number) {
      const v = (col.values ?? []).find((x) => typeof x === "string" && !used.has(text(x)) && !told.has(text(x)) && (String(x).length > 2 ? inside(q, parts(x)) && !means(x, table) : inside(q, [...parts(col.name), ...parts(x)]) || (col.label && inside(q, [...parts(col.label), ...parts(x)]))));
      if (v !== undefined) return { fault: `the question names “${cut(v)}”, which stands in the column ${col.name} of table ${table.no}; use it in where` };
    } else if (isWhen(col) && c?.column !== col) {
      const y = digits.find((d) => (col.values ?? []).includes(d) && d > 31 && !filters.some((f) => f.value === d));
      if (y !== undefined) return { fault: `the question names ${y}, which stands in the column ${col.name} of table ${table.no}; use it in where` };
    }
  }
  // A limit in the words of the table ("max_power") that no condition uses: it is the row that is meant.
  for (const x of Array.isArray(out.limits) ? out.limits.map(String) : []) {
    const col = !inside(q, parts(x)) && !filters.some((f) => typeof f.value === "string") && table.source.columns.find((y) => !y.number && y.name !== per?.column.name && (y.values ?? []).length > 1 && y.values.some((v) => v === x));
    if (col) return { fault: `limits names “${cut(x)}”, which stands in the column ${col.name} of table ${table.no}; use it in where, and do is value when the question asks for that one figure` };
  }
  const limits = (Array.isArray(out.limits) ? out.limits : []).map(String).filter((x) => !statWords(x) && parts(x).length && parts(x).length <= Math.min(5, q.length / 2) && inside(q, parts(x)));
  // Heard, and written again: the words that no condition holds are for the person to explain.
  const loose = again && limits.length > filters.length + (per ? 1 : 0) ? limits.filter((x) => !filters.some((f) => parts(f.value).some((v) => parts(x).some((y) => near(v, y)))) && !(per && parts(per.column.name).some((v) => parts(x).some((y) => near(v, y))))) : [];
  if (!again && limits.length > filters.length + (per ? 1 : 0)) return { fault: `limits names ${limits.map((x) => `“${cut(x)}”`).join(", ")}, but where has ${filters.length || "no"} condition${filters.length === 1 ? "" : "s"}; add a condition for each, or leave out of limits what limits nothing` };
  // A mean or total nobody asked for is no answer: over the moments of a run it says nothing.
  if (["mean", "sum"].includes(act) && series && !kindColumns(table).length && !namesStatistic(question) && !rx("(?<![\\p{L}\\p{N}]){calc_typical}(?![\\p{L}\\p{N}])", "iu").test(question) && !(per && rankOf(out))) return { fault: `the question does not ask for ${act === "sum" ? "a total" : "an average"}; do is value for one figure as it stands in a table, with where for its row, also when another table holds it` };
  // "The mean, weighted by households": a mean here counts every row once, so it is another figure (2027-01-01).
  if (act === "mean" && rx("(?<![\\p{L}\\p{N}]){calc_weighted}(?![\\p{L}\\p{N}])", "iu").test(question) && !inside(parts(c?.column.name), ["weighted"])) return { fault: "the question asks for a weighted mean, and do mean counts every row once; do is value in a table that holds the weighted figure already (its title may say so), or none" };
  // A statistic the question names by its own word is the one to calculate.
  const asked = STATS.filter((k) => rx(`(?<![\\p{L}\\p{N}]){stat_${k}}(?![\\p{L}\\p{N}])`, "iu").test(question));
  if (asked.length === 1 && ["mean", "median", "std", "variance"].includes(asked[0]) && STATS.includes(act) && act !== asked[0] && !(c && inside(parts(c.column.name), [asked[0]]))) return { fault: `the question asks for the ${asked[0]}, not the ${act}` };
  // "the highest price" with the row that has it is what "row" gives; one value of the group column is no group.
  const rank = rankOf(out);
  // "On which day do we sell the most?" is about what each day adds up to: its highest single row is another figure (S, 2026-12-26).
  if (["max", "min"].includes(act) && per && rank && !namesStatistic(question) && rx("(?<![\\p{L}\\p{N}]){sum_most}", "iu").test(String(question).trim()) && addsUp(table, c.column, per.column)) act = "sum";
  const n = Math.min(50, Math.max(1, Number.isInteger(out.n) ? out.n : 1));
  if (["max", "min"].includes(act) && !per && rank === (act === "max" ? "highest" : "lowest")) act = "row";
  if (!per && ["sum", "mean", "median"].includes(act) && rank && rx("^(?:{ask_lead}[ ,]*)*{calc_which}(?![\\p{L}\\d])", "iu").test(String(question).trim())) return { fault: `the question asks which one: write do “row” with pick ${rank}, or name in per the column to group by` };
  if (act === "row" && !rank) return { fault: "row needs pick: highest or lowest" };
  const single = per && filters.filter((f) => f.column === per.column.name && f.is === "=").length === 1;
  const calc = { source: table.id, columns: act === "count" ? [] : [c.column.name], stats: act === "row" || act === "value" ? [] : [act], group: act === "row" || act === "value" || single ? null : per?.column.name ?? null, where: filters, by: act };
  if (rank && (act === "row" || (calc.group && act !== "value"))) calc.top = { n, rank };
  const or = at(out.or);
  // "At minute 30, and how much at the end?": the other moment that is asked.
  const twice = edge && clock && act === "value" && [...text(question).matchAll(rx("(?<![\\p{L}\\p{N}]){figure_ask}(?![\\p{L}\\p{N}])", "giu"))].length > 1 && filters.filter((f) => f.column === clock.name && f.is === "=" && f.value !== moment).length === 1;
  const also = twice ? { ...calc, where: filters.map((f) => (f.column === clock.name ? { ...f, value: moment } : f)) } : null;
  return { calc, loose, ...(also ? { also } : {}), or: or && c && or.table === table && or.column !== c.column && or.column.number === c.column.number && !conds.some((w) => w.at === or) && or !== per ? or.column.name : null };
}
// "What did the factory's stock and backlog cost over the whole game": a total of cost, over every week. The setting
// backlog_cost has one row for the factory, so there is nothing to add up, and it is not what is asked (owner, 2027-01-01).
const nothingToAdd = (t, filters) => {
  const { names, rows } = t.source.records ?? {};
  if (t.rows === 1) return true;
  if (!rows || !filters.length || !filters.every((f) => f.is === "=")) return false;
  return rows.filter((r) => filters.every((f) => (names.includes(f.column) ? r[names.indexOf(f.column)] === f.value : typeof f.value === "string" && r.includes(f.value)))).length === 1; // the same name in a column that is called otherwise here
};
// Amounts that can be added up per group: whole numbers from 0, more than one row per group, and no moments under the groups.
const addsUp = (t, col, by) => { const v = (col.values ?? []).filter((x) => x !== null); return v.length > 1 && v.every((x) => Number.isInteger(x) && x >= 0) && (by.values ?? []).length < (t.rows ?? 0) && !t.source.columns.some((x) => x.number && x !== by && isWhen(x)); };
// Two columns with the same figure in every row ("living" and "survivors" of a life table): it does not matter which is meant.
const twins = (t, a, b) => { const { names, rows } = t.source.records ?? {}, i = names?.indexOf(a.name) ?? -1, j = names?.indexOf(b.name) ?? -1; return i >= 0 && j >= 0 && rows.length > 1 && rows.every((r) => r[i] === r[j]); };
// "How many loaves were sold", and no loaves in the table: the word that is counted, when it is one of these words.
export const countedWord = (question, words) => { const m = rx("(?<![\\p{L}\\p{N}]){how_many}\\s+([\\p{L}-]+)", "iu").exec(String(question)), w = m ? text(m[1]).trim() : ""; return w && words.includes(w) && !rx("^{count_word}$", "iu").test(w) ? w : null; };
const asksWhich = (question) => rx("^(?:{ask_lead}[ ,]*)*{calc_which}(?![\\p{L}\\d])", "iu").test(String(question).trim());
// A table with a name, a value and a text per row: the one row whose texts hold every word of the question that names something.
function rowTold(t, col, question) {
  const { names, rows } = t.source.records ?? {}, w = [...new Set(parts(question))].filter((x) => !plainWord(x) && !STATS.some((k) => rx(`^{stat_${k}}$`, "iu").test(x)));
  if (!rows || rows.length < 2 || !plainName(col.name) || !w.length) return null;
  const by = names.find((n, j) => rows.every((r) => typeof r[j] === "string" && r[j]) && new Set(rows.map((r) => r[j])).size === rows.length), k = names.indexOf(by);
  const hit = by ? rows.filter((r) => { const v = r.flatMap((x) => (typeof x === "string" ? parts(x) : [])); return w.every((x) => v.some((y) => same(x, y) || slip(x, y))); }) : [];
  return hit.length === 1 ? { column: by, is: "=", value: hit[0][k] } : null;
}
// A word for the highest or lowest, other than in the name of the column ("max_queue").
const asksExtreme = (question, col) => { const own = [...parts(col.name), ...parts(col.label)], w = parts(question).filter((x) => !own.some((y) => same(x, y))); return namesStatistic(w.join(" ")) || w.some((x) => rx("^{calc_most}$", "iu").test(x)); };
// "The test set, not the training set": this value is named to leave it out.
const leftAside = (question, v) => parts(question).some((w) => parts(v).some((x) => same(w, x)) && rx(`(?<![\\p{L}\\p{N}]){calc_not}(?:\\s+[\\p{L}]+)?\\s+${w.replace(/[^\p{L}\p{N} ]/gu, ".")}`, "iu").test(text(question)));
export const edgeOf = (question) => { const says = (k) => rx(`(?<![\\p{L}\\p{N}]){${k}}(?![\\p{L}\\p{N}])`, "iu").test(question); return says("at_end") === says("at_start") ? null : says("at_end") ? "end" : "start"; };
// The label of a column without its unit.
const labelParts = (col) => parts(String(col.label ?? "").replace(/\[[^\]]*\]\s*$/, ""));
// The name in the question, also with a slip of the finger ("coppies 10").
const named2 = (question, name) => { const q = parts(question), n = parts(name); return n.length > 0 && q.some((_, i) => i + n.length <= q.length && n.every((w, k) => same(w, q[i + k]) || slip(w, q[i + k]))); };
// "After 1 period", "period 1": the number next to the name of the column with the moments; null without one.
const besides = (question, when, column) => { const q = parts(question), w = text(when.name).trim(), own = new Set(parts(column.name).filter((x) => q.filter((y) => y === x).length < 2)), hit = (when.values ?? []).filter((v) => !own.has(String(v)) && q.some((x, i) => x === String(v) && [q[i - 1], q[i + 1]].some((y) => y && (same(w, y) || slip(w, y))))); return hit.length === 1 ? hit[0] : null; };
// The row a name stands for, in a table where every row has its own name: {by, value, figure} or null.
const rowOf = (t, name) => {
  const by = t.source.columns.filter((x) => !x.number && x.all !== false && (x.values ?? []).some((v) => text(v).trim() === text(name).trim())), num = t.source.columns.filter((x) => x.number && !isWhen(x)), figure = num.length === 1 ? num[0] : num.find((x) => plainName(x.name));
  return by.length === 1 && figure ? { by: by[0], value: by[0].values.find((v) => text(v).trim() === text(name).trim()), figure } : null;
};
// A column that is called "value" or "a" is not named by that word in a question.
const plainName = (n) => /^a$/i.test(n) || (parts(n).every((w) => w.length > 2 && rx("^{calc_filler}$", "iu").test(w)));
// "How much is it?" names nothing: no column, no kind of row, no name.
// "[A]" and "μ" name a column too.
const namedShort = (question, col) => [...String(question).matchAll(/\[([^\]]+)\]/g)].some((m) => text(m[1]).trim() === text(col.name).trim()) || parts(col.label).some((w) => w.length === 1 && /[^a-z\d]/.test(w) && parts(question).includes(w));
export const vague = (question, list = { tables: [] }) => !list.tables.some((t) => t.cols.some((c) => namedShort(question, c))) && !list.tables.some((t) => t.cols.some((c) => inside(parts(question), parts(c.name)) && !plainName(c.name))) && parts(question).every((w) => plainWord(w) || STATS.some((k) => rx(`^{stat_${k}}$`, "iu").test(w)));
// The column with the moments of a table that has one row for each of them.
const momentsOf = (t) => (t.rows > 2 && t.source.columns.find((x) => x.number && x.all !== false && isWhen(x) && x.values?.length === t.rows)) || null;
// The words of a question that name something, when none of them stands in the tables, the columns or
// what the model says about itself; empty when one does. Then no figure can be the answer.
export function notInData(list, question, some = null) { // some: only these words, each by itself
  const w = [...new Set(parts(question))].filter((x) => !plainWord(x) && !STATS.some((k) => rx(`^{stat_${k}}$`, "iu").test(x)));
  const said = new Set([list.about, ...list.tables.flatMap((t) => [t.title, t.id, ...t.source.columns.flatMap((c) => [c.name, c.label, ...(c.number ? [] : c.values ?? []).filter((v) => typeof v === "string")])])].flatMap(parts));
  if (some) return w.filter((x) => some.includes(x) && ![...said].some((y) => near(x, y) || slip(x, y)));
  return w.some((x) => [...said].some((y) => near(x, y) || slip(x, y))) ? [] : w;
}
const statWords = (x) => parts(x).every((w) => STATS.some((k) => rx(`^{stat_${k}}$`, "iu").test(w)));
const isWhen = (col) => rx("^{when_column}$", "iu").test(text(col.name)) || parts(col.name).some((w) => rx("^{when_column}$", "iu").test(w));
// A value that is also a word of the table or of a statistic ("total", "price") names nothing by itself.
const means = (v, table) => { const w = parts(v); return w.length === 1 && (parts(table.title).some((x) => same(x, w[0])) || table.source.columns.some((c) => parts(c.name).some((x) => same(x, w[0]))) || STATS.some((k) => rx(`^{stat_${k}}$`, "iu").test(w[0])) || phrases("calc_filler").includes(w[0])); };
// The value as it stands in the column: the same text, else the only one that has these words.
export function findValue(col, raw) {
  const v = (col.values ?? []).filter((x) => x !== null && x !== ""), w = parts(raw);
  if (!v.length) return col.all === false || !col.values ? raw : null;
  const exact = v.find((x) => String(x) === raw) ?? v.find((x) => text(x).trim() === text(raw).trim());
  if (exact !== undefined) return exact;
  const has = w.length ? v.filter((x) => inside(parts(x), w) || (parts(x).length && inside(w, parts(x)))) : [];
  if (has.length === 1) return has[0];
  return col.all === false && !has.length ? raw : null;
}

export const namesStatistic = (q) => STATS.some((k) => rx(`(?<![\\p{L}\\p{N}]){stat_${k}}(?![\\p{L}\\p{N}])`, "iu").test(String(q ?? "")));
// A name ("Oslo") in the description of a model is no word for the whole model: only words in small letters are.
const plainWords = (s) => String(s ?? "").split(/[^\p{L}\p{N}]+/u).filter((w) => w && w === w.toLowerCase() && !/^\d/.test(w)).join(" ");
// Words of the question that have no place in the order. One of them may say which rows count, in
// other words than the table ("flat" for "apartment") or for something the table does not hold
// ("red"): without it the figure would be right for another question. Found without a language model.
// The row of a table that holds the total of all other rows, named by its text: {column, value}, or null.
export function totalRow(t, column) {
  const { names, rows } = t.source.records ?? {}, j = names?.indexOf(column) ?? -1, k = names?.findIndex((n, i) => i !== j && rows.every((r) => typeof r[i] === "string") && new Set(rows.map((r) => r[i])).size === rows.length) ?? -1;
  if (j < 0 || k < 0 || rows.length < 4 || !rows.every((r) => typeof r[j] === "number" && r[j] >= 0)) return null;
  const sum = rows.reduce((a, r) => a + r[j], 0), hit = rows.filter((r) => r[j] > 0 && rx("(?<![\\p{L}\\p{N}]){total_row}(?![\\p{L}\\p{N}])", "iu").test(r[k]) && Math.abs(2 * r[j] - sum) <= 1e-9 * sum);
  return hit.length === 1 ? { column: names[k], value: hit[0][k] } : null;
}
// What the other texts of a row say about it, when a condition names one row or a few.
function describes(t, where) {
  const { names, rows } = t.source.records ?? {}, mine = where.filter((f) => typeof f.value === "string" && f.is === "=" && names?.includes(f.column));
  const hit = mine.length ? rows.filter((r) => mine.every((f) => r[names.indexOf(f.column)] === f.value)) : [];
  return hit.length && hit.length <= 3 ? hit.flatMap((r) => r.filter((v) => typeof v === "string")) : [];
}
// "In grams" for a column in g is its unit and limits nothing. In kilograms is something else: that word stays.
const UNITS = { g: /^gram(s|men)?$/, kg: /^kilo(s|gram(s|men)?)?$/, mm: /^milli?met(er|re)s?$/, cm: /^centimet(er|re)s?$/, m: /^met(er|re)s?$/, km: /^kilomet(er|re)s?$/, l: /^lit(er|re)s?$/, ml: /^millilit(er|re)s?$/ };
const unitOf = (cols) => { const own = cols.flatMap((c) => [parts(c.name).at(-1), ...parts(/[[(]([^\])]*)[\])]\s*$/.exec(c.label ?? "")?.[1])]); return (w) => Object.entries(UNITS).some(([u, re]) => own.includes(u) && re.test(w)) || (["g", "kg"].some((u) => own.includes(u)) && WEIGHS.test(w)); };
const WEIGHS = /^(weigh(s|ed|ing)?|wegen|weegt|woog|wogen)$/; // what a column in grams or kilograms says
// A word for a unit; after leftOver one that is not known to be the unit of the column.
export const isUnit = (w) => Object.values(UNITS).some((re) => re.test(w));
const SMALL = () => ["calc_filler", "calc_small"].flatMap((k) => phrases(k)).filter((w) => /^\p{L}{5,}$/u.test(w));
export function leftOver(list, calc, question) {
  question = String(question).replace(/(?<![\d.])\d{1,3}(?:\.\d{3})+(?![\d.]*\d)/g, (w) => { const v = w.replace(/\./g, ""); return calc.where.some((f) => f.value === Number(v)) ? v : w; }); // “100.000 inwoners”, which the filter holds
  question = String(question).replace(rx("(?<![\\p{L}\\p{N}]){calc_per}\\s+[\\p{L}]+", "giu"), " "); // "per month" says how it is counted
  if (calc.where.some((f) => typeof f.value === "number")) question = question.replace(rx("[\\p{L}]+(?=\\s+{calc_than}\\s+[\\d])", "giu"), " "); // "older than 60" is in the filter already
  for (const f of calc.where) if (typeof f.value === "number" && !["=", "not"].includes(f.is)) question = question.replace(new RegExp(`[\\p{L}]+(?=\\s+${String(f.value).replace(".", "\\.")}(?![\\d]))`, "giu"), " "); // "above 73.7" too
  question = question.replace(/(?<![\p{L}\p{N}])[x×]\s*\d[\d,.]*/giu, " "); // "(x 1000 euros)" is the unit
  if (calc.by === "different") question = question.replace(rx("(?<![\\p{L}\\p{N}]){calc_kinds}(?![\\p{L}\\p{N}])", "giu"), " "); // "kinds of" is what is counted
  if (["mean", "median"].includes(calc.by)) question = question.replace(rx("(?<![\\p{L}\\p{N}]){calc_typical}(?![\\p{L}\\p{N}])", "giu"), " ");
  const t = list.tables.find((x) => x.id === calc.source), nums = calc.where.map((f) => f.value).filter((v) => typeof v === "number");
  const at = calc.where.some((f) => { const x = f.is === "=" && typeof f.value === "number" && t.source.columns.find((y) => y.name === f.column && isWhen(y)); return x && x.all !== false && x.values.length > 2 && (x.values.every((v) => v <= f.value) || x.values.every((v) => v >= f.value)); });
  const known = [t.title, t.id, ...describes(t, calc.where), ...t.source.columns.flatMap((c) => [c.name, c.label]), ...calc.where.map((f) => f.value),
    // what the whole model is about, when this table has no kinds of rows that such a word could choose
    ...(kindsLeft(t, calc).length ? [] : [plainWords(list.about)])].flatMap((x) => parts(String(x ?? "").replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")));
  const alike = bent(question), plain = [rx("^{calc_filler}$", "iu"), rx("^{calc_small}$", "iu"), rx("^{figure_ask}$", "iu"), ...STATS.map((k) => rx(`^{stat_${k}}$`, "iu"))];
  const unit = unitOf(t.source.columns.filter((c) => calc.columns.includes(c.name) || calc.where.some((f) => f.column === c.name && typeof f.value === "number")));
  if (at) plain.push(rx("^{at_end}$", "iu"), rx("^{at_start}$", "iu"));
  if (calc.top || calc.by === "max" || calc.by === "min") plain.push(rx("^{calc_most}$", "iu"));
  return [...new Set(parts(String(question).replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")))].filter((w) => (/^\d/.test(w)
    ? !nums.some((v) => Math.abs(v) === Number(w)) && !(calc.top && calc.top.n === Number(w)) && !known.includes(w)
    : w.length > 2 && !(calc.top && phrases("num_units").some((x, i) => x === w && (i % 9) + 1 === calc.top.n)) && !plain.some((re) => re.test(w)) && !unit(w) && !known.some((k) => k.length > 2 && (alike(k, w) || slip(k, w))) && !SMALL().some((k) => slip(k, w)))).slice(0, 8);
}
// The columns that sort the rows into kinds: a name that every row has for itself is none.
const kindColumns = (t) => t.source.columns.filter((c) => !c.number && c.all !== false && c.values?.length > 1 && c.values.length <= 40 && !(t.rows && c.values.filter((v) => v !== null && v !== "").length >= t.rows));
const kindsLeft = (t, calc) => kindColumns(t).filter((c) => c.name !== calc.group && !calc.columns.includes(c.name) && !calc.where.some((f) => f.column === c.name) && c.values.length <= 12);
const ROLES = { asking: "way of asking", figure: "what is calculated", rows: "what the rows are", limit: "other limit" };
// One choice per word, from a list: the kinds of rows there are, or what else a word does in a question.
export function wordChoices(list, calc) {
  const t = list.tables.find((x) => x.id === calc.source), out = [];
  for (const c of kindColumns(t).sort((a, b) => a.values.length - b.values.length)) {
    const v = c.values.filter((x) => x !== null && x !== "");
    if (out.length + v.length <= 40) out.push(...v.map((x) => ({ text: `${c.name} = ${cut(x, 40)}`, filter: { column: c.name, is: "=", value: x } })));
  }
  return out;
}
export const wordsSchema = (choices) => ({ type: "object", properties: { words: { type: "array", items: { type: "object", properties: {
  word: { type: "string" }, means: { type: "string", enum: [...Object.values(ROLES), ...choices.map((x) => x.text)] },
}, required: ["word", "means"] } } }, required: ["words"] });
export function wordMessages(list, calc, words, choices, question) {
  const t = list.tables.find((x) => x.id === calc.source);
  return [
    { role: "system", content: "You say what words of a question mean for a calculation. A word may be a synonym, or be in another language than the table: think of what it means. Write JSON only." },
    { role: "user", content: `The person asks: ${String(question).trim()}
An app calculates ${calc.by ?? calc.stats[0]}${calc.columns.length ? ` of ${calc.columns[0]}` : ""} in the table “${cut(t.title, 70)}” (columns ${t.cols.map((c) => c.name).slice(0, 25).join(", ")}).

Choose for each of these words what it means here: ${words.join(", ")}
- ${ROLES.asking}: a verb, or a word that only belongs to asking
- ${ROLES.figure}: it stands for ${calc.columns[0] ?? "the number of rows"}, its unit, or how it is calculated
- ${ROLES.rows}: it stands for all rows of the table
- ${choices.length ? `one of these kinds of rows, when the word means the same: ${choices.map((x) => x.text).join("; ")}` : "(this table has no kinds of rows)"}
- ${ROLES.limit}: only some of the rows have it (a property, a place, a time, a number), and it is not in this list
Write {"words": [{"word": …, "means": …}]}, one for each word.` },
  ];
}
// "apartment" is as good as "home_type = apartment" when one column has it.
function meaning(choices, means) {
  const m = text(means).trim(), role = Object.keys(ROLES).find((k) => m.startsWith(ROLES[k]) || m === k);
  if (role) return { role };
  const v = m.includes("=") ? m.slice(m.indexOf("=") + 1).trim() : m, col = m.includes("=") ? m.slice(0, m.indexOf("=")).trim() : null;
  const hits = choices.filter((x) => text(x.filter.value).trim() === v && (!col || text(x.filter.column).trim() === col));
  return hits.length === 1 ? { filter: hits[0].filter } : null;
}
// -> {add: filters the words stand for, unclear: words without a usable answer, unknown: words that limit the rows and that nothing in the table holds}
export function readWords(calc, words, choices, out, question = "") {
  // "the test set, not the training set": the word is left out on purpose
  const not = (w) => rx(`(?<![\\p{L}\\p{N}]){calc_not}(?:\\s+[\\p{L}]+)?\\s+${w.replace(/[^\p{L}\p{N} ]/gu, ".")}`, "iu").test(text(question));
  const all = []; // words taken for every row, while the table has kinds of rows: said under the answer
  const figure = [], every = []; // words taken for what is calculated; for all rows, in a table without kinds
  const add = [], from = [], unknown = [], heard = new Set();
  for (const x of Array.isArray(out?.words) ? out.words : []) {
    const word = words.find((w) => text(w) === text(x?.word).trim()), m = word && meaning(choices, x.means), hit = m?.filter;
    if (!m || heard.has(word)) continue;
    heard.add(word);
    if (m.role === "rows") (choices.length ? all : every).push(word);
    if (m.role === "figure") figure.push(word);
    // "Deaths per 10000": a rate is asked, and nothing in the table holds it by that number.
    if (m.role === "limit" || (/^\d/.test(word) && rx(`(?<![\\p{L}\\p{N}]){calc_per}\\s+${word}(?![\\d])`, "iu").test(String(question).replace(/(?<=\d),(?=\d{3})/g, "")))) { unknown.push(word); continue; }
    if (!hit || calc.columns.includes(hit.column) || (calc.top && calc.group === hit.column) || [...calc.where, ...add].some((f) => f.column === hit.column && f.value === hit.value)) continue;
    // Another kind than the one the question names would widen the rows.
    if (calc.where.some((f) => f.column === hit.column)) { if (!not(word)) unknown.push(word); } else add.push(hit), from.push({ word, filter: hit });
  }
  return { add, from, unknown, rows: all, every, figure, unclear: words.filter((w) => !heard.has(w) || all.includes(w)) };
}
// A word that stands for a value: asked once more by itself, because a condition the table does not
// hold ("furnished", "online") is easily taken for a kind it does hold ("apartment", "card").
export const SAME_SCHEMA = { type: "object", properties: { same: { type: "string", enum: ["yes", "no"] } }, required: ["same"] };
// With the other values of the column: "women" with sex female, "e-bike" with elektrisch. Measured 2026-12-26 on 55
// pairs, 32 of them not the same: all 32 stopped, XS 14 of the 23 right ones, S 18 (without the values 7 and 5 of 18).
// With the question as well both took nearly all right ones, but S also took "name" for "estimate": a wrong figure.
export function sameMessages(list, calc, word, filter) {
  const c = list.tables.find((t) => t.id === calc.source)?.source.columns.find((x) => x.name === filter.column), value = cut(filter.value);
  const some = [...new Set((c?.values ?? []).filter((v) => typeof v === "string" && v.trim()).map((v) => cut(v)))], shown = some.slice(0, 12);
  if (!shown.includes(value)) shown.splice(-1, shown.length === 12 ? 1 : 0, value);
  return [
    { role: "system", content: "You compare the meaning of two words. They may be in two languages. Write JSON only." },
    { role: "user", content: `A table has a column “${filter.column}” with: ${shown.join(", ")}${some.length > shown.length ? ", …" : ""}.\nCan a person who says “${word}” mean “${value}” in that column, as a synonym, a translation, a code, or the people or things of it?\nWrite {"same": "yes"} or {"same": "no"}.` },
  ];
}
// What the figure of an order is about: the column, or the row of a table with a name, a value and a text per row.
const whatOf = (list, calc) => {
  const t = list.tables.find((x) => x.id === calc.source), c = t.source.columns.find((x) => x.name === calc.columns[0]), named = c ? describes(t, calc.where) : []; // a count of rows has no row that describes it
  return { t, c, named, text: c && !(plainName(c.name) && named.length) ? `${c.name}${c.label && c.label !== c.name ? ` (${cut(c.label, 80)})` : ""}` : named.length ? named.map((x) => cut(x, 80)).join(": ") : null };
};
// The unit that a column shortens, in full: "gigawatts" for capacity_gw, "grams" for mean_mass_g.
function unitsOf(col) {
  const s = `${col.name} ${col.label ?? ""}`, signs = [...parts(s.replace(/²|³/g, "")), ...(s.match(/[€$£%]/g) ?? [])];
  return phrases("unit_names").map((u) => u.split("=")).filter(([, ...short]) => short.some((x) => signs.includes(x))).map(([name]) => new RegExp(`^(?:${name})$`, "iu"));
}
// The words of a question that stand nowhere in the model: what the figure may not be about. Not a slip in the
// word for a statistic ("aveerage"), and not the unit of the figure.
export function strangeWords(list, calc, question, some = parts(question), meant = []) { // meant: words that a condition stands for
  const placed = meant.flatMap(parts);
  const stats = STATS.flatMap((k) => phrases(`stat_${k}`)).map((w) => w.replace(/s\?$/, "")).filter((w) => /^\p{L}{5,}$/u.test(w));
  const c = calc && list.tables.find((t) => t.id === calc.source)?.source.columns.find((x) => x.name === calc.columns[0]), units = c ? unitsOf(c) : [], unit = (w) => units.some((re) => re.test(w));
  const asked = STATS.reduce((s, k) => s.replace(rx(`(?<![\\p{L}\\p{N}]){stat_${k}}(?![\\p{L}\\p{N}])`, "giu"), " "), question); // "standard deviation" is two words
  // "Which island has the most penguins?": the word says how to choose, and names no thing. Not every word on -est: "forest" is one.
  const most = phrases("calc_most").filter((w) => /^\p{L}+$/u.test(w));
  return notInData(list, asked, some).filter((w) => !placed.includes(w) && !most.some((k) => same(k, w)) && !stats.some((k) => slip(k, w)) && !SMALL().some((k) => slip(k, w)) && !unit(w));
}
// Where a number that a language model wrote comes from: the cells of the tables that hold it, as an order for that
// one figure. A column that the answer names comes first.
export function cellsWith(list, number, text = "") { // number: one of numbersIn (number-check.js), which "5.507" reads two ways
  const out = [], said = parts(text), can = number.reads.flatMap(({ v, dec }) => [1, ...(number.percent ? [0.01] : [])].map((k) => ({ v: v * number.sign * number.scale * k, off: 0.51 * 10 ** -dec * number.scale * k })));
  for (const t of list.tables) for (const c of t.source.columns) {
    const { names, rows } = t.source.records ?? {}, j = names?.indexOf(c.name) ?? -1;
    if (!c.number || j < 0 || isWhen(c)) continue;
    const i = rows.findLastIndex((r) => typeof r[j] === "number" && can.some((x) => Math.abs(r[j] - x.v) <= x.off));
    if (i < 0) continue;
    // the row by its moment or its name, when that says which one it is
    const key = t.source.columns.find((x) => { const k = names.indexOf(x.name); return x !== c && k >= 0 && (isWhen(x) || !x.number) && rows[i][k] !== null && rows.filter((r) => r[k] === rows[i][k]).length === 1; });
    const score = [c.name, c.label].map((x) => { const w = parts(x ?? "").filter((y) => y.length > 2); return w.length ? w.filter((y) => said.some((z) => near(y, z))).length / w.length : 0; });
    out.push({ score: Math.max(...score), calc: { source: t.id, columns: [c.name], stats: [], group: null, by: "value", where: key ? [{ column: key.name, is: "=", value: rows[i][names.indexOf(key.name)] }] : [] }, sure: !!key });
  }
  return out.sort((a, b) => b.score - a.score);
}
// Does the question name the column, or the row, that the order chose?
export function namesFigure(list, calc, question) {
  const { text: what } = whatOf(list, calc), q = parts(question).filter((x) => !plainWord(x) && !STATS.some((k) => rx(`^{stat_${k}}$`, "iu").test(x)));
  return !!what && parts(what.replace(/\(.*$/, "")).some((x) => x.length > 2 && q.some((y) => near(x, y) || slip(x, y)));
}
// Measured 2026-12-25 on 120 cases, 54 of them absent, XS: all unknown words in one question keeps 48 of the 66 right
// figures and stops 53; a question per word, examples, or the reason first kept fewer or let more through.
// Words that occur nowhere in the model, next to a figure: can the figure be about them? Asked for the words and
// what the app is about to answer with, in the words of the table.
export const aboutMessages = (list, calc, words, question, alone = false) => {
  const { t, named, text: fig } = whatOf(list, calc), of = (n) => t.source.columns.find((x) => x.name === n) ?? { name: n }, show = (x) => `${x.name} ${cut(String(x.values?.[0] ?? ""), 40)}`.trim();
  const those = words.map((w) => `“${w}”`).join(", ");
  // which rows it is about, but not the moment of a run: without it the model said no to "how many people live in Leeds"
  const only = (named.length ? [] : calc.where).filter((f) => !isWhen(of(f.column))).map((f) => `${f.column} ${f.is} ${cut(String(f.value), 40)}`).join(" and "), title = cut(t.title, 70);
  const what = fig ? (only ? `${fig} in the table “${title}”, only where ${only}` : fig) : `how many rows the table “${title}” has${only ? ` where ${only}` : ""}. A row is, for example: ${t.source.columns.slice(0, 5).map(show).join(", ")}`;
  return [
    { role: "system", content: "You check whether a figure of an app is about what a person asks for. The words may be synonyms, everyday words, or in two languages. Write JSON only." },
    { role: "user", content: `The person asks: ${String(question).trim()}\nThe app has a figure of: ${what}${calc.group ? `, per ${calc.group}` : ""}.\n${alone ? `The word ${those} stands` : `The question has ${those}, which stands`} nowhere in the data. Can ${those} be another word for what this figure is about, or for a part of how the question is asked? Or does the person ask for another thing, which the app does not have?\nWrite {"same": "yes"} when the figure is about what is asked, or {"same": "no"} when it is about another thing.` },
  ];
};
export const wordMessage = (list, calc, word, question) => aboutMessages(list, calc, [word], question, true); // the second time
// The figure in short, for the choice that the person gets.
export const figureName = (list, calc) => whatOf(list, calc).text ?? "";
// Text values of the order that do not stand in the question, with the words of the question they may come from.
export function guessed(list, calc, out, question) {
  const near = bent(question), q = parts(question), t = list.tables.find((x) => x.id === calc.source), limits = (Array.isArray(out?.limits) ? out.limits : []).map(String).filter((x) => parts(x).length && inside(q, parts(x)));
  // A name next to a text with words of the question ("saving_rate: share of output saved") is no guess.
  const told = (f) => { const d = describes(t, [f]).flatMap(parts); const w = q.filter((x) => !plainWord(x)), n = w.filter((x) => d.some((v) => near(v, x) || slip(v, x))).length; return n >= 2 || (n > 0 && n === w.length); };
  return calc.where.filter((f) => typeof f.value === "string" && !parts(f.value).some((v) => q.some((w) => near(v, w) || slip(v, w))) && !told(f)).map((filter) => {
    const free = limits.filter((x) => !calc.where.some((f) => f !== filter && parts(f.value).some((v) => parts(x).some((w) => near(v, w)))));
    const word = free.length ? free.join(" ") : leftOver(list, { ...calc, where: calc.where.filter((f) => f !== filter) }, question).join(" ");
    return { word, filter };
  }).filter((x) => x.word && t);
}
// "The oldest on average" is no town: a value made of words that name no value is left out.
export function baseless(list, calc, guesses) {
  return guesses.filter((x) => !leftOver(list, { ...calc, where: calc.where.filter((f) => f !== x.filter), top: calc.top ?? { n: 1, rank: "highest" } }, x.word).length).map((x) => x.filter);
}
// "How many books were borrowed?" may count the rows, or add up a column that says how many a row
// stands for. The columns that can: whole numbers from 0 that are no year or number of a row.
export function amounts(list, calc, question = "") {
  if (calc.by !== "count" || rx("(?<![\\p{L}\\p{N}]){figure_ask}\\s+{row_word}(?![\\p{L}\\p{N}])", "iu").test(question)) return []; // "how many rows" says it
  const t = list.tables.find((x) => x.id === calc.source);
  return t.source.columns.filter((c) => { const v = (c.values ?? []).filter((x) => x !== null); return c.number && !isWhen(c) && !rx("^{id_column}$", "iu").test(text(c.name)) && v.length > 1 && v.every((x) => Number.isInteger(x) && x >= 0) && !calc.where.some((f) => f.column === c.name); }).slice(0, 6);
}
const ROWS = "rows";
export const OTHER = "none of these";
export const amountSchema = (cols) => ({ type: "object", properties: { count: { type: "string", enum: [ROWS, ...cols.map((c) => c.name), OTHER] } }, required: ["count"] });
export function amountMessages(list, calc, cols, question) {
  const t = list.tables.find((x) => x.id === calc.source);
  return [
    { role: "system", content: "You say how an app must count what a question asks for. Write JSON only." },
    { role: "user", content: `Table “${cut(t.title, 70)}”${t.rows ? ` (${t.rows} rows)` : ""}\n${t.cols.map((c) => `  - ${c.name}${c.label && c.label !== c.name ? ` = ${cut(c.label, 60)}` : ""} (${describe(c, parts(question))})`).join("\n")}

The person asks: ${String(question).trim()}

What gives the number that is asked for?
- ${ROWS}: count the rows, when each row is one of the things that are counted
${cols.map((c) => `- ${c.name}: add up this column, when it holds how many of those things each row stands for`).join("\n")}
- ${OTHER}
Write {"count": …}.` },
  ];
}
export const amountOf = (cols, out) => cols.find((c) => c.name === out?.count) ?? null;
// What the person can choose from when a word fits nothing: the kinds of rows there are, and all rows.
// maybe: what the words may mean; then only the kinds of those columns, these first.
export function rowChoices(list, calc, maybe = []) {
  const t = list.tables.find((x) => x.id === calc.source), out = [...maybe];
  for (const c of (maybe.length ? kindsLeft(t, calc).filter((x) => maybe.some((f) => f.column === x.name)) : kindsLeft(t, calc)).sort((a, b) => a.values.length - b.values.length)) {
    const v = c.values.filter((x) => x !== null && x !== "" && !out.some((f) => f.column === c.name && f.value === x));
    if (out.length + v.length <= 12) out.push(...v.map((x) => ({ column: c.name, is: "=", value: x })));
  }
  return out;
}

// Columns that fit the question as well as the chosen one: those that share a word of the
// question with it, when nothing in the question tells them apart; and the one the model names.
export function doubles(list, calc, or, question) {
  if (!calc.columns.length) return [];
  const q = parts(question), t = list.tables.find((x) => x.id === calc.source), me = t.source.columns.find((c) => c.name === calc.columns[0]);
  const w = (c) => [...new Set([...parts(c.name), ...parts(c.label ?? "")])], asked = (x) => x.length > 2 && q.some((y) => near(x, y));
  if ([me.name, me.label].some((x) => x && parts(x).length > 1 && inside(q, parts(x)))) return []; // named in full
  const shared = w(me).filter(asked), full = parts(me.name).every((x) => asked(x) || x.length < 3 || (x.length > 3 && q.some((y) => y.startsWith(x)))), out = [];
  for (const c of t.source.columns) {
    if (c === me || c.number !== me.number || twins(t, c, me) || calc.group === c.name || calc.where?.some((f) => f.column === c.name)) continue;
    const both = shared.filter((x) => parts(c.name).some((y) => same(x, y)));
    const told = w(me).some((x) => asked(x) && !w(c).some((y) => same(x, y))) || w(c).some((x) => asked(x) && !w(me).some((y) => same(x, y)));
    if ((both.length && !told && !full) || (c.name === or && !told && !shared.length)) out.push(c.name);
  }
  // "The longest queue" is the highest: of max_queue and mean_queue the first says so itself.
  const own = (n) => STATS.filter((k) => parts(n).some((x) => rx(`^{stat_${k}}$`, "iu").test(x))), mine = calc.by === "row" ? (calc.top?.rank === "lowest" ? "min" : "max") : calc.by;
  if (["max", "min"].includes(mine) && own(me.name).includes(mine) && out.every((n) => own(n).length && !own(n).includes(mine))) return [];
  return out.length ? t.source.columns.map((c) => c.name).filter((n) => n === me.name || out.includes(n)).slice(0, 6) : [];
}
// The number columns of the same table that the question names while it does not name the one of the order: "how much
// water did the potatoes get" with yield_kg next to water_litre gave the harvest (2026-12-26). By its name, its unit or
// its readable name, which is its description when it has one.
export function otherNamed(list, calc, question) {
  const t = calc.columns.length === 1 && list.tables.find((x) => x.id === calc.source), me = t && t.source.columns.find((c) => c.name === calc.columns[0]);
  if (!me?.number || isWhen(me)) return [];
  // words that another part of the order stands for say nothing about the column: a condition, a group, the table; and
  // what the whole model is about: "how high is the rocket" does not ask for "Rocket mass". A name in full does count:
  // "how many rabbits" in "Rabbits and foxes".
  const about = [list.title, t.title, t.id].filter((x) => typeof x === "string").flatMap(parts), taken = [calc.group, ...calc.where.flatMap((f) => [f.column, f.value])].filter((x) => typeof x === "string").flatMap(parts);
  const free = parts(question).filter((w) => !taken.some((x) => same(x, w))), full = (c) => parts(c.name).some((w) => w.length > 2 && !plainWord(w) && !statWords(w)) && inside(free, parts(c.name));
  // a word behind a number is a limit or a moment: "at 60 minutes"
  const alike = bent(question), asked = parts(question).filter((w, i, all) => ![...about, ...taken].some((x) => alike(x, w)) && !/^\d/.test(all[i - 1] ?? "")), q = asked.filter((w) => w.length > 2 && !plainWord(w) && !statWords(w));
  const words = (c) => [...new Set([c.name, c.label].flatMap((x) => parts(x ?? "")))].filter((w) => w.length > 2 && !statWords(w));
  const says = (w) => q.some((x) => alike(w, x)), unit = (c) => unitsOf(c).some((re) => asked.some((x) => re.test(x)));
  if (words(me).some(says) || unit(me) || full(me)) return [];
  const mine = words(me);
  return t.source.columns.filter((c) => c !== me && c.number && !isWhen(c) && !twins(t, c, me) && c.name !== calc.group && !calc.where.some((f) => f.column === c.name)
    && (words(c).some((w) => says(w) && !mine.some((x) => same(x, w))) || unit(c) || full(c))).map((c) => c.name);
}
// A table of one row whose title carries the question ("the average working week", with now and longer): when the question
// names none of its number columns, one of them alone could be the wrong one. All of them, in their order, then. The mean,
// total or highest of one figure is that figure.
export function wholeRow(list, calc, question) {
  const t = ["value", "mean", "median", "sum", "min", "max"].includes(calc.by) && !calc.group && !calc.where.length && list.tables.find((x) => x.id === calc.source), cols = t && t.rows === 1 ? t.source.columns.filter((c) => c.number) : [];
  const alike = bent(question), q = parts(question).filter((w) => w.length > 2 && !plainWord(w) && !statWords(w));
  const named = (c) => inside(parts(question), parts(c.name)) || [c.name, c.label].flatMap((x) => parts(x ?? "")).some((w) => q.some((x) => alike(w, x)));
  return cols.length > 1 && cols.length <= 6 && cols.some((c) => c.name === calc.columns[0]) && !cols.some(named) ? cols.map((c) => c.name) : [];
}
const PLACE = ["one", "two", "three", "four", "five", "six"];
// "The first", "2", "de tweede", or a name: which of the choices an answer means; -1 when it says something else.
export function chosen(answer, choices) {
  const a = String(answer ?? "").trim().replace(/[.!?]+$/, ""), w = parts(a);
  if (!w.length || w.length > 8) return -1;
  for (let i = 0; i < Math.min(choices.length, PLACE.length); i++) if (rx(`^(?:{pick_lead}\\s+)*(?:{pick_${PLACE[i]}}|${i + 1})(?:\\s+{pick_tail})?$`, "iu").test(a)) return i;
  if (rx("^(?:{pick_lead}\\s+)*{pick_last}(?:\\s+{pick_tail})?$", "iu").test(a)) return choices.length - 1;
  if (w.length > 2 && /\?\s*$/.test(String(answer)) && rx("^{figure_ask}(?![\\p{L}\\p{N}])", "iu").test(a)) return -1; // “Welk type is Utrecht?” is a question of its own, not the choice “provincie = Utrecht”
  const full = choices.map((c, i) => [i, parts(c)]).filter(([, p]) => inside(w, p));
  if (full.length === 1) return full[0][0];
  if (w.length > 5) return -1;
  const hits = choices.map((c, i) => [i, parts(c).filter((p) => p.length > 1 && w.some((x) => same(x, p)) && choices.filter((d) => parts(d).some((y) => same(y, p))).length === 1).length]).filter(([, n]) => n);
  return hits.length === 1 ? hits[0][0] : -1;
}

// The filter as the settings of data.filter: two values of one column are either of them.
export function filterWhere(where) {
  const out = [], op = { "=": "==", not: "!=" };
  for (const f of where) {
    const twin = f.is === "=" && out.find((x) => x.column === f.column && (x.op === "==" || x.op === "in"));
    if (twin) { twin.value = [...new Set([].concat(twin.value, f.value))]; twin.op = "in"; if (twin.value.length === 1) { twin.op = "=="; [twin.value] = twin.value; } } else out.push({ column: f.column, op: op[f.is] ?? f.is, value: f.value });
  }
  return out;
}
export const filterText = (where) => filterWhere(where).map((f) => `${f.column} ${{ "==": "=", "!=": "≠", in: "=" }[f.op] ?? f.op} ${[].concat(f.value).join(" / ")}`).join(", ");
