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
// Build recipes, .qbuild files (owner, 2026-12-21; SPEC-006). A recipe builds
// an ordinary pipeline from the person's own data: it asks which data and
// which columns play which part, asks a few options, then adds the steps of
// its template with those answers filled in. The pipeline that comes out runs
// without a language model, every time with the same result; the answers are
// kept in the model file (model.recipe), so the recipe can be run again.
//
// Every step shows a card in three parts: what goes in, what happens, what
// comes out. A language model only makes the conversation richer (it checks
// the proposed columns, picks a recipe from a description, turns a rule in
// words into a condition); without one every step is a form.
//
// Pure functions, no DOM; tested in Node: tests/recipe.test.mjs.

export const FORMAT = "1.0";
const ASKS = ["data", "roles", "options", "rule", "confirm", "pick"];
const STEP_TYPES = ["ask", "build", "run"];
const TYPES = ["any", "number", "text", "date"];
const SIZES = ["XS", "S", "M", "L"];
const OPTION_TYPES = ["number", "choice", "yesno", "text", "columns", "value", "date"];
const VALUE_PICKS = ["first", "last", "positive"], DATE_PICKS = ["latest", "last_complete", "today"];
const MAX_VALUES = 200; // values offered for a "value" option
// Rows read per table for the profile: all of them, up to this many. A link
// between two tables shows only when the matching rows are among them (the
// first 200 orders are seldom those of the first 200 payments).
export const PROFILE_ROWS = 100000;

const fold = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
const missing = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));
const isNum = (v) => typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && /^\s*-?\d+([.,]\d+)?\s*$/.test(v);
// A date as ISO text: 2025-03-31 (with or without a time) or day-month-year
// (31-3-2025, 31/03/2025), as data.dates reads them; otherwise null.
export function isoDate(v) {
  if (typeof v !== "string") return null;
  let m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if (!m) { const d = v.trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/); if (d) m = [d[0], d[3], d[2].padStart(2, "0"), d[1].padStart(2, "0")]; }
  if (!m) return null;
  const s = `${m[1]}-${m[2]}-${m[3]}`, d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}
const isDate = (v) => isoDate(v) !== null;
const colName = (c) => (typeof c === "string" ? c : c?.name);

// ------------------------------------------------------------------ the file
// Check a recipe (text or object). Returns the recipe; throws one Error that
// lists every problem.
export function parseRecipe(input) {
  let r = input;
  if (typeof input === "string") {
    try { r = JSON.parse(input); } catch (e) { throw new Error(`not valid JSON: ${e.message}`); }
  }
  const errs = [];
  if (!r || typeof r !== "object" || Array.isArray(r)) throw new Error("a recipe must be a JSON object");
  if (r.qs_build !== FORMAT) errs.push(`qs_build must be "${FORMAT}"`);
  if (!/^[a-z][a-z0-9_]{1,40}$/.test(String(r.id ?? ""))) errs.push("id: lower-case letters, digits and _");
  if (!Number.isInteger(r.version) || r.version < 1) errs.push("version must be a whole number ≥ 1");
  for (const k of ["title", "goal", "group"]) if (typeof r[k] !== "string" || !r[k].trim()) errs.push(`${k} must be a non-empty text`);
  if (r.min_size !== undefined && !SIZES.includes(r.min_size)) errs.push(`min_size must be one of ${SIZES.join(", ")}`);
  if (!Array.isArray(r.words)) errs.push("words must be a list of search words");
  if (r.kind !== undefined && !["start", "recipe", "fragment"].includes(r.kind)) errs.push("kind must be start, recipe or fragment");
  if (r.any_tables && (r.tables ?? []).length) errs.push("a recipe with any_tables has no table roles");
  const tables = r.tables ?? [];
  if (!Array.isArray(tables)) errs.push("tables must be a list");
  const tabRoles = new Set(), colRoles = new Set();
  for (const [i, t] of (Array.isArray(tables) ? tables : []).entries()) {
    if (!/^[a-z][a-z0-9_]*$/.test(String(t?.role ?? ""))) { errs.push(`tables[${i}]: role must be lower-case letters, digits and _`); continue; }
    if (tabRoles.has(t.role)) errs.push(`tables[${i}]: role ${t.role} twice`);
    tabRoles.add(t.role);
    if (t.from_step && r.kind !== "fragment") errs.push(`tables[${i}]: only a fragment can work on the result of a step (from_step)`);
    if (t.same_columns_as !== undefined && !tables.slice(0, i).some((x) => x?.role === t.same_columns_as)) errs.push(`tables[${i}]: same_columns_as must name an earlier table role`);
    if (t.any_columns) continue;
    for (const [j, c] of (t.columns ?? []).entries()) {
      if (!/^[a-z][a-z0-9_]*$/.test(String(c?.role ?? ""))) { errs.push(`tables[${i}].columns[${j}]: role must be lower-case letters, digits and _`); continue; }
      const key = `${t.role}.${c.role}`;
      if (colRoles.has(key)) errs.push(`${key} twice`);
      colRoles.add(key);
      if (c.type !== undefined && !TYPES.includes(c.type)) errs.push(`${key}: type must be one of ${TYPES.join(", ")}`);
      if (c.many && c.type !== undefined && c.type !== "any" && c.type !== "number") errs.push(`${key}: a role of several columns is any or number`);
      if (c.distinct !== undefined && !(Array.isArray(c.distinct) && c.distinct.length === 2)) errs.push(`${key}: distinct must be [fewest, most]`);
    }
  }
  for (const t of Array.isArray(tables) ? tables : []) for (const c of t.columns ?? []) {
    if (c.refers && !colRoles.has(c.refers)) errs.push(`${t.role}.${c.role}: refers to ${c.refers}, which is not a column role`);
  }
  const opts = new Set();
  for (const [i, o] of (r.options ?? []).entries()) {
    if (!/^[a-z][a-z0-9_]*$/.test(String(o?.id ?? ""))) { errs.push(`options[${i}]: id must be lower-case letters, digits and _`); continue; }
    opts.add(o.id);
    if (!OPTION_TYPES.includes(o.type)) errs.push(`options.${o.id}: type must be one of ${OPTION_TYPES.join(", ")}`);
    if (o.type === "value" && !colRoles.has(o.of)) errs.push(`options.${o.id}: of must name a column role (the value is one of that column)`);
    if (o.type === "date" && o.of !== undefined && !colRoles.has(o.of)) errs.push(`options.${o.id}: of is not a column role`);
    if (o.guess !== undefined && !(colRoles.has(o.guess?.of) && Array.isArray(o.guess.rules) && o.guess.rules.every((g) => (o.choices ?? []).some((c) => (c.value ?? c) === g.value)))) errs.push(`options.${o.id}: guess needs of (a column role) and rules, each with a value of the choices`);
    if (o.pick === "last_complete" && !r.options.some((x) => x.id === o.per)) errs.push(`options.${o.id}: pick last_complete needs per, the option with the length of a period`);
    const picks = o.type === "value" ? VALUE_PICKS : o.type === "date" ? DATE_PICKS : null;
    if (picks && o.pick !== undefined && !picks.includes(o.pick)) errs.push(`options.${o.id}: pick must be one of ${picks.join(", ")}`);
    if (o.type === "choice" && !(Array.isArray(o.choices) && o.choices.length >= 2)) errs.push(`options.${o.id}: a choice needs two or more choices`);
  }
  if (!Array.isArray(r.steps) || !r.steps.length) errs.push("steps must be a non-empty list");
  const ids = new Set();
  for (const [i, s] of (Array.isArray(r.steps) ? r.steps : []).entries()) {
    if (!STEP_TYPES.includes(s?.type)) { errs.push(`steps[${i}]: type must be ${STEP_TYPES.join(", ")}`); continue; }
    if (s.type === "ask" && !ASKS.includes(s.ask)) errs.push(`steps[${i}]: ask must be one of ${ASKS.join(", ")}`);
    if (s.type === "ask" && s.ask === "options") for (const o of s.options ?? []) if (!opts.has(o)) errs.push(`steps[${i}]: no option ${o}`);
    for (const k of ["in", "does", "out"]) if (typeof s.card?.[k] !== "string" || !s.card[k].trim()) errs.push(`steps[${i}]: card.${k} must be a text`);
    if (s.type === "build") {
      if (!Array.isArray(s.pipeline) || !s.pipeline.length) errs.push(`steps[${i}]: a build step needs pipeline steps`);
      for (const [j, p] of (s.pipeline ?? []).entries()) {
        if (!/^[a-z][a-z0-9_]*$/.test(String(p?.id ?? ""))) errs.push(`steps[${i}].pipeline[${j}]: id must be lower-case letters, digits and _`);
        else if (ids.has(p.id)) errs.push(`steps[${i}].pipeline[${j}]: id ${p.id} twice`);
        else ids.add(p.id);
        if (typeof p?.module !== "string") errs.push(`steps[${i}].pipeline[${j}]: module must be a module id`);
        if (typeof p?.title !== "string" || !p.title.trim()) errs.push(`steps[${i}].pipeline[${j}]: title must be a text (it is what the person reads in the pipeline)`);
      }
    }
  }
  if (errs.length) throw new Error(`recipe ${r.id ?? "?"}: ${errs.join("; ")}`);
  return r;
}

export const tableRole = (r, role) => (r.tables ?? []).find((t) => t.role === role);
const colRole = (r, key) => { const [t, c] = String(key).split("."); return tableRole(r, t)?.columns?.find((x) => x.role === c); };
export const optionDefaults = (r) => Object.fromEntries((r.options ?? []).map((o) => [o.id, o.default ?? (o.type === "yesno" ? false : o.type === "columns" ? [] : null)]));

// ------------------------------------------------------------------ the data profile
// What the app knows of a table from its rows (up to PROFILE_ROWS): per column the type,
// distinct and missing counts, a few values, and whether it looks like a key.
// t: {columns: [name | {name, type}], rows: [[...]], total?}.
export function profileTable(name, t) {
  const rows = (t.rows ?? []).slice(0, PROFILE_ROWS);
  const cols = (t.columns ?? []).map((c, i) => {
    const vals = rows.map((r) => r[i]);
    const present = vals.filter((v) => !missing(v));
    const declared = typeof c === "object" ? c.type : undefined;
    let type = "text";
    if (declared === "number" || (present.length && present.every((v) => typeof v === "number"))) type = "number";
    else if (present.length && present.filter(isDate).length >= 0.9 * present.length) type = "date";
    else if (present.length && present.filter(isNum).length >= 0.95 * present.length) type = "number";
    const distinct = new Map(); // as text -> the value itself
    for (const v of present) { const k = String(v); if (!distinct.has(k)) distinct.set(k, v); }
    let latest = null;
    if (type === "date") for (const v of distinct.values()) { const d = isoDate(v); if (d && (latest === null || d > latest)) latest = d; }
    return {
      name: colName(c), type, missing: vals.length - present.length, distinct: distinct.size,
      unique: present.length > 1 && distinct.size === present.length,
      sample: [...distinct.keys()].slice(0, 5), values: distinct, latest,
      years: type === "number" && present.length > 0 && present.every((v) => Number.isInteger(Number(v)) && Number(v) >= 1800 && Number(v) <= 2200),
    };
  });
  return { name, rows: rows.length, total: t.total ?? null, columns: cols, sampleRows: rows };
}

// Several tables, and the links between them: a column whose values are
// found among the values of a key column of another table (an order number
// in the payments that is an order in the orders).
export function profileData(tables) {
  const list = Object.entries(tables).map(([n, t]) => (t?.columns?.[0]?.values ? t : profileTable(n, t)));
  const links = [];
  for (const a of list) for (const b of list) {
    if (a === b) continue;
    for (const ca of a.columns) for (const cb of b.columns) {
      if (!cb.unique || ca.distinct < 2 || (ca.type === "number") !== (cb.type === "number")) continue;
      let found = 0;
      for (const v of ca.values.keys()) if (cb.values.has(v)) found++;
      const overlap = found / ca.values.size;
      if (overlap >= 0.5) links.push({ from: { table: a.name, column: ca.name }, to: { table: b.name, column: cb.name }, overlap: Math.round(overlap * 1000) / 1000 });
    }
  }
  return { tables: list, links };
}

// ------------------------------------------------------------------ matching roles to columns
function nameScore(col, hints) {
  const c = fold(col), cw = words(col);
  let best = 0;
  for (const h of hints ?? []) {
    const f = fold(h);
    if (c === f || c.replace(/[^a-z0-9]/g, "") === f.replace(/[^a-z0-9]/g, "")) best = Math.max(best, 3);
    else if (words(h).every((w) => cw.includes(w))) best = Math.max(best, 2);
    else if (words(h).some((w) => w.length > 2 && cw.includes(w))) best = Math.max(best, 1);
  }
  return best;
}
const typeFits = (want, have) => !want || want === "any" || want === have || (want === "date" && have === "text");
// The same for a column of the profile: a column of years (2019, 2020) can
// also play the part of a date.
export const fitsType = (want, col) => typeFits(want, col.type) || (want === "date" && !!col.years);

// A column a model can use: not a date, not a key or a free text, and not the
// same value everywhere.
const MAX_LEVELS = 30;
const usable = (x) => x.type !== "date" && x.distinct > 1 && (x.type === "number" ? !(x.unique && /(^|[^a-z])(id|nr|no|number|code|key)$/i.test(x.name)) : x.distinct <= MAX_LEVELS);

// A role may ask for a column with few or many different values (groups: [2, 30]).
const inRange = (c, x) => !c.distinct || (x.distinct >= c.distinct[0] && x.distinct <= c.distinct[1]);

// Two tables with the same columns (files of several months): at least 80% of
// the column names of the smaller one are in the other.
export function sameColumns(a, b) {
  const A = a.columns.map((c) => fold(c.name)), B = new Set(b.columns.map((c) => fold(c.name)));
  return A.filter((n) => B.has(n)).length >= 0.8 * Math.min(A.length, B.size);
}

// Propose a column for every column role of one table role. used: columns
// already taken. Returns {roles: {"table.role": column | [columns]}, score}.
function proposeTable(r, trole, prof, links, tableMap) {
  const t = tableRole(r, trole);
  const out = {}, used = new Set();
  let score = 0, keyCol = null;
  if (t.any_columns) {
    out[`${trole}.*`] = prof.columns.map((c) => c.name);
    return { roles: out, score: 1 };
  }
  // Required roles choose first; a role marked last takes what the others left.
  const turn = (c) => (c.last ? 2 : c.optional ? 1 : 0);
  const order = [...(t.columns ?? [])].sort((a, b) => turn(a) - turn(b));
  for (const c of order) {
    const key = `${trole}.${c.role}`;
    // shared: this role may take columns that play another part too.
    const free = prof.columns.filter((x) => (c.shared ? x.name !== keyCol : !used.has(x.name)) && fitsType(c.type, x) && (c.type !== "date" || mayBeDate(x)) && (!c.model_input || usable(x)));
    const take = (n) => { if (!c.shared) used.add(n); if (c.key) keyCol = n; };
    const cands = free.map((x) => {
      let s = nameScore(x.name, [...(c.hints ?? []), c.role, c.title]) * 2;
      if (c.key && x.unique) s += 1;
      if (c.refers) {
        const [rt, rc] = c.refers.split(".");
        const target = tableMap[rt];
        if (target && links.some((l) => l.from.table === prof.name && l.from.column === x.name && l.to.table === target)) s += 3;
        void rc;
      }
      if (c.type && c.type !== "any" && x.type === c.type) s += 0.5;
      return { x, s };
    }).filter((z) => z.s >= 2 && inRange(c, z.x)).sort((a, b) => b.s - a.s);
    if (c.pick) continue; // the person chooses; never proposed
    // No name says it: take the first column of the right type and number of values.
    if (!cands.length && c.fallback) {
      const x = free.find((y) => (c.type !== "date" || y.type === "date" || y.years) && inRange(c, y) && (c.type || !y.unique));
      if (x) { out[key] = c.many ? [x.name] : x.name; take(x.name); score += 0.5; continue; }
    }
    if (c.many) {
      let all = cands.map((z) => z.x.name);
      if (!all.length && c.default_all) all = free.filter((x) => inRange(c, x)).map((x) => x.name);
      if (all.length) { out[key] = all; all.forEach(take); score += 2; }
      continue;
    }
    if (cands.length) { out[key] = cands[0].x.name; take(cands[0].x.name); score += cands[0].s; }
  }
  return { roles: out, score };
}

// Which data table plays which table role, and which column which column
// role: the best assignment over every way to place the tables. Returns
// {tables: {role: name}, roles, missing: [required roles without a column],
// missingTables, score, fits, open}. open: every table is there and every
// role without a column has columns of its type to choose from, so the person
// can fill in what the names did not say.
export function matchRecipe(r, profile) {
  const tabs = profile.tables;
  const roles = r.tables ?? [];
  if (!roles.length) return { tables: {}, roles: {}, missing: [], missingTables: [], score: 0, fits: true };
  let best = null;
  const names = tabs.map((t) => t.name);
  const assign = (i, used, map) => {
    if (i === roles.length) { consider({ ...map }); return; }
    const role = roles[i];
    const like = role.same_columns_as ? tabs.find((t) => t.name === map[role.same_columns_as]) : null;
    for (const n of names) if (!used.has(n) && (role.from_step || !n.startsWith("step:")) && (!role.same_columns_as || (like && sameColumns(tabs.find((t) => t.name === n), like)))) { used.add(n); map[role.role] = n; assign(i + 1, used, map); used.delete(n); delete map[role.role]; }
    assign(i + 1, used, map); // left out: a missing table if it is not optional
  };
  const candidates = (key, map) => { const c = colRole(r, key), t = tabs.find((x) => x.name === map[key.split(".")[0]]); return t?.columns.some((x) => fitsType(c.type, x)); };
  const consider = (map) => {
    let score = 0;
    const out = {}, miss = [];
    for (const role of roles) {
      const n = map[role.role];
      if (!n) continue;
      const p = proposeTable(r, role.role, tabs.find((t) => t.name === n), profile.links, map);
      Object.assign(out, p.roles); score += p.score;
    }
    const missingTables = roles.filter((t) => !t.optional && !map[t.role]).map((t) => t.role);
    for (const t of roles) {
      if (!map[t.role]) continue;
      for (const c of t.columns ?? []) if (!c.optional && !c.pick && out[`${t.role}.${c.role}`] === undefined) miss.push(`${t.role}.${c.role}`);
    }
    const res = { tables: map, roles: out, missing: miss, missingTables, score: score - 100 * missingTables.length - miss.reduce((a, k) => a + (candidates(k, map) ? 5 : 10), 0) };
    if (!best || res.score > best.score) best = res;
  };
  assign(0, new Set(), {});
  best.fits = !best.missing.length && !best.missingTables.length;
  best.open = !best.missingTables.length && best.missing.every((k) => candidates(k, best.tables));
  return best;
}

// Why a recipe does not fit, in words: "needs a second table", "needs a
// number column for the amount".
export function whyNot(r, match, profile) {
  if (match.missingTables.length) {
    const need = (r.tables ?? []).filter((t) => !t.optional).length;
    if (profile.tables.length < need) return `needs ${need} tables (${(r.tables ?? []).filter((t) => !t.optional).map((t) => t.title ?? t.role).join(" and ")})`;
    if (match.missingTables.some((t) => tableRole(r, t)?.same_columns_as)) return "needs tables with the same columns";
    return `needs ${match.missingTables.map((t) => tableRole(r, t)?.title ?? t).join(" and ")}`;
  }
  if (match.missing.length) {
    const c = colRole(r, match.missing[0]);
    return `no column found for ${(c?.title ?? match.missing[0]).toLowerCase()}${c?.type && c.type !== "any" ? ` (${c.type})` : ""}`;
  }
  return "";
}

// ------------------------------------------------------------------ suggestions
// How well a recipe fits, 0 to 1 and a little: the mean over its column roles
// of how sure each match is (so a recipe with many roles has no head start; an
// optional role without a column counts half), plus the share of the chosen
// tables it uses.
export function fitScore(r, match, profile) {
  let sum = 0, n = 0;
  for (const t of r.tables ?? []) {
    if (!match.tables[t.role]) continue;
    const prof = profile.tables.find((x) => x.name === match.tables[t.role]);
    if (t.same_columns_as) { n += 1; sum += 1; } // the same columns: what the recipe is for
    for (const c of t.columns ?? []) {
      const got = match.roles[`${t.role}.${c.role}`];
      const w = c.optional ? 0.5 : 1;
      n += w;
      if (got === undefined) continue;
      const col = prof.columns.find((x) => x.name === [].concat(got)[0]);
      const name = nameScore(col.name, [...(c.hints ?? []), c.role, c.title]);
      sum += w * Math.min(1, name / 3 * 0.8 + (c.type && c.type !== "any" && c.type === col.type ? 0.2 : 0) + (c.refers && name ? 0.2 : 0));
    }
  }
  const used = new Set(Object.values(match.tables)).size;
  return (n ? sum / n : 0.3) + 0.5 * used / Math.max(1, profile.tables.length);
}

const wordScore = (r, text) => {
  const q = ` ${words(text).join(" ")} `;
  if (!q.trim()) return 0;
  let s = 0;
  for (const w of [...(r.words ?? []), r.title, r.group]) {
    const f = words(w).join(" ");
    if (f && q.includes(` ${f} `)) s += f.includes(" ") ? 3 : 2;
  }
  return s;
};

// A quick look before the recipe runs, from the profile alone: how many
// order numbers are found, how many rows look like duplicates.
export function preview(r, match, profile) {
  const p = r.preview;
  if (!p || !match.fits) return null;
  if (p.kind === "link") {
    const [ft, fc] = p.from.split("."), [tt, tc] = p.to.split(".");
    const from = match.roles[`${ft}.${fc}`], to = match.roles[`${tt}.${tc}`];
    const l = profile.links.find((x) => x.from.table === match.tables[ft] && x.from.column === from && x.to.table === match.tables[tt] && x.to.column === to);
    if (!l) return null;
    return fill(p.text, { overlap: `${Math.round(l.overlap * 100)}%` });
  }
  if (p.kind === "duplicates") {
    const t = profile.tables.find((x) => x.name === match.tables[p.table]);
    if (!t) return null;
    const cols = [].concat(match.roles[`${p.table}.${p.columns}`] ?? []).map((c) => t.columns.findIndex((x) => x.name === c)).filter((i) => i >= 0);
    if (!cols.length || !t.sampleRows) return null;
    const seen = new Set();
    let dup = 0;
    for (const row of t.sampleRows) {
      const k = cols.map((i) => words(row[i]).join(" ")).join("|");
      if (seen.has(k)) dup++; else seen.add(k);
    }
    return fill(p.text, { duplicates: String(dup), rows: String(t.sampleRows.length) });
  }
  if (p.kind === "rows") {
    const t = profile.tables.find((x) => x.name === match.tables[p.table]);
    return t ? fill(p.text, { rows: String(t.total ?? t.rows) }) : null;
  }
  return null;
}

// The recipes for this data: the best three, and all of them by group, those
// that do not fit with the reason. text: what the person wrote (optional). A
// recipe whose columns were not all recognised (open) can be chosen too; it is
// among the best only when the words ask for it.
export function suggest(recipes, profile, { text = "" } = {}) {
  const usable = recipes.filter((r) => r.kind !== "start");
  const scored = usable.map((r) => {
    const match = matchRecipe(r, profile);
    const ws = wordScore(r, text);
    return { recipe: r, match, fits: match.fits, open: match.open, words: ws, score: fitScore(r, match, profile) + ws, why: match.fits ? "" : whyNot(r, match, profile), preview: preview(r, match, profile) };
  });
  const top = scored.filter((x) => x.fits || (x.open && x.words > 0)).sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title)).slice(0, 3);
  const groups = [];
  for (const x of [...scored].sort((a, b) => a.recipe.title.localeCompare(b.recipe.title))) {
    let g = groups.find((y) => y.group === x.recipe.group);
    if (!g) groups.push(g = { group: x.recipe.group, items: [] });
    g.items.push(x);
  }
  groups.sort((a, b) => a.group.localeCompare(b.group));
  return { top, groups };
}

// What a recipe needs, one line per table, for a list of recipes: its columns,
// the optional ones apart.
export function needs(r) {
  const names = (l) => l.map((c) => `${c.title}${c.type && c.type !== "any" ? ` (${c.type})` : ""}`).join(", ");
  return (r.tables ?? []).map((t) => {
    const cols = t.columns ?? [], must = cols.filter((c) => !c.optional), may = cols.filter((c) => c.optional);
    return `${t.title ?? t.role}${t.optional ? " (optional)" : ""}: ${[must.length ? names(must) : "", may.length ? `optional ${names(may)}` : ""].filter(Boolean).join("; ") || "any columns"}`;
  });
}

// Another form of the same word: "factuur" and "facturen".
const alike = (w, h) => { let n = 0; while (n < w.length && w[n] === h[n]) n++; return n >= Math.max(5, Math.ceil(0.65 * w.length)); };
// The recipes as a catalogue: all of them, or those that fit the words (a
// search word also counts inside a title, goal or need, and in another form),
// by group.
export function catalogue(recipes, text = "") {
  const q = words(text), all = recipes.filter((r) => r.kind !== "start");
  const found = new Set(q.length ? findRecipes(recipes, text).map((x) => x.recipe.id) : all.map((r) => r.id));
  if (q.length) for (const r of all) {
    const hay = words([r.title, r.goal, r.group, ...(r.words ?? []), ...needs(r)].join(" "));
    if (q.every((w) => hay.some((h) => h.includes(w) || alike(w, h)))) found.add(r.id);
  }
  const groups = new Map();
  for (const r of all.filter((x) => found.has(x.id)).sort((a, b) => a.group.localeCompare(b.group) || a.title.localeCompare(b.title))) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
  return [...groups].map(([group, items]) => ({ group, items }));
}

// Recipes ranked for a question without data ("find duplicate customers"):
// for the assistant's find_recipes and the describe box.
export function findRecipes(recipes, text) {
  return recipes.filter((r) => r.kind !== "start").map((r) => ({ recipe: r, score: wordScore(r, text) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title));
}

// ------------------------------------------------------------------ texts
// Fill {name} placeholders from vars; {col:table.role} and the like are
// filled by the caller's vars too (fillCard builds them). Unknown names stay.
export function fill(text, vars) {
  return String(text ?? "").replace(/\{([a-z_]+(?::[A-Za-z0-9_.@*]+)?)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
}

const listText = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

// The variables a card or a template may use: {data:role}, {col:table.role},
// {opt:id}, {rows:step.output} (after a run), {n:role} (rows in the data).
export function cardVars(r, run, { results = {}, profile = null } = {}) {
  const v = {};
  for (const [role, name] of Object.entries(run.answers.tables)) {
    v[`data:${role}`] = name;
    const p = profile?.tables.find((t) => t.name === name);
    if (p) v[`n:${role}`] = (p.total ?? p.rows).toLocaleString("en");
  }
  for (const t of r.tables ?? []) if (!v[`data:${t.role}`]) v[`data:${t.role}`] = (t.title ?? t.role).toLowerCase();
  for (const [k, c] of Object.entries(run.answers.roles)) v[`col:${k}`] = Array.isArray(c) ? listText(c) : c;
  for (const t of r.tables ?? []) for (const c of t.columns ?? []) if (!v[`col:${t.role}.${c.role}`]) v[`col:${t.role}.${c.role}`] = (c.title ?? c.role).toLowerCase();
  for (const [k, x] of Object.entries(run.answers.options)) v[`opt:${k}`] = Array.isArray(x) ? listText(x) : typeof x === "boolean" ? (x ? "yes" : "no") : x;
  for (const [k, t] of Object.entries(results)) v[`rows:${k}`] = Number(t?.num_rows ?? t?.rows?.length ?? t?.rows ?? t).toLocaleString("en");
  v.rules = String(run.answers.rules.length);
  return v;
}

// A placeholder that is not known yet (the rows of a step before the run)
// shows as an ellipsis.
export function stepCard(r, step, run, ctx = {}) {
  const v = cardVars(r, run, ctx);
  const f = (t) => fill(t, v).replace(/\{[a-z_]+:[A-Za-z0-9_.@*]+\}/g, "…");
  return { title: f(step.title ?? r.title), in: f(step.card.in), does: f(step.card.does), out: f(step.card.out) };
}

// ------------------------------------------------------------------ conditions
// A step or a list item may carry "if": "has:payments.card", "opt:anomaly",
// "!has:...", several joined by " and ".
export function holds(cond, answers) {
  if (cond === undefined || cond === null || cond === "") return true;
  return String(cond).split(/\s+and\s+/).every((part) => {
    const neg = part.startsWith("!"), p = neg ? part.slice(1) : part;
    const [kind, arg] = p.split(":");
    let ok;
    if (kind === "has") {
      const v = arg.includes(".") ? answers.roles[arg] : answers.tables[arg];
      ok = Array.isArray(v) ? v.length > 0 : !!v;
    }
    else if (kind === "opt") { const [id, val] = arg.split("="); const x = answers.options[id]; ok = val === undefined ? !!x && !(Array.isArray(x) && !x.length) && x !== "none" : String(x) === val; }
    else if (kind === "rules") ok = answers.rules.length > 0;
    else throw new Error(`unknown condition ${part}`);
    return neg ? !ok : ok;
  });
}

// ------------------------------------------------------------------ building the pipeline
// The columns a step gives, each with where it came from ({table, column}),
// for the few modules a recipe uses before it names a column; other modules
// pass their input's columns on.
function columnsOut(step, cols) {
  const p = step.params ?? {};
  const own = (name) => ({ name, from: null });
  switch (step.module) {
    case "data.join": {
      const L = cols(step.inputs?.left) ?? [], R = cols(step.inputs?.right) ?? [];
      const on = p.on ?? [], lo = p.left_on ?? [], ro = p.right_on ?? [];
      const same = new Set(on.length ? on : lo.filter((x, i) => x === ro[i]));
      const out = [...L];
      const names = new Set(L.map((c) => c.name));
      if (["semi", "anti"].includes(p.how)) return out;
      for (const c of R) {
        if (same.has(c.name)) continue;
        const name = names.has(c.name) ? `${c.name}${p.suffix ?? "_right"}` : c.name;
        out.push({ ...c, name }); names.add(name);
      }
      return out;
    }
    case "data.compute": return [...(cols(step.inputs?.data) ?? []).filter((c) => c.name !== p.name), own(p.name)];
    case "data.window": return [...(cols(step.inputs?.data) ?? []), own(p.into || `${p.function}_${p.column}`)];
    case "stats.aggregate": return [...(p.group_by ?? []).map((g) => (cols(step.inputs?.data) ?? []).find((c) => c.name === g) ?? own(g)),
      ...(p.aggregates ?? [{ fn: "count" }]).map((a) => own(a.name || (a.column ? `${a.fn}_${a.column}` : a.fn)))];
    case "data.rank": return [...(cols(step.inputs?.data) ?? []), own(p.into || `${p.method ?? "rank"}_${p.column}`)];
    case "data.recode": case "data.text": return p.into ? [...(cols(step.inputs?.data) ?? []), own(p.into)] : cols(step.inputs?.data) ?? [];
    case "data.dates": { const pre = p.prefix || `${p.column}_`; return [...(cols(step.inputs?.data) ?? []), ...(p.parts ?? []).map((x) => own(`${pre}${x}`)), ...(p.difference_to ? [own(`days_${p.column}_to_${p.difference_to}`)] : [])]; }
    case "ml.anomaly": return [...(cols(step.inputs?.data) ?? []), own("anomaly_score"), own("anomaly")];
    case "data.select": return (cols(step.inputs?.data) ?? []).filter((c) => !(p.columns ?? []).length || p.columns.includes(c.name));
    default: return cols(step.inputs?.data) ?? cols(Object.values(step.inputs ?? {})[0]) ?? [];
  }
}

// Fill a template value: a text that is one placeholder becomes the value
// itself (a number stays a number, a list of columns a list); a text with
// placeholders inside gets them as text; lists drop items whose "if" fails.
const PLACE = /\{(item|[a-z_]+:[A-Za-z0-9_.@*]+)\}/g;
function fillValue(x, ctx) {
  if (typeof x === "string") {
    const one = x.match(/^\{(item|[a-z_]+:[A-Za-z0-9_.@*]+)\}$/);
    if (one) return lookup(one[1], ctx);
    return x.replace(PLACE, (m, k) => { const v = lookup(k, ctx); return Array.isArray(v) ? v.join(", ") : String(v); });
  }
  if (Array.isArray(x)) {
    const out = [];
    for (const item of x) {
      if (item && typeof item === "object" && !Array.isArray(item) && "if" in item && !holds(item.if, ctx.answers)) continue;
      if (item && typeof item === "object" && item.$rules) { out.push(...ctx.answers.rules.map((rule) => ({ ...rule }))); continue; }
      // {"$each": "{col:t.values}", "do": {...{item}...}}: one item per value.
      if (item && typeof item === "object" && "$each" in item) {
        for (const v of [].concat(fillValue(item.$each, ctx) ?? [])) out.push(fillValue(item.do, { ...ctx, item: v }));
        continue;
      }
      const v = fillValue(item, ctx);
      if (Array.isArray(v) && typeof item === "string" && /^\{[^}]+\}$/.test(item)) out.push(...v); else out.push(v);
    }
    return out;
  }
  if (x && typeof x === "object") {
    const o = {};
    for (const [k, v] of Object.entries(x)) if (k !== "if") o[k] = fillValue(v, ctx);
    return o;
  }
  return x;
}

// A column as an expression names it: in backticks when its name is not a
// plain word ("Order amount").
export const exprName = (c) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(c) && !RESERVED.has(c) ? c : `\`${c}\``);
const RESERVED = new Set(["and", "or", "not", "in", "if", "else", "is", "True", "False", "None", "true", "false", "null"]);
function lookup(k, ctx) {
  if (k === "item") { if (ctx.item === undefined) throw new Error("{item} is only known inside $each"); return ctx.item; }
  const [kind, arg] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)];
  const a = ctx.answers;
  if (kind === "opt") { if (!(arg in a.options)) throw new Error(`no option ${arg}`); return a.options[arg]; }
  if (kind === "data") { if (!a.tables[arg]) throw new Error(`no data for ${arg}`); return a.tables[arg]; }
  // {columns:table}: every column of the table.
  if (kind === "columns") return (ctx.columns(ctx.sources[arg]?.split(".")[0]) ?? []).map((c) => c.name);
  // {expr:table.role@step}: the column as an expression names it, in backticks
  // when its name is not a plain word ("Order amount").
  if (kind === "expr") {
    const c = lookup(`col:${arg}`, ctx);
    return Array.isArray(c) ? c.map(exprName) : exprName(c);
  }
  if (kind === "col") {
    const [role, at] = arg.split("@");
    const col = a.roles[role];
    if (col === undefined) throw new Error(`no column for ${role}`);
    if (!at) return col;
    // The name the column has after step `at` (a join may have added a suffix).
    const cols = ctx.columns(ctx.idOf(at));
    const tab = a.tables[role.split(".")[0]];
    const find = (c) => cols?.find((x) => x.from && x.from.table === tab && x.from.column === c)?.name ?? c;
    return Array.isArray(col) ? col.map(find) : find(col);
  }
  throw new Error(`unknown placeholder {${k}}`);
}

// The pipeline steps a recipe adds with these answers. existing: the ids
// already in the pipeline; sourceFor(dataName) -> {module, version, params}
// for a step that reads named data; versionOf(moduleId) -> its version;
// profile: the data profile (for the columns a join renames). Returns
// {steps, ids: {template id: step id}, sources: {table role: step id},
// ruleColumns: the columns the rules step reads, or null}.
export function materialise(r, answers, { existing = [], sourceFor, versionOf = () => undefined, profile = null } = {}) {
  const used = new Set(existing);
  const unique = (base) => { let b = String(base).replace(/[^A-Za-z0-9_-]+/g, "_") || "step"; if (!used.has(b)) { used.add(b); return b; } for (let i = 2; ; i++) if (!used.has(`${b}_${i}`)) { used.add(`${b}_${i}`); return `${b}_${i}`; } };
  const steps = [], ids = {}, sources = {}, outCols = {};
  let ruleColumns = null;
  const colsOf = (ref) => { if (!ref) return null; return outCols[String(ref).split(".")[0]] ?? null; };
  const source = (role) => {
    if (sources[role]) return sources[role];
    const name = answers.tables[role];
    if (!name) throw new Error(`no data chosen for ${role}`);
    // A table that is the result of a step already in the pipeline
    // ("step:<id>.<output>", for a fragment): no source step.
    if (name.startsWith("step:")) {
      const p = profile?.tables.find((t) => t.name === name);
      const sid = name.slice(5).split(".")[0];
      outCols[sid] = p ? p.columns.map((c) => ({ name: c.name, from: { table: name, column: c.name } })) : [];
      return (sources[role] = name.slice(5));
    }
    const k = sourceFor(name);
    const id = unique(name);
    steps.push({ id, module: k.module, version: k.version, title: `Read ${name}`, params: { data: name, ...(k.params ?? {}) } });
    const p = profile?.tables.find((t) => t.name === name);
    outCols[id] = p ? p.columns.map((c) => ({ name: c.name, from: { table: name, column: c.name } })) : [];
    return (sources[role] = id);
  };
  const ref = (x) => {
    for (const alt of String(x).split("|")) {
      if (alt.startsWith("@")) { const role = alt.slice(1); if (answers.tables[role]) { const s = source(role); return s.includes(".") ? s : `${s}.data`; } continue; }
      const [tid, out] = alt.split(".");
      if (ids[tid]) return `${ids[tid]}.${out ?? "data"}`;
    }
    return null;
  };
  const ctx = { answers, sources, columns: (id) => outCols[id], idOf: (tid) => ids[tid] ?? tid };
  for (const s of r.steps) {
    if (s.type !== "build" || !holds(s.if, answers)) continue;
    for (const t of s.pipeline) {
      if (!holds(t.if, answers)) continue;
      const inputs = {};
      let skip = false;
      for (const [k, v] of Object.entries(t.inputs ?? {})) {
        const free = String(v).endsWith("?"); // an input that may be left out
        const x = ref(free ? v.slice(0, -1) : v);
        if (!x) { if (free) continue; skip = true; break; }
        inputs[k] = x;
      }
      if (skip) continue; // what it reads was left out
      if (JSON.stringify(t.params ?? {}).includes('"$rules"')) ruleColumns = (colsOf(inputs.data ?? Object.values(inputs)[0]) ?? []).map((c) => c.name);
      const id = unique(t.id);
      ids[t.id] = id;
      const step = { id, module: t.module, version: t.version ?? versionOf(t.module), title: fill(t.title, cardVars(r, { answers })) };
      if (Object.keys(inputs).length) step.inputs = inputs;
      step.params = fillValue(t.params ?? {}, ctx);
      steps.push(step);
      outCols[id] = columnsOut(step, (refx) => colsOf(refx));
    }
  }
  return { steps, ids, sources, ruleColumns };
}

// The columns a rule of one's own may use: those of the table the rules step
// reads, with the answers so far (for the rule form and the language model).
export function ruleColumns(r, answers, opts) {
  try { return materialise(r, { ...answers, rules: [] }, opts).ruleColumns ?? []; } catch { return []; }
}

// ------------------------------------------------------------------ values and dates
// The values a "value" option offers: those of the column it is about, numbers
// from small to large, text by name. Empty without a profile or a column.
export function valueChoices(r, o, answers, profile) {
  const col = [].concat(answers.roles[o.of] ?? [])[0];
  const c = profile?.tables.find((t) => t.name === answers.tables[o.of.split(".")[0]])?.columns.find((x) => x.name === col);
  if (!c) return [];
  const list = [...c.values.values()];
  list.sort((a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "en", { numeric: true })));
  return list.length > MAX_VALUES ? [] : list; // too many to choose from: typed
}

// A choice may guess its default from the data: guess {of: column role, rules:
// [{value, max_distinct?, type?, pattern?}]}; the first rule that holds for
// the column gives the value (a pattern holds when half of the values fit it).
function guessed(o, answers, profile) {
  const col = [].concat(answers.roles[o.guess.of] ?? [])[0];
  const c = profile?.tables.find((t) => t.name === answers.tables[o.guess.of.split(".")[0]])?.columns.find((x) => x.name === col);
  if (!c) return undefined;
  const share = (re) => { let n = 0; for (const v of c.values.keys()) if (re.test(v.trim())) n++; return n / Math.max(1, c.values.size); };
  return o.guess.rules.find((g) => (g.max_distinct === undefined || c.distinct <= g.max_distinct) && (!g.type || g.type === c.type) && (!g.pattern || share(new RegExp(g.pattern, "i")) >= 0.5))?.value;
}

// The last day of the last complete period (per: week, month, quarter or year) in
// dates: the last period counts as incomplete when its last date comes earlier in the
// period than in every one of the (at most 12) periods before it, at least three; then
// the day before it begins. Else the last date itself.
const DAY = 86400000;
function periodStart(iso, per) {
  const t = new Date(`${iso}T00:00:00Z`), y = t.getUTCFullYear(), m = t.getUTCMonth();
  if (per === "week") return t.getTime() - ((t.getUTCDay() + 6) % 7) * DAY;
  return Date.UTC(y, per === "year" ? 0 : per === "quarter" ? m - (m % 3) : m, 1);
}
export function lastComplete(dates, per = "month") {
  const last = new Map(); // start of the period -> its last date, in days from the start
  let latest = null;
  for (const v of dates) {
    const d = isoDate(v);
    if (!d) continue;
    if (latest === null || d > latest) latest = d;
    const s = periodStart(d, per), n = (Date.parse(`${d}T00:00:00Z`) - s) / DAY;
    if (!(last.get(s) >= n)) last.set(s, n);
  }
  const starts = [...last.keys()].sort((a, b) => a - b), end = starts.pop(), before = starts.slice(-12).map((s) => last.get(s));
  return before.length >= 3 && last.get(end) < Math.min(...before) ? new Date(end - DAY).toISOString().slice(0, 10) : latest;
}
const proposedDate = (o, answers, profile) => {
  const col = o.of && answers.roles[o.of];
  const c = col && profile?.tables.find((t) => t.name === answers.tables[o.of.split(".")[0]])?.columns.find((x) => x.name === col);
  if (!c?.latest) return null;
  return o.pick === "last_complete" ? lastComplete(c.values.values(), answers.options[o.per]) : o.pick === "latest" ? c.latest : null;
};

// Fill the value and date options of a question that have no answer yet, or
// one the column does not have (another column was chosen since).
const YES = ["1", "yes", "y", "true"]; // other languages: the option's own list `positive`
export function fillDefaults(r, run, profile, today = new Date().toISOString().slice(0, 10)) {
  const s = currentStep(r, run);
  if (s?.type !== "ask" || s.ask !== "options") return run;
  const options = { ...run.answers.options };
  for (const id of s.options ?? []) {
    const o = r.options.find((x) => x.id === id);
    if (o.type === "value") {
      const list = valueChoices(r, o, run.answers, profile);
      if (!list.length || list.some((v) => v === options[id])) continue;
      options[id] = o.pick === "last" ? list.at(-1) : o.pick === "positive" ? list.find((v) => [...YES, ...(o.positive ?? [])].includes(fold(v))) ?? list.at(-1) : list[0];
    } else if (o.guess && !(run.given ?? []).includes(id)) {
      const g = guessed(o, run.answers, profile);
      if (g !== undefined) options[id] = g;
    } else if (o.type === "date" && !options[id]) {
      options[id] = proposedDate(o, { ...run.answers, options }, profile) || today;
    }
  }
  return { ...run, answers: { ...run.answers, options } };
}

// ------------------------------------------------------------------ the run
// A recipe in progress: which step, and the answers so far. Steps whose "if"
// fails are passed over; an optional question can be skipped.
export function startRun(r, { tables = {}, roles = {}, options = {}, rules = [] } = {}) {
  const run = { recipe: r.id, version: r.version, at: 0, answers: { tables: { ...tables }, roles: { ...roles }, options: { ...optionDefaults(r), ...options }, rules: [...rules] }, given: Object.keys(options), done: false, cancelled: false, built: null, next: null };
  return skipOver(r, run);
}

function skipOver(r, run) {
  while (run.at < r.steps.length && !holds(r.steps[run.at].if, run.answers)) run.at++;
  if (run.at >= r.steps.length) run.done = true;
  return run;
}

export const currentStep = (r, run) => (run.done || run.cancelled ? null : r.steps[run.at]);

// Record the answer to the current question (or that a build or run step is
// done) and move on. Throws a readable error for an answer that does not fit.
// profile (optional) checks the value options against the column's own values.
export function answer(r, run, value, { profile = null } = {}) {
  const s = currentStep(r, run);
  if (!s) throw new Error("this recipe is finished");
  const a = structuredClone(run.answers), given = [...(run.given ?? [])]; // given: the options the person answered
  if (s.type === "ask") {
    if (s.ask === "data" && r.any_tables) {
      const list = [].concat(value?.tables ?? value ?? []).map(String).filter(Boolean);
      if (!list.length) throw new Error("choose at least one table of data");
      a.tables = Object.fromEntries([...new Set(list)].map((n) => [n, n]));
    } else if (s.ask === "data") {
      for (const t of r.tables ?? []) {
        if (value?.[t.role]) a.tables[t.role] = String(value[t.role]);
        else if (!t.optional) throw new Error(`choose the data for ${(t.title ?? t.role).toLowerCase()}`);
        else delete a.tables[t.role];
      }
      const names = Object.values(a.tables);
      if (new Set(names).size < names.length) throw new Error("choose different data for each table");
    } else if (s.ask === "roles") {
      for (const t of r.tables ?? []) {
        if (!a.tables[t.role]) { for (const k of Object.keys(a.roles)) if (k.startsWith(`${t.role}.`)) delete a.roles[k]; continue; }
        if (t.any_columns) { a.roles[`${t.role}.*`] = value?.[`${t.role}.*`] ?? a.roles[`${t.role}.*`] ?? []; continue; }
        for (const c of t.columns ?? []) {
          const key = `${t.role}.${c.role}`, v = value?.[key];
          const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
          if (empty && !c.optional) throw new Error(`choose a column for ${(c.title ?? c.role).toLowerCase()}`);
          if (empty) delete a.roles[key]; else a.roles[key] = c.many ? [].concat(v).map(String) : String(v);
        }
        // One column in two parts (a pivot table of regions by region): said here, before a run fails on it.
        for (const c of (t.columns ?? []).filter((x) => x.many && !x.shared)) for (const o of (t.columns ?? []).filter((x) => !x.many && !x.shared)) {
          const many = a.roles[`${t.role}.${c.role}`], v = a.roles[`${t.role}.${o.role}`];
          if (v !== undefined && many?.length === 1 && many[0] === v) throw new Error(`${o.title ?? o.role}: choose another column; ${v} is already used for “${c.title ?? c.role}”`);
        }
      }
    } else if (s.ask === "options") {
      for (const id of s.options ?? []) {
        const o = (r.options ?? []).find((x) => x.id === id);
        if (!(id in (value ?? {}))) continue;
        let v = value[id];
        if (o.type === "number") {
          v = Number(v);
          if (!Number.isFinite(v)) throw new Error(`${o.title}: give a number`);
          if (o.min !== undefined && v < o.min) throw new Error(`${o.title}: at least ${o.min}`);
          if (o.max !== undefined && v > o.max) throw new Error(`${o.title}: at most ${o.max}`);
        } else if (o.type === "choice") {
          const hit = o.choices.find((c) => String(c.value ?? c) === String(v)); // a form gives every value as text
          if (!hit) throw new Error(`${o.title}: choose one of ${o.choices.map((c) => c.value ?? c).join(", ")}`);
          v = hit.value ?? hit;
        } else if (o.type === "yesno") v = v === true || v === "yes" || v === "true";
        else if (o.type === "columns") v = [].concat(v ?? []).map(String);
        else if (o.type === "value") {
          const list = valueChoices(r, o, a, profile);
          const hit = list.find((x) => String(x) === String(v));
          if (list.length && hit === undefined) throw new Error(`${o.title}: ${v === "" || v === null ? "choose a value" : `“${v}” is not a value of ${a.roles[o.of]}`}; choose one of ${list.slice(0, 12).join(", ")}${list.length > 12 ? ", …" : ""}`);
          if (hit === undefined && (v === "" || v === null || v === undefined)) throw new Error(`${o.title}: give a value`);
          v = hit ?? v;
        } else if (o.type === "date") {
          const d = isoDate(String(v ?? ""));
          if (!d) throw new Error(`${o.title}: give a date, such as 2025-12-31`);
          v = d;
        }
        else v = String(v ?? "");
        a.options[id] = v;
        if (!given.includes(id)) given.push(id);
      }
      // Another length of a period: the proposed last day moves along, unless the person chose it.
      for (const o of (r.options ?? []).filter((x) => x.pick === "last_complete" && s.options?.includes(x.id))) {
        const was = run.answers.options;
        if (a.options[o.per] !== was[o.per] && a.options[o.id] === was[o.id] && !(run.given ?? []).includes(o.id)) a.options[o.id] = proposedDate(o, a, profile) ?? a.options[o.id];
      }
    } else if (s.ask === "rule") {
      const list = Array.isArray(value) ? value : value ? [value] : [];
      a.rules = list.map((x, i) => {
        const name = String(x.name ?? `own_rule_${i + 1}`).trim();
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(name)) throw new Error(`rule name ${name}: letters, digits and _`);
        if (!String(x.when ?? "").trim()) throw new Error(`rule ${name}: write the condition`);
        return { name, when: String(x.when).trim(), weight: Number(x.weight ?? 1), reason: String(x.reason ?? x.words ?? name.replace(/_/g, " ")) };
      });
    } else if (s.ask === "confirm") {
      if (value === false) return { ...run, cancelled: true };
    } else if (s.ask === "pick") {
      if (!value?.recipe) throw new Error("choose a recipe");
      return { ...run, answers: a, next: String(value.recipe), done: true };
    }
  } else if (s.type === "build") {
    return skipOver(r, { ...run, answers: a, built: value ?? run.built, at: run.at + 1 });
  }
  return skipOver(r, { ...run, answers: a, given, at: run.at + 1 });
}

// Go back one question (the answers stay, so the form shows them again).
export function back(r, run) {
  let at = run.at - 1;
  while (at > 0 && (r.steps[at].type !== "ask" || !holds(r.steps[at].if, run.answers))) at--;
  return { ...run, at: Math.max(0, at), done: false, cancelled: false };
}

// What the model file keeps (model.recipe): enough to build again.
export const record = (r, run) => ({ id: r.id, version: r.version, answers: run.answers, steps: run.built?.steps?.map((s) => s.id) ?? [] });

// ------------------------------------------------------------------ the language model's small jobs
// Each is one short JSON answer that the app checks; every one has a form
// to fall back on. size: the assistant size, or null without one; a language model that may not
// use tools counts as XS (ws.js).
export const AI_JOBS = {
  map_columns: "S", // check and improve the proposed columns
  pick_recipe: "S", // choose a recipe from a description
  rule: "L", // turn a rule in words into a condition
};
const TIER = Object.fromEntries(SIZES.map((s, i) => [s, i + 1]));
export const canAI = (job, size) => !!size && TIER[size] >= TIER[AI_JOBS[job]];

// text: what the person asked, when it is known.
export function mapColumnsMessages(r, run, profile, text = "") {
  const lines = [];
  for (const t of r.tables ?? []) {
    const name = run.answers.tables[t.role];
    if (!name || t.any_columns) continue;
    const p = profile.tables.find((x) => x.name === name);
    lines.push(`Table ${name} (${(t.title ?? t.role).toLowerCase()}): ${p.columns.map((c) => `${c.name} [${c.type}; e.g. ${c.sample.slice(0, 3).join(", ")}]`).join("; ")}`);
    for (const c of t.columns ?? []) lines.push(`- role ${t.role}.${c.role}: ${c.title}${c.type && c.type !== "any" ? ` (${c.type})` : ""}${c.many ? " (several)" : ""}${c.optional ? " (optional)" : ""}${c.shared ? " (may use a column of another role)" : ""}${c.describe ? `: ${c.describe}` : ""}${c.hints?.length ? `; often named ${c.hints.slice(0, 5).join(", ")}` : ""}; proposed: ${[].concat(run.answers.roles[`${t.role}.${c.role}`] ?? "none").join(", ")}`);
  }
  return [
    { role: "system", content: "You check which column of the person's data plays which role in an analysis. Use only column names that are listed. Keep a proposal unless another column clearly fits better. A column plays one role only, unless the role says otherwise. Give null for a role that no column fits, also when it is not optional: the person is then told what is missing. Never use a column that means something else. Write JSON only." },
    { role: "user", content: `${r.title}.${String(text).trim() ? ` The person asks: ${String(text).trim()}` : ""}\n${lines.join("\n")}\n\nWrite {"roles": {"<role>": "<column>" | null, ...}} for every role.` },
  ];
}
export function mapColumnsSchema(r, run, profile) {
  const props = {};
  for (const t of r.tables ?? []) {
    const name = run.answers.tables[t.role];
    if (!name || t.any_columns) continue;
    const cols = profile.tables.find((x) => x.name === name).columns.map((c) => c.name);
    for (const c of t.columns ?? []) props[`${t.role}.${c.role}`] = c.many ? { type: "array", items: { enum: cols } } : { enum: [...cols, null] };
  }
  return { type: "object", properties: { roles: { type: "object", properties: props, required: Object.keys(props) } }, required: ["roles"] };
}
// A text column can hold dates written as text; the model may choose it as a date
// only when its values look like one (a number of two digits, or a month's name).
const dateText = (y) => y.type !== "text" || y.sample.some((v) => /\d{2}|\b(jan|feb|m(aa|a|ä)?r|apr|ma[iy]|jun|jul|aug|sep|o[ck]t|nov|de[cz])/i.test(String(v)));
// The app's own proposal is stricter: a month's name alone (January, July) is no date, its year is not known.
const mayBeDate = (y) => !y.sample.length || (dateText(y) && (y.type !== "text" || y.sample.some((v) => /\d/.test(String(v)))));
// Take the model's columns where they are valid; the rest stays as proposed.
export function applyMapping(r, run, profile, out) {
  const roles = { ...run.answers.roles }, changed = [];
  for (const t of r.tables ?? []) {
    const name = run.answers.tables[t.role];
    if (!name || t.any_columns) continue;
    const p = profile.tables.find((x) => x.name === name);
    for (const c of t.columns ?? []) {
      const key = `${t.role}.${c.role}`;
      if (!(key in (out?.roles ?? {}))) continue;
      const v = out.roles[key];
      if (v === null) { if (c.optional && roles[key] !== undefined) { delete roles[key]; changed.push(key); } continue; }
      const list = [].concat(v);
      if (!list.every((x) => p.columns.some((y) => y.name === x && fitsType(c.type, y) && (c.type !== "date" || dateText(y))))) continue;
      const nv = c.many ? list : list[0];
      if (JSON.stringify(nv) !== JSON.stringify(roles[key])) { roles[key] = nv; changed.push(key); }
    }
  }
  // A column in a role for one column and also in a role for several: the first keeps it.
  for (const t of r.tables ?? []) {
    const one = (t.columns ?? []).filter((c) => !c.many && !c.shared).map((c) => roles[`${t.role}.${c.role}`]).filter(Boolean);
    for (const c of t.columns ?? []) {
      const key = `${t.role}.${c.role}`;
      if (!c.many || c.shared || !changed.length || !Array.isArray(roles[key])) continue;
      const left = roles[key].filter((x) => !one.includes(x));
      if (left.length && left.length < roles[key].length) { roles[key] = left; if (!changed.includes(key)) changed.push(key); }
      // Nothing left: the role for several keeps it, and the other goes back to its proposal or is open.
      if (left.length || !roles[key].length) continue;
      for (const o of (t.columns ?? []).filter((x) => !x.many && !x.shared)) {
        const k = `${t.role}.${o.role}`, was = run.answers.roles?.[k];
        if (!roles[key].includes(roles[k])) continue;
        if (was && !roles[key].includes(was)) roles[k] = was; else delete roles[k];
      }
    }
  }
  return { roles, changed };
}

// The recipes come in the order the app gives them (best fit with the data first);
// profile: the data, when it is known.
export function pickRecipeMessages(recipes, text, profile = null) {
  return [
    { role: "system", content: "You choose the analysis recipe that does what the person asks. Answer with the id of one recipe, or none when no recipe does it. Write JSON only." },
    { role: "user", content: `${profile ? `The data: ${profile.tables.map((t) => `${t.name} (${t.columns.slice(0, 15).map((c) => c.name).join(", ")})`).join("; ")}\n` : ""}Recipes${profile ? ", those that fit the data best first" : ""}:\n${recipes.map((r) => `- ${r.id}: ${r.title}. ${r.goal}`).join("\n")}\n\nThe person asks: ${String(text).trim()}\n\nWrite {"recipe": "<id>" | "none", "why": "<one short sentence>"}.` },
  ];
}
// The same schema for every question, whatever the order of the recipes: the engine keeps each different one.
export const pickRecipeSchema = (recipes) => ({ type: "object", properties: { recipe: { enum: [...recipes.map((r) => r.id).sort(), "none"] }, why: { type: "string" } }, required: ["recipe", "why"] });

export function ruleMessages(columns, text) {
  return [
    { role: "system", content: "You turn a rule written in words into a condition over the columns of a table, in the expression language of Quopt Studio: column names (as they are listed, with their backticks), numbers, \"text\", + - * /, == != < <= > >=, and, or, not, is_missing(x), x in (\"a\", \"b\"), contains(text, part), lower(x), abs(x), round(x, d). Use only the listed columns. Write JSON only." },
    { role: "user", content: `Columns: ${columns.map(exprName).join(", ")}\nRule: ${String(text).trim()}\n\nWrite {"name": "<short_name_with_underscores>", "when": "<condition>", "reason": "<what a reviewer reads, may name {column}>"}.` },
  ];
}
export const ruleSchema = { type: "object", properties: { name: { type: "string" }, when: { type: "string" }, reason: { type: "string" } }, required: ["name", "when", "reason"] };
// A condition may only name columns of the table (and the language's words
// and functions); returns the names that are not columns.
const EXPR_WORDS = new Set(["and", "or", "not", "in", "if", "else", "is_missing", "coalesce", "contains", "lower", "upper", "trim", "len", "abs", "round", "min", "max", "sqrt", "log", "log10", "exp", "floor", "ceil", "concat", "substr", "text", "number", "if_else", "col", "true", "false"]);
export function unknownNames(when, columns) {
  const src = String(when).replace(/"[^"]*"|'[^']*'|`[^`]*`/g, " ");
  const names = src.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  return [...new Set(names.filter((n) => !EXPR_WORDS.has(n) && !columns.includes(n)))];
}
