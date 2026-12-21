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
const SIZES = ["XS", "S", "M", "L", "XL"];
const SAMPLE = 200; // rows read per table for the profile

const fold = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
const missing = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));
const isNum = (v) => typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && /^\s*-?\d+([.,]\d+)?\s*$/.test(v);
const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v.trim());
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
    if (t.from_step && r.kind !== "fragment") errs.push(`tables[${i}]: only a fragment reads the result of a step (from_step)`);
    if (t.any_columns) continue;
    for (const [j, c] of (t.columns ?? []).entries()) {
      if (!/^[a-z][a-z0-9_]*$/.test(String(c?.role ?? ""))) { errs.push(`tables[${i}].columns[${j}]: role must be lower-case letters, digits and _`); continue; }
      const key = `${t.role}.${c.role}`;
      if (colRoles.has(key)) errs.push(`${key} twice`);
      colRoles.add(key);
      if (c.type !== undefined && !TYPES.includes(c.type)) errs.push(`${key}: type must be one of ${TYPES.join(", ")}`);
      if (c.many && c.type !== undefined && c.type !== "any" && c.type !== "number") errs.push(`${key}: a role of several columns is any or number`);
    }
  }
  for (const t of Array.isArray(tables) ? tables : []) for (const c of t.columns ?? []) {
    if (c.refers && !colRoles.has(c.refers)) errs.push(`${t.role}.${c.role}: refers to ${c.refers}, which is not a column role`);
  }
  const opts = new Set();
  for (const [i, o] of (r.options ?? []).entries()) {
    if (!/^[a-z][a-z0-9_]*$/.test(String(o?.id ?? ""))) { errs.push(`options[${i}]: id must be lower-case letters, digits and _`); continue; }
    opts.add(o.id);
    if (!["number", "choice", "yesno", "text", "columns"].includes(o.type)) errs.push(`options.${o.id}: type must be number, choice, yesno, text or columns`);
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
// What the app knows of a table from its first rows: per column the type,
// distinct and missing counts, a few values, and whether it looks like a key.
// t: {columns: [name | {name, type}], rows: [[...]], total?}.
export function profileTable(name, t) {
  const rows = (t.rows ?? []).slice(0, SAMPLE);
  const cols = (t.columns ?? []).map((c, i) => {
    const vals = rows.map((r) => r[i]);
    const present = vals.filter((v) => !missing(v));
    const declared = typeof c === "object" ? c.type : undefined;
    let type = "text";
    if (declared === "number" || (present.length && present.every((v) => typeof v === "number"))) type = "number";
    else if (present.length && present.filter(isDate).length >= 0.9 * present.length) type = "date";
    else if (present.length && present.filter(isNum).length >= 0.95 * present.length) type = "number";
    const distinct = new Set(present.map(String));
    return {
      name: colName(c), type, missing: vals.length - present.length, distinct: distinct.size,
      unique: present.length > 1 && distinct.size === present.length,
      sample: [...distinct].slice(0, 5), values: [...distinct].slice(0, 2000),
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
      const set = new Set(cb.values);
      const found = ca.values.filter((v) => set.has(v)).length;
      const overlap = found / ca.values.length;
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

// Propose a column for every column role of one table role. used: columns
// already taken. Returns {roles: {"table.role": column | [columns]}, score}.
function proposeTable(r, trole, prof, links, tableMap) {
  const t = tableRole(r, trole);
  const out = {}, used = new Set();
  let score = 0;
  if (t.any_columns) {
    out[`${trole}.*`] = prof.columns.map((c) => c.name);
    return { roles: out, score: 1 };
  }
  const order = [...(t.columns ?? [])].sort((a, b) => (a.optional ? 1 : 0) - (b.optional ? 1 : 0));
  for (const c of order) {
    const key = `${trole}.${c.role}`;
    const cands = prof.columns.filter((x) => !used.has(x.name) && typeFits(c.type, x.type)).map((x) => {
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
    }).filter((z) => z.s >= 2).sort((a, b) => b.s - a.s);
    if (c.pick) continue; // the person chooses; never proposed
    if (c.many) {
      let all = cands.map((z) => z.x.name);
      if (!all.length && c.default_all) all = prof.columns.filter((x) => !used.has(x.name) && typeFits(c.type, x.type)).map((x) => x.name);
      if (all.length) { out[key] = all; all.forEach((n) => used.add(n)); score += 2; }
      continue;
    }
    if (cands.length) { out[key] = cands[0].x.name; used.add(cands[0].x.name); score += cands[0].s; }
  }
  return { roles: out, score };
}

// Which data table plays which table role, and which column which column
// role: the best assignment over every way to place the tables. Returns
// {tables: {role: name}, roles, missing: [required roles without a column],
// missingTables, score, fits}.
export function matchRecipe(r, profile) {
  const tabs = profile.tables;
  const roles = r.tables ?? [];
  if (!roles.length) return { tables: {}, roles: {}, missing: [], missingTables: [], score: 0, fits: true };
  let best = null;
  const names = tabs.map((t) => t.name);
  const assign = (i, used, map) => {
    if (i === roles.length) { consider({ ...map }); return; }
    const role = roles[i];
    for (const n of names) if (!used.has(n) && !!role.from_step === n.startsWith("step:")) { used.add(n); map[role.role] = n; assign(i + 1, used, map); used.delete(n); delete map[role.role]; }
    assign(i + 1, used, map); // left out: a missing table if it is not optional
  };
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
    const res = { tables: map, roles: out, missing: miss, missingTables, score: score - 10 * (miss.length + missingTables.length) };
    if (!best || res.score > best.score) best = res;
  };
  assign(0, new Set(), {});
  best.fits = !best.missing.length && !best.missingTables.length;
  return best;
}

// Why a recipe does not fit, in words: "needs a second table", "needs a
// number column for the amount".
export function whyNot(r, match, profile) {
  if (match.missingTables.length) {
    const need = (r.tables ?? []).filter((t) => !t.optional).length;
    if (profile.tables.length < need) return `needs ${need} tables (${(r.tables ?? []).filter((t) => !t.optional).map((t) => t.title ?? t.role).join(" and ")})`;
    return `needs ${match.missingTables.map((t) => tableRole(r, t)?.title ?? t).join(" and ")}`;
  }
  if (match.missing.length) {
    const c = colRole(r, match.missing[0]);
    return `no column found for ${(c?.title ?? match.missing[0]).toLowerCase()}${c?.type && c.type !== "any" ? ` (${c.type})` : ""}`;
  }
  return "";
}

// ------------------------------------------------------------------ suggestions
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

// The recipes for this data: the best three that fit, and all of them by
// group, those that do not fit with the reason. text: what the person wrote
// (optional). Recipes of kind "start" are left out; fragments (they add to an
// existing pipeline) only when there is one.
export function suggest(recipes, profile, { text = "", hasPipeline = false } = {}) {
  const usable = recipes.filter((r) => r.kind !== "start" && (r.kind !== "fragment" || hasPipeline));
  const scored = usable.map((r) => {
    const match = matchRecipe(r, profile);
    const ws = wordScore(r, text);
    return { recipe: r, match, fits: match.fits, words: ws, score: match.score + 4 * ws + (r.preview && match.fits ? 1 : 0), why: match.fits ? "" : whyNot(r, match, profile), preview: preview(r, match, profile) };
  });
  const top = scored.filter((x) => x.fits).sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title)).slice(0, 3);
  const groups = [];
  for (const x of [...scored].sort((a, b) => a.recipe.title.localeCompare(b.recipe.title))) {
    let g = groups.find((y) => y.group === x.recipe.group);
    if (!g) groups.push(g = { group: x.recipe.group, items: [] });
    g.items.push(x);
  }
  groups.sort((a, b) => a.group.localeCompare(b.group));
  return { top, groups };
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
  for (const [k, t] of Object.entries(results)) v[`rows:${k}`] = Number(t?.rows ?? t?.num_rows ?? t).toLocaleString("en");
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

function lookup(k, ctx) {
  if (k === "item") { if (ctx.item === undefined) throw new Error("{item} is only known inside $each"); return ctx.item; }
  const [kind, arg] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)];
  const a = ctx.answers;
  if (kind === "opt") { if (!(arg in a.options)) throw new Error(`no option ${arg}`); return a.options[arg]; }
  if (kind === "data") { if (!a.tables[arg]) throw new Error(`no data for ${arg}`); return a.tables[arg]; }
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
  const ctx = { answers, columns: (id) => outCols[id], idOf: (tid) => ids[tid] ?? tid };
  for (const s of r.steps) {
    if (s.type !== "build" || !holds(s.if, answers)) continue;
    for (const t of s.pipeline) {
      if (!holds(t.if, answers)) continue;
      const inputs = {};
      let skip = false;
      for (const [k, v] of Object.entries(t.inputs ?? {})) {
        const x = ref(v);
        if (!x) { skip = true; break; }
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

// ------------------------------------------------------------------ the run
// A recipe in progress: which step, and the answers so far. Steps whose "if"
// fails are passed over; an optional question can be skipped.
export function startRun(r, { tables = {}, roles = {}, options = {}, rules = [] } = {}) {
  const run = { recipe: r.id, version: r.version, at: 0, answers: { tables: { ...tables }, roles: { ...roles }, options: { ...optionDefaults(r), ...options }, rules: [...rules] }, done: false, cancelled: false, built: null, next: null };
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
export function answer(r, run, value) {
  const s = currentStep(r, run);
  if (!s) throw new Error("this recipe is finished");
  const a = structuredClone(run.answers);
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
          if (!o.choices.some((c) => (c.value ?? c) === v)) throw new Error(`${o.title}: choose one of ${o.choices.map((c) => c.value ?? c).join(", ")}`);
        } else if (o.type === "yesno") v = v === true || v === "yes" || v === "true";
        else if (o.type === "columns") v = [].concat(v ?? []).map(String);
        else v = String(v ?? "");
        a.options[id] = v;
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
  return skipOver(r, { ...run, answers: a, at: run.at + 1 });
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
// to fall back on. size: the assistant size, or null without one.
export const AI_JOBS = {
  map_columns: "M", // check and improve the proposed columns
  pick_recipe: "M", // choose a recipe from a description
  rule: "L", // turn a rule in words into a condition
};
const TIER = Object.fromEntries(SIZES.map((s, i) => [s, i + 1]));
export const canAI = (job, size) => !!size && TIER[size] >= TIER[AI_JOBS[job]];

export function mapColumnsMessages(r, run, profile) {
  const lines = [];
  for (const t of r.tables ?? []) {
    const name = run.answers.tables[t.role];
    if (!name || t.any_columns) continue;
    const p = profile.tables.find((x) => x.name === name);
    lines.push(`Table ${name} (${(t.title ?? t.role).toLowerCase()}): ${p.columns.map((c) => `${c.name} [${c.type}; e.g. ${c.sample.slice(0, 3).join(", ")}]`).join("; ")}`);
    for (const c of t.columns ?? []) lines.push(`- role ${t.role}.${c.role}: ${c.title}${c.type && c.type !== "any" ? ` (${c.type})` : ""}${c.optional ? " (optional)" : ""}${c.describe ? `: ${c.describe}` : ""}; proposed: ${[].concat(run.answers.roles[`${t.role}.${c.role}`] ?? "none").join(", ")}`);
  }
  return [
    { role: "system", content: "You check which column of the person's data plays which role in an analysis. Use only column names that are listed. Keep a proposal unless another column clearly fits better; give null for an optional role that no column fits. Write JSON only." },
    { role: "user", content: `${r.title}.\n${lines.join("\n")}\n\nWrite {"roles": {"<role>": "<column>" | null, ...}} for every role.` },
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
      if (!list.every((x) => p.columns.some((y) => y.name === x && typeFits(c.type, y.type)))) continue;
      const nv = c.many ? list : list[0];
      if (JSON.stringify(nv) !== JSON.stringify(roles[key])) { roles[key] = nv; changed.push(key); }
    }
  }
  return { roles, changed };
}

export function pickRecipeMessages(recipes, text) {
  return [
    { role: "system", content: "You choose the analysis recipe that does what the person asks. Answer with the id of one recipe, or none when no recipe does it. Write JSON only." },
    { role: "user", content: `Recipes:\n${recipes.map((r) => `- ${r.id}: ${r.title}. ${r.goal}`).join("\n")}\n\nThe person asks: ${String(text).trim()}\n\nWrite {"recipe": "<id>" | "none", "why": "<one short sentence>"}.` },
  ];
}
export const pickRecipeSchema = (recipes) => ({ type: "object", properties: { recipe: { enum: [...recipes.map((r) => r.id), "none"] }, why: { type: "string" } }, required: ["recipe", "why"] });

export function ruleMessages(columns, text) {
  return [
    { role: "system", content: "You turn a rule written in words into a condition over the columns of a table, in the expression language of Quopt Studio: column names, numbers, \"text\", + - * /, == != < <= > >=, and, or, not, is_missing(x), x in (\"a\", \"b\"), contains(text, part), lower(x), abs(x), round(x, d). Use only the listed columns. Write JSON only." },
    { role: "user", content: `Columns: ${columns.join(", ")}\nRule: ${String(text).trim()}\n\nWrite {"name": "<short_name_with_underscores>", "when": "<condition>", "reason": "<what a reviewer reads, may name {column}>"}.` },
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
