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
// "Start your own pipeline" (owner, 2026-12-21; SPEC-006): the build recipes
// in a window. Every step shows its card (what goes in, what happens, what
// comes out) and a form; a larger assistant adds a check of the columns, a
// recipe from a description and a rule from words. The same session is what
// the assistant's recipe tools read and answer (handlers), so a language model
// can do everything a person does here.
//
// ws.js gives the host: the model, reading data, adding steps, running.

import * as R from "./recipe.js";

export function createRecipeUI(host) {
  const { esc } = host;
  const st = { recipes: null, r: null, run: null, profile: null, match: null, sug: null, results: null, built: null, error: "", busy: "", note: "", text: "" };

  // ------------------------------------------------------------ the recipes
  async function load() {
    if (st.recipes) return st.recipes;
    const index = JSON.parse(await host.fetchText("app/recipes/index.json"));
    const out = [];
    for (const f of index.recipes) {
      try { out.push(R.parseRecipe(index.texts?.[f] ?? await host.fetchText(`app/recipes/${f}`))); }
      catch (e) { host.log("ERROR", "recipe", `${f}: ${e.message}`); }
    }
    return (st.recipes = out);
  }
  const recipe = (id) => {
    const r = st.recipes?.find((x) => x.id === id);
    if (!r) throw new Error(`no recipe “${id}”; find_recipes lists them`);
    return r;
  };

  // ------------------------------------------------------------ the data profile
  const dataNames = () => Object.keys(host.model().data ?? {});
  // The results of the last run a recipe can go on with: the tables, and the
  // steps that work row by row, of which the run keeps the columns and the
  // first rows. A step that only reads the model's data is left out: the data
  // itself is in the list.
  function stepTables() {
    const res = host.results(), out = Object.entries(res?.tables ?? {}).filter(([k]) => k.includes(".")).map(([k, t]) => ({ name: `step:${k}`, title: k, t }));
    for (const x of res ? host.model().pipeline.steps : []) {
      const sm = res.samples?.[x.id], key = `${x.id}.${host.outputOf(x)}`;
      if (!sm?.columns?.length || out.some((y) => y.name.startsWith(`step:${x.id}.`)) || dataNames().includes(x.params?.data)) continue;
      out.push({ name: `step:${key}`, title: key, t: { schema: sm.columns.map((name, i) => ({ name, type: sm.types?.[i] ?? "" })), rows: sm.rows ?? [], num_rows: sm.num_rows ?? null } });
    }
    return out;
  }
  async function profileOf(names) {
    const tables = {};
    for (const n of names) {
      if (n.startsWith("step:")) {
        const t = stepTables().find((x) => x.name === n)?.t;
        if (!t) throw new Error(`the result ${n.slice(5)} is not there: run the pipeline first`);
        tables[n] = { columns: t.schema.map((f) => ({ name: f.name, type: /int|float|double|decimal|number/i.test(f.type) ? "number" : undefined })), rows: t.rows ?? [], total: t.num_rows ?? null };
        continue;
      }
      const t = await host.readTable(n, R.PROFILE_ROWS);
      tables[n] = { columns: t.schema.map((f) => ({ name: f.name, type: /int|float|double|decimal|number/i.test(f.type) ? "number" : undefined })), rows: t.rows ?? [], total: host.rowsOf(n) };
    }
    return R.profileData(tables);
  }
  // The profile of the tables a run has chosen (read again when they change).
  async function ensureProfile() {
    const names = Object.values(st.run.answers.tables);
    const have = new Set((st.profile?.tables ?? []).map((t) => t.name));
    if (names.length && !names.every((n) => have.has(n))) st.profile = await profileOf(names);
    return st.profile;
  }

  // ------------------------------------------------------------ the session
  async function begin(id, preset = {}) {
    await load();
    const r = recipe(id);
    st.r = r; st.run = R.startRun(r, preset); st.results = null; st.built = null; st.error = ""; st.note = ""; st.replace = [];
    if (Object.keys(preset.tables ?? {}).length) await ensureProfile().catch(() => {});
    host.log("INFO", "recipe", `recipe “${r.title}” started`);
    return state();
  }

  // Answer the current step. value: as recipe.js answer() takes it. A data
  // answer reads the profile; the start recipe's pick starts the chosen recipe
  // with the data and the columns it found.
  async function reply(value) {
    if (!st.r || !st.run) throw new Error("no recipe is running; start_recipe starts one");
    const s = R.currentStep(st.r, st.run);
    if (!s) throw new Error("this recipe is finished");
    if (s.type === "build") return host.tool ? host.tool("build_recipe") : build(); // the tool keeps the undo
    if (s.type === "run") return runIt();
    if (s.type === "ask" && s.ask === "rule") {
      const cols = ruleCols();
      for (const x of [].concat(value ?? [])) {
        const bad = cols.length ? R.unknownNames(x.when ?? "", cols) : [];
        if (bad.length) throw new Error(`rule ${x.name ?? ""}: ${bad.join(", ")} ${bad.length > 1 ? "are not columns" : "is not a column"}; the columns are ${cols.join(", ")}`);
      }
    }
    const before = { ...st.run.answers.tables };
    const next = R.answer(st.r, st.run, value, { profile: st.profile });
    if (next.cancelled) { host.log("INFO", "recipe", `recipe “${st.r.title}” stopped`); st.run = next; return state(); }
    st.run = next;
    if (s.ask === "data") {
      st.profile = await profileOf(Object.values(st.run.answers.tables));
      if (st.r.kind === "start") st.sug = R.suggest(st.recipes, st.profile, { text: st.text });
      else {
        st.match = R.matchRecipe(st.r, st.profile);
        // A table role that got other data: its columns are proposed again.
        for (const k of Object.keys(st.run.answers.roles)) { const t = k.split(".")[0]; if (before[t] !== st.run.answers.tables[t]) delete st.run.answers.roles[k]; }
        const forced = (role) => st.match.tables[role] === st.run.answers.tables[role];
        for (const [k, v] of Object.entries(st.match.roles)) if (st.run.answers.roles[k] === undefined && forced(k.split(".")[0])) st.run.answers.roles[k] = v;
      }
    }
    if (s.ask === "pick") {
      const m = R.matchRecipe(recipe(st.run.next), st.profile);
      const profile = st.profile, text = st.text;
      await begin(st.run.next, { tables: m.tables, roles: m.roles });
      st.profile = profile; st.match = m; st.text = text;
    }
    st.run = R.fillDefaults(st.r, st.run, st.profile);
    return state();
  }

  async function build() {
    const s = R.currentStep(st.r, st.run);
    if (s?.type !== "build") throw new Error("the recipe is not at its build step");
    const built = R.materialise(st.r, st.run.answers, { existing: existingIds(), sourceFor: host.sourceFor, versionOf: host.versionOf, profile: st.profile });
    if (!built.steps.length) throw new Error("with these answers the recipe adds no steps");
    await host.addSteps(built.steps, R.record(st.r, { ...st.run, built }), st.replace);
    st.replace = [];
    st.built = built;
    st.run = R.answer(st.r, st.run, built);
    host.log("INFO", "recipe", `recipe “${st.r.title}” added ${built.steps.length} steps: ${built.steps.map((x) => x.id).join(", ")}`);
    return state();
  }

  async function runIt() {
    const res = await host.run();
    if (!res) throw new Error("the run failed; read_log says why");
    const results = {};
    for (const [tid, id] of Object.entries(st.built?.ids ?? {})) for (const [k, t] of Object.entries(res.tables ?? {})) if (k.startsWith(`${id}.`)) results[`${tid}.${k.slice(id.length + 1)}`] = t;
    // A step that works row by row keeps no table: its number of rows, for the texts.
    for (const [tid, id] of Object.entries(st.built?.ids ?? {})) if (res.samples?.[id]?.num_rows != null) results[`${tid}.data`] ??= { num_rows: res.samples[id].num_rows };
    st.results = results;
    st.run = R.answer(st.r, st.run, null);
    return state();
  }

  const existingIds = () => host.model().pipeline.steps.map((x) => x.id).filter((id) => !st.replace?.includes(id));
  const ruleCols = () => (st.r ? R.ruleColumns(st.r, st.run.answers, { existing: [], sourceFor: host.sourceFor, versionOf: host.versionOf, profile: st.profile }) : []);

  // What the assistant reads: where the recipe is and what it asks now.
  function state() {
    if (!st.r) return { running: false, text: "No recipe is running. find_recipes lists the recipes; start_recipe starts one (start: choose data first)." };
    const s = R.currentStep(st.r, st.run);
    const ctx = { results: st.results ?? {}, profile: st.profile };
    const out = { running: !!s, recipe: st.r.id, title: st.r.title, step: s ? (s.type === "ask" ? `ask ${s.ask}` : s.type) : st.run.cancelled ? "stopped" : "finished",
      card: s ? R.stepCard(st.r, s, st.run, ctx) : R.stepCard(st.r, st.r.steps.at(-1), st.run, ctx),
      // Not named "tables": a tool result with "tables" is read as result tables (toolText).
      answers: { data: st.run.answers.tables, columns: st.run.answers.roles, options: st.run.answers.options, rules: st.run.answers.rules } };
    if (s?.ask === "data") out.choices = st.r.any_tables ? { tables: dataNames() } : Object.fromEntries((st.r.tables ?? []).map((t) => [t.role, [...dataNames(), ...(t.from_step ? stepTables().map((x) => x.name) : [])]]));
    if (s?.ask === "roles") out.choices = Object.fromEntries((st.r.tables ?? []).filter((t) => st.run.answers.tables[t.role]).flatMap((t) => (t.columns ?? []).map((c) => [`${t.role}.${c.role}`, `${c.title}${c.many ? " (several)" : ""}${c.optional ? " (optional)" : ""}; columns: ${columnsOf(t.role).join(", ")}`])));
    if (s?.ask === "options") out.choices = Object.fromEntries((s.options ?? []).map((id) => st.r.options.find((o) => o.id === id)).filter((o) => R.holds(o.if, st.run.answers)).map((o) => [o.id, `${o.title} (${o.type}${o.choices ? `: ${o.choices.map((c) => c.value ?? c).join(", ")}` : ""}${o.type === "value" ? valueHint(o) : o.type === "date" ? ", as 2025-12-31" : ""}${o.min !== undefined ? `, ${o.min}–${o.max}` : ""}); now ${JSON.stringify(st.run.answers.options[o.id])}`]));
    if (s?.ask === "rule") out.columns = ruleCols().map(R.exprName);
    if (s?.ask === "pick" && st.sug) out.proposals = { best: st.sug.top.map((x) => ({ recipe: x.recipe.id, title: x.recipe.title, preview: x.preview })), others: st.sug.groups.flatMap((g) => g.items).filter((x) => !st.sug.top.includes(x)).map((x) => ({ recipe: x.recipe.id, title: x.recipe.title, fits: x.fits, why_not: x.why, ...(!x.fits && x.open ? { can_choose: "yes: the person chooses the columns" } : {}) })) };
    if (s?.type === "build") out.adds = R.materialise(st.r, st.run.answers, { existing: existingIds(), sourceFor: host.sourceFor, versionOf: host.versionOf, profile: st.profile }).steps.map((x) => `${x.id}: ${x.title} (${x.module})`);
    if (st.built) out.added = st.built.steps.map((x) => x.id);
    if (st.results) out.rows = Object.fromEntries(Object.entries(st.results).map(([k, t]) => [k, t.num_rows]));
    return out;
  }
  const valueHint = (o) => { const l = R.valueChoices(st.r, o, st.run.answers, st.profile); return l.length ? `: ${l.slice(0, 30).join(", ")}${l.length > 30 ? ", …" : ""}` : ""; };
  const columnsOf = (role) => st.profile?.tables.find((t) => t.name === st.run.answers.tables[role])?.columns.map((c) => c.name) ?? [];

  // ------------------------------------------------------------ the language model's jobs
  async function aiColumns(text = st.text) {
    const out = await host.aiJson(R.mapColumnsMessages(st.r, st.run, st.profile, text), R.mapColumnsSchema(st.r, st.run, st.profile));
    const m = R.applyMapping(st.r, st.run, st.profile, out);
    st.run = { ...st.run, answers: { ...st.run.answers, roles: m.roles } };
    return m.changed;
  }
  const ranked = (sug) => sug.groups.flatMap((g) => g.items).sort((a, b) => (b.fits - a.fits) || (b.open - a.open) || b.score - a.score);
  async function aiPick(text, sug = st.sug, profile = st.profile) {
    // Best fit first, as the app ranks them for this data and these words.
    const list = sug ? ranked(sug).map((x) => x.recipe) : st.recipes.filter((r) => r.kind !== "start");
    const out = await host.aiJson(R.pickRecipeMessages(list, text, sug ? profile : null), R.pickRecipeSchema(list));
    return out?.recipe && out.recipe !== "none" ? { recipe: out.recipe, why: out.why } : null;
  }
  async function aiRule(text) {
    const cols = ruleCols();
    const out = await host.aiJson(R.ruleMessages(cols, text), R.ruleSchema);
    const bad = R.unknownNames(out.when, cols);
    if (bad.length) throw new Error(`the assistant used ${bad.join(", ")}, which ${bad.length > 1 ? "are not columns" : "is not a column"}; write the condition yourself`);
    return { name: String(out.name).replace(/[^A-Za-z0-9_]+/g, "_").slice(0, 40) || "own_rule", when: out.when, reason: out.reason, weight: 1 };
  }

  // The recipe for a typed question, chosen as in the window: only while the model has
  // data and no pipeline yet (then nothing is there to answer from). Returns {recipe}
  // (null: none does it) with card, the facts for the tool loop; or null when it does
  // not apply (owner, 2026-12-22).
  async function chooseFor(text) {
    const names = dataNames();
    if (!names.length || names.length > 6 || host.model().pipeline.steps.length) return null;
    await load();
    const profile = await profileOf(names);
    st.asked = text;
    const pick = await aiPick(text, R.suggest(st.recipes, profile, { text }), profile);
    return { recipe: pick?.recipe ?? null, title: pick ? recipe(pick.recipe).title : "", card: `Columns: ${profile.tables.map((t) => `${t.name} (${t.columns.slice(0, 12).map((c) => c.name).join(", ")})`).join("; ")}.\nThere is no pipeline yet, so there are no results to read or to run.${pick ? "" : " No build recipe does what is asked."}` };
  }

  // A whole recipe in one call, for the assistant: the app proposes the data, the
  // columns and the options, the given ones replace them; then the steps are added
  // and run. What it cannot fill in is named, and nothing is added (owner, 2026-12-22).
  async function useRecipe({ recipe: id, data = null, columns = null, options = null } = {}) {
    await load();
    const r = recipe(id);
    if (r.kind === "start") throw new Error("choose one of the recipes; find_recipes lists them");
    const steps = (r.tables ?? []).some((t) => t.from_step) ? stepTables().map((x) => x.name) : [], names = [...dataNames(), ...steps];
    if (!names.length) throw new Error("the model has no data yet: add data first");
    const profile = await profileOf(names);
    const m = R.matchRecipe(r, profile);
    const given = data && typeof data === "object" && !Array.isArray(data) ? Object.fromEntries(Object.entries(data).filter(([k, v]) => (r.tables ?? []).some((t) => t.role === k) && names.includes(v))) : {};
    const tables = { ...m.tables, ...given };
    const need = (r.tables ?? []).filter((t) => !t.optional);
    if (need.length === 1 && !tables[need[0].role]) tables[need[0].role] = steps.at(-1) ?? names[0];
    const lacking = need.filter((t) => !tables[t.role]);
    if (lacking.length) throw new Error(`“${r.title}” ${names.length < need.length ? `needs ${need.length} tables (${need.map((t) => t.title ?? t.role).join(" and ")}); the model has ${names.length}` : `needs the data for ${lacking.map((t) => t.title ?? t.role).join(" and ")}; give data as {${need.map((t) => `"${t.role}": name`).join(", ")}}`}`);
    await begin(id);
    st.profile = profile;
    const columnsOk = (all) => Object.fromEntries(Object.entries(all ?? {}).filter(([k, v]) => {
      const cols = profile.tables.find((t) => t.name === tables[k.split(".")[0]])?.columns.map((c) => c.name) ?? [];
      return [].concat(v ?? []).length && [].concat(v).every((x) => cols.includes(x));
    }));
    const missingColumns = () => (r.tables ?? []).filter((t) => tables[t.role]).flatMap((t) => (t.columns ?? []).filter((c) => !c.optional && !st.run.answers.roles[`${t.role}.${c.role}`]?.length).map((c) => ({ key: `${t.role}.${c.role}`, table: tables[t.role], pick: !!c.pick, title: c.title, type: c.type && c.type !== "any" ? ` (${c.type})` : "" })));
    let asked = false;
    for (let n = 0, s; n < 12 && (s = R.currentStep(r, st.run)) && s.type === "ask"; n++) {
      if (s.ask === "data") await reply(tables);
      else if (s.ask === "roles") {
        st.run.answers.roles = { ...st.run.answers.roles, ...columnsOk(columns) };
        // The names say too little: the language model looks at them, as with the button in the window.
        if (missingColumns().length && R.canAI("map_columns", host.size())) { asked = true; await aiColumns(st.asked).catch((e) => host.log("WARN", "recipe", `the columns were not checked: ${e.message}`)); }
        const miss = missingColumns();
        const pick = miss.filter((x) => x.pick);
        if (pick.length) throw new Error(`“${r.title}”: say which columns to use for ${pick.map((x) => `${x.title.toLowerCase()} (${x.key})`).join(" and ")}; the columns of ${pick[0].table} are ${profile.tables.find((t) => t.name === pick[0].table).columns.map((c) => c.name).join(", ")}. Nothing was added`);
        if (miss.length) throw new Error(`“${r.title}” needs a column for ${miss.map((x) => `${x.title.toLowerCase()}${x.type} (${x.key})`).join(" and ")}, and ${[...new Set(miss.map((x) => x.table))].join(" and ")} has none that fits. Nothing was added`);
        await reply(st.run.answers.roles);
      } else if (s.ask === "options") {
        const ids = (s.options ?? []).filter((o) => R.holds(r.options.find((x) => x.id === o).if, st.run.answers));
        await reply(Object.fromEntries(ids.map((o) => [o, options?.[o] ?? st.run.answers.options[o]])));
      } else await reply(s.ask === "confirm" ? true : []);
    }
    await build();
    await runIt();
    refresh();
    // What the recipe shows: the tables its table steps read, in order; else the last result.
    const shown = st.built.steps.filter((x) => x.module === "viz.table").map((x) => Object.values(x.inputs ?? {})[0]);
    const res = host.results()?.tables ?? {}, keys = [...new Set([...shown, ...[...st.built.steps].reverse().map((x) => `${x.id}.data`)])].filter((k) => res[k]).slice(0, 2);
    const cols = Object.entries(st.run.answers.roles).filter(([k]) => !k.endsWith(".*")).map(([k, v]) => `${k.split(".")[1]} = ${[].concat(v).join(", ")}`).join("; ");
    // What the shown tables are, for who words the result.
    const about = keys.map((k) => { const x = [...st.built.steps].reverse().find((y) => y.module === "viz.table" && Object.values(y.inputs ?? {})[0] === k) ?? st.built.steps.find((y) => y.id === k.split(".")[0]); return `Table ${k}: ${x?.title ?? k}.`; });
    return { about: [`${r.title}: ${r.goal}`, ...about], text: `Built and ran “${r.title}”: ${st.built.steps.length} steps added. Columns${asked ? " (chosen by the language model; the person should check them)" : ""}: ${cols}. ${state().card.out}`, tables: Object.fromEntries(keys.map((k) => [k, res[k]])) };
  }

  // ------------------------------------------------------------ the window
  let dlg = null;
  async function open(id = null, { text = "" } = {}) {
    try {
      await load();
      if (id) { await begin(id); st.text = text; }
      else if (!st.r || !R.currentStep(st.r, st.run)) { await begin("start"); st.text = text; }
    } catch (e) { st.error = e.message; }
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "recipe-dlg"; dlg.className = "explain recipedlg";
      dlg.setAttribute("aria-labelledby", "recipe-title");
      document.body.append(dlg);
      dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
    }
    paint();
    if (!dlg.open) dlg.showModal();
    return state();
  }
  // All recipes at once, without choosing data first (owner, 2026-12-22): by
  // group, with a search, what each does and needs, and a button to start it.
  let cat = null;
  async function openCatalogue(words = "") {
    await load();
    if (!cat) {
      cat = document.createElement("dialog");
      cat.id = "recipe-cat"; cat.className = "explain recipedlg";
      cat.setAttribute("aria-labelledby", "recipe-cat-title");
      document.body.append(cat);
      cat.addEventListener("click", (e) => {
        if (e.target === cat || e.target.closest("[data-close]")) return cat.close();
        const b = e.target.closest("[data-start]");
        if (b) { cat.close(); open(b.dataset.start); }
      });
    }
    const n = st.recipes.filter((r) => r.kind !== "start").length;
    cat.innerHTML = `<div class="explain-head"><span id="recipe-cat-title">All recipes</span><span class="grow"></span><button data-close aria-label="Close">✕</button></div>
      <div class="explain-body rc-cat" tabindex="0"><p class="small muted">A recipe builds a pipeline for a goal, step by step, from your own data. ${n} recipes; not sure which? “Start your own pipeline” looks at your data and proposes one.</p>
      <label class="rc-wide">Search the recipes<input type="search" value="${esc(words)}" placeholder="for example: invoices, duplicates, per month" autocomplete="off"></label>
      <p class="small muted rc-count" role="status"></p><div class="rc-catlist"></div></div>`;
    const input = cat.querySelector("input[type=search]");
    const list = () => {
      const groups = R.catalogue(st.recipes, input.value), k = groups.reduce((a, g) => a + g.items.length, 0);
      cat.querySelector(".rc-count").textContent = k ? `${k} of ${n} recipes` : "No recipe has these words. Try another word, or clear the search.";
      cat.querySelector(".rc-catlist").innerHTML = groups.map((g) => `<h3>${esc(g.group)}</h3><div class="rc-catgrid">${g.items.map((r) => `<section class="rc-item" data-recipe="${esc(r.id)}"><h4>${esc(r.title)}</h4><p>${esc(r.goal)}</p><p class="small"><b>Needs</b></p><ul class="small muted">${R.needs(r).map((x) => `<li>${esc(x)}</li>`).join("")}</ul><button type="button" data-start="${esc(r.id)}" aria-label="Start: ${esc(r.title)}">Start ▸</button></section>`).join("")}</div>`).join("");
    };
    input.addEventListener("input", list);
    list();
    if (!cat.open) cat.showModal();
    input.focus();
  }

  const refresh = () => { if (dlg?.open) paint(); };

  async function act(fn) {
    st.error = ""; st.busy = "working…"; paint();
    try { await fn(); } catch (e) { st.error = e.message; }
    st.busy = ""; paint();
  }

  function paint() {
    if (!dlg) return;
    const r = st.r;
    if (!r) { dlg.innerHTML = `<div class="explain-head"><span id="recipe-title">Start your own pipeline</span><span class="grow"></span><button data-close aria-label="Close">✕</button></div><div class="explain-body"><p class="err">${esc(st.error || "Loading the recipes…")}</p></div>`; return; }
    const s = R.currentStep(r, st.run);
    const ctx = { results: st.results ?? {}, profile: st.profile };
    const card = s ? R.stepCard(r, s, st.run, ctx) : R.stepCard(r, r.steps.at(-1), st.run, ctx);
    const steps = r.steps.filter((x) => R.holds(x.if, st.run.answers));
    const at = s ? steps.indexOf(s) : steps.length;
    dlg.innerHTML = `<div class="explain-head"><span id="recipe-title">${esc(r.kind === "start" ? "Start your own pipeline" : r.title)}</span><span class="grow"></span>${r.kind !== "start" ? `<button class="rc-restart" title="Choose other data or another recipe">↺ Start over</button>` : ""}<button data-close aria-label="Close">✕</button></div>
      <div class="rc-wrap"><ol class="rc-steps" aria-label="Steps of the recipe">${steps.map((x, i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}"${i === at ? ' aria-current="step"' : ""}>${esc(R.stepCard(r, x, st.run, ctx).title)}</li>`).join("")}</ol>
      <div class="explain-body rc-body" tabindex="0">
        ${r.kind !== "start" ? `<p class="small muted">${esc(r.goal)}</p>` : ""}
        ${st.note ? `<p class="small warn">${esc(st.note)}</p>` : ""}
        <h3>${esc(card.title)}</h3>
        <div class="rc-card"><div><b>In</b><p>${esc(card.in)}</p></div><div><b>What happens</b><p>${esc(card.does)}</p></div><div><b>Out</b><p>${esc(card.out)}</p></div></div>
        <form class="rc-form" novalidate>${s ? formHTML(s) : doneHTML()}</form>
        ${st.busy ? `<p class="small muted" role="status">${esc(st.busy)}</p>` : ""}
        ${st.error ? `<p class="err" role="alert">${esc(st.error)}</p>` : ""}
      </div></div>`;
    wire(s);
  }

  const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
  function formHTML(s) {
    const a = st.run.answers, r = st.r;
    const nav = (label, cls = "primary") => `<div class="rc-buttons">${st.run.at > 0 ? `<button type="button" class="rc-back">◂ Back</button>` : ""}<span class="grow"></span><button type="submit" class="${cls}">${esc(label)}</button></div>`;
    if (s.type === "ask" && s.ask === "data") {
      const names = dataNames();
      const add = `<p class="small">Data not here yet? <button type="button" class="rc-add">＋ Add data…</button> <span class="muted">(upload a file, a web address or a public table; then come back here with “Start your own pipeline”)</span></p>`;
      if (r.any_tables) {
        if (!names.length) return `<p>This model has no data yet.</p>${add}`;
        return `<fieldset><legend>Your data</legend>${names.map((n) => `<label class="rc-check"><input type="checkbox" name="t" value="${esc(n)}"${Object.values(a.tables).includes(n) || names.length <= 3 ? " checked" : ""}> ${esc(n)}${host.model().data[n]?.title ? ` <span class="muted small">${esc(host.model().data[n].title)}</span>` : ""}</label>`).join("")}</fieldset>
          <label class="rc-wide">What do you want to do with it? <span class="muted small">(optional, in your own words)</span><input name="text" value="${esc(st.text)}" placeholder="for example: find duplicate customers"></label>${add}${nav("Look at the data ▸")}`;
      }
      return `${(r.tables ?? []).map((t) => {
        const list = [...names.map((n) => ({ name: n, title: n })), ...(t.from_step ? stepTables().map((x) => ({ name: x.name, title: `Result of ${x.title}` })) : [])];
        return `<label class="rc-row"><span>${esc(t.title ?? t.role)}${t.optional ? " <span class='muted small'>(optional)</span>" : ""}</span><select name="${esc(t.role)}">${t.optional || !a.tables[t.role] ? opt("", t.optional ? "none" : "choose…", !a.tables[t.role]) : ""}${list.map((x) => opt(x.name, x.title, a.tables[t.role] === x.name)).join("")}</select></label>`;
      }).join("")}${r.tables.some((t) => t.from_step) && host.model().pipeline.steps.length && !host.results() ? `<p class="small muted">To go on with the result of a step, run the pipeline first.</p>` : ""}${add}${nav("Next ▸")}`;
    }
    if (s.type === "ask" && s.ask === "roles") {
      const rows = [];
      for (const t of r.tables ?? []) {
        if (!a.tables[t.role]) continue;
        const cols = st.profile?.tables.find((x) => x.name === a.tables[t.role])?.columns ?? [];
        rows.push(`<h4>${esc(t.title ?? t.role)}: ${esc(a.tables[t.role].replace(/^step:/, ""))}</h4>`);
        for (const c of t.columns ?? []) {
          const key = `${t.role}.${c.role}`, v = a.roles[key];
          const fits = cols.filter((x) => R.fitsType(c.type, x));
          if (c.many) rows.push(`<fieldset class="rc-row"><legend>${esc(c.title)}${c.optional ? " <span class='muted small'>(optional)</span>" : ""}</legend>${fits.map((x) => `<label class="rc-check"><input type="checkbox" name="${esc(key)}" value="${esc(x.name)}"${[].concat(v ?? []).includes(x.name) ? " checked" : ""}> ${esc(x.name)} <span class="muted small">${esc(x.type)}</span></label>`).join("") || "<span class='muted small'>no column of this type</span>"}</fieldset>`);
          else rows.push(`<label class="rc-row"><span>${esc(c.title)}${c.optional ? " <span class='muted small'>(optional)</span>" : ""}</span><select name="${esc(key)}">${opt("", c.optional ? "none" : "choose…", !v)}${fits.map((x) => opt(x.name, `${x.name} (${x.type}; ${x.sample.slice(0, 3).join(", ")})`, v === x.name)).join("")}</select></label>`);
        }
      }
      const ai = R.canAI("map_columns", host.size()) ? `<button type="button" class="rc-ai-cols">✦ Check the columns with the assistant</button>` : "";
      return `${rows.join("")}${ai ? `<p>${ai}</p>` : ""}${nav("Next ▸")}`;
    }
    if (s.type === "ask" && s.ask === "options") {
      const fields = (s.options ?? []).map((id) => r.options.find((o) => o.id === id)).filter((o) => R.holds(o.if, a)).map((o) => {
        const v = a.options[o.id], name = esc(o.id), why = o.why ? `<span class="muted small">${esc(o.why)}</span>` : "";
        if (o.type === "yesno") return `<label class="rc-check"><input type="checkbox" name="${name}"${v ? " checked" : ""}> ${esc(o.title)} ${why}</label>`;
        if (o.type === "choice") return `<label class="rc-row"><span>${esc(o.title)} ${why}</span><select name="${name}">${o.choices.map((c) => opt(c.value ?? c, c.title ?? c.value ?? c, (c.value ?? c) === v)).join("")}</select></label>`;
        const vals = o.type === "value" ? R.valueChoices(r, o, a, st.profile) : [];
        if (vals.length) return `<label class="rc-row"><span>${esc(o.title)} ${why}</span><select name="${name}">${vals.map((x) => opt(x, x, x === v)).join("")}</select></label>`;
        return `<label class="rc-row"><span>${esc(o.title)} ${why}</span><input name="${name}" ${o.type === "date" ? 'type="date"' : ""}${o.type === "number" ? `type="number" step="any"${o.min !== undefined ? ` min="${o.min}"` : ""}${o.max !== undefined ? ` max="${o.max}"` : ""}` : ""} value="${esc(v ?? "")}"></label>`;
      });
      return `${fields.join("")}${nav("Next ▸")}`;
    }
    if (s.type === "ask" && s.ask === "rule") {
      const cols = ruleCols();
      const list = a.rules.map((x, i) => `<div class="rc-rule" data-i="${i}"><input name="name" value="${esc(x.name)}" aria-label="Rule name"><input name="when" class="mono" value="${esc(x.when)}" aria-label="Condition"><input name="reason" value="${esc(x.reason)}" aria-label="Reason"><button type="button" class="rc-del" data-i="${i}" aria-label="Remove this rule">🗑</button></div>`).join("");
      const ai = R.canAI("rule", host.size());
      return `${list ? `<div class="rc-rules"><div class="rc-rule head"><span>Name</span><span>Condition</span><span>Reason</span><span></span></div>${list}</div>` : `<p class="small muted">No rules of your own: that is fine, the recipe has its own rules.</p>`}
        <p><button type="button" class="rc-newrule">＋ Add a rule</button></p>
        ${ai ? `<label class="rc-wide">Describe a rule <input name="words" placeholder="for example: a card payment above 500 from another country"></label><p><button type="button" class="rc-ai-rule">✦ Turn it into a condition</button></p>` : `<p class="small muted">A condition is a formula over the columns, such as <span class="mono">amount &gt; 500 and card_country != shipping_country</span>. With assistant size M you can describe the rule in words.</p>`}
        ${cols.length ? `<p class="small muted">Columns: <span class="mono">${esc(cols.map(R.exprName).join(", "))}</span></p>` : ""}${nav("Next ▸")}`;
    }
    if (s.type === "ask" && s.ask === "confirm") return `<div class="rc-buttons"><button type="button" class="rc-no">No, stop</button><span class="grow"></span><button type="submit" class="primary">Yes</button></div>`;
    if (s.type === "ask" && s.ask === "pick") {
      if (!st.sug) return `<p class="err">Choose the data first.</p>`;
      const prof = st.profile.tables.map((t) => `<li><b>${esc(t.name)}</b>: ${t.total ?? t.rows} rows, ${t.columns.length} columns (${esc(t.columns.slice(0, 8).map((c) => `${c.name} ${c.type}${c.unique ? ", unique" : ""}`).join("; "))}${t.columns.length > 8 ? "; …" : ""})</li>`).join("");
      const links = st.profile.links.map((l) => `<li>${esc(l.from.table)}.${esc(l.from.column)} → ${esc(l.to.table)}.${esc(l.to.column)} (${Math.round(l.overlap * 100)}% found)</li>`).join("");
      const item = (x, big) => `<button type="button" class="rc-pick${big ? " big" : ""}${x.fits || x.open ? "" : " nofit"}" data-recipe="${esc(x.recipe.id)}"${x.fits || x.open ? "" : ' aria-disabled="true"'}><b>${esc(x.recipe.title)}</b><span class="small">${esc(x.fits ? (x.preview ?? x.recipe.goal) : x.open ? `${x.recipe.goal} You choose the columns yourself: ${x.why}.` : `Does not fit: ${x.why}`)}</span></button>`;
      const ai = R.canAI("pick_recipe", host.size()) && st.text ? `<p><button type="button" class="rc-ai-pick">✦ Let the assistant choose for “${esc(st.text)}”</button></p>` : "";
      return `<details class="rc-profile"><summary>Your data</summary><ul class="small">${prof}</ul>${links ? `<p class="small">Links between the tables:</p><ul class="small">${links}</ul>` : ""}</details>
        <h4>What do you want to do with this data?</h4>${st.sug.top.length ? `<div class="rc-top">${st.sug.top.map((x) => item(x, true)).join("")}</div>` : `<p class="small muted">No recipe fits this data as it is; the list below says what each needs.</p>`}${ai}
        <h4>All recipes</h4>${st.sug.groups.map((g) => `<details class="rc-group"><summary><b>${esc(g.group)}</b> <span class="small muted">${g.items.length}</span></summary>${g.items.map((x) => item(x, false)).join("")}</details>`).join("")}
        <div class="rc-buttons"><button type="button" class="rc-back">◂ Back</button></div>`;
    }
    if (s.type === "build") {
      const adds = state().adds ?? [];
      return `${st.replace.length ? `<p class="small warn">The steps this recipe added last time (${esc(st.replace.join(", "))}) are replaced.</p>` : ""}<p class="small">These steps are added to the pipeline${host.model().pipeline.steps.length ? ", after the steps it has" : ""}:</p><ul class="small mono">${adds.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${nav("Add these steps")}`;
    }
    if (s.type === "run") return `<p class="small">The steps are in the pipeline. <a href="#pipeline" class="rc-go">Look at them first</a>, or run now.</p>${nav("▶ Run the pipeline")}`;
    return "";
  }
  function doneHTML() {
    if (st.run.cancelled) return `<p>Stopped. Nothing was changed.</p>`;
    return `<p>Done. The pipeline is yours now: change a step's settings, add steps or remove them, and run again. The answers are kept in the model, so you can run this recipe again.</p>
      <div class="rc-buttons"><a href="#pipeline" class="rc-go">Open the pipeline</a><span class="grow"></span><button type="button" data-close class="primary">Close</button></div>`;
  }

  function wire(s) {
    const f = dlg.querySelector(".rc-form");
    const q = (sel) => dlg.querySelector(sel);
    q(".rc-restart")?.addEventListener("click", () => act(() => begin("start")));
    q(".rc-back")?.addEventListener("click", () => { st.run = R.back(st.r, st.run); if (st.r.kind === "start") st.sug = null; st.error = ""; paint(); });
    q(".rc-add")?.addEventListener("click", () => { dlg.close(); host.openAddData(); });
    dlg.querySelectorAll(".rc-go").forEach((a) => a.addEventListener("click", () => dlg.close()));
    q(".rc-no")?.addEventListener("click", () => act(() => reply(false)));
    q(".rc-newrule")?.addEventListener("click", () => { st.run.answers.rules = [...readRules(), { name: `own_rule_${st.run.answers.rules.length + 1}`, when: "", weight: 1, reason: "" }]; paint(); });
    dlg.querySelectorAll(".rc-del").forEach((b) => b.addEventListener("click", () => { const l = readRules(); l.splice(Number(b.dataset.i), 1); st.run.answers.rules = l; paint(); }));
    q(".rc-ai-rule")?.addEventListener("click", () => act(async () => { const words = f.elements.words.value.trim(); if (!words) throw new Error("describe the rule first"); st.busy = "the assistant writes the condition…"; paint(); const x = await aiRule(words); st.run.answers.rules = [...readRules(), x]; }));
    q(".rc-ai-cols")?.addEventListener("click", () => act(async () => { st.run.answers.roles = readRoles(f); st.busy = "the assistant checks the columns…"; paint(); const ch = await aiColumns(); st.note = ch.length ? `The assistant changed ${ch.join(", ")}; check them.` : "The assistant agrees with the proposed columns."; }));
    q(".rc-ai-pick")?.addEventListener("click", () => act(async () => { st.busy = "the assistant chooses…"; paint(); const p = await aiPick(st.text); if (!p) throw new Error("the assistant found no recipe for this; choose one below"); st.note = p.why; await reply({ recipe: p.recipe }); }));
    dlg.querySelectorAll(".rc-pick").forEach((b) => b.addEventListener("click", () => { if (b.getAttribute("aria-disabled") === "true") { st.error = b.querySelector(".small").textContent; paint(); return; } act(() => reply({ recipe: b.dataset.recipe })); }));
    f?.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!s) return;
      act(async () => {
        if (s.type === "ask" && s.ask === "data") {
          if (st.r.any_tables) { st.text = f.elements.text?.value.trim() ?? ""; return reply({ tables: [...f.querySelectorAll("input[name=t]:checked")].map((i) => i.value) }); }
          return reply(Object.fromEntries((st.r.tables ?? []).map((t) => [t.role, f.elements[t.role]?.value || undefined])));
        }
        if (s.type === "ask" && s.ask === "roles") return reply(readRoles(f));
        if (s.type === "ask" && s.ask === "options") {
          const v = {};
          for (const id of s.options ?? []) { const el = f.elements[id]; if (!el) continue; v[id] = el.type === "checkbox" ? el.checked : el.value; }
          return reply(v);
        }
        if (s.type === "ask" && s.ask === "rule") return reply(readRules().filter((x) => x.when.trim()));
        return reply(true);
      });
    });
  }
  function readRoles(f) {
    const v = {};
    for (const t of st.r.tables ?? []) for (const c of t.columns ?? []) {
      const key = `${t.role}.${c.role}`;
      if (c.many) v[key] = [...f.querySelectorAll(`input[type=checkbox][name="${CSS.escape(key)}"]:checked`)].map((i) => i.value);
      else if (f.elements[key]) v[key] = f.elements[key].value;
    }
    return v;
  }
  function readRules() {
    return [...dlg.querySelectorAll(".rc-rule[data-i]")].map((row) => ({ name: row.querySelector("[name=name]").value.trim(), when: row.querySelector("[name=when]").value.trim(), reason: row.querySelector("[name=reason]").value.trim(), weight: 1 }));
  }

  // ------------------------------------------------------------ the assistant's tools
  const handlers = {
    find_recipes: async ({ words = "" } = {}) => {
      await load();
      const list = words.trim() ? R.findRecipes(st.recipes, words).map((x) => x.recipe) : st.recipes.filter((r) => r.kind !== "start");
      if (!list.length) return { text: `No recipe matches “${words}”. Without words, find_recipes lists them all.` };
      // All of them: first the ids by group, short enough for the tool loop
      // (which cuts a long result), then what each does.
      const byGroup = words.trim() ? "" : `${R.catalogue(st.recipes).map((g) => `${g.group}: ${g.items.map((r) => r.id).join(", ")}`).join("\n")}\nWhat each does (with words you get only the recipes that match):\n`;
      return { text: `${list.length} recipe(s); read_recipe shows one, start_recipe starts one (recipe start: choose the data first, then the app proposes).\n${byGroup}${list.map((r) => `- ${r.id}: ${r.title} (${r.group}${r.kind === "fragment" ? "; also on the result of a step" : ""}): ${r.goal}`).join("\n")}` };
    },
    open_recipe_catalogue: async ({ words = "" } = {}) => {
      await openCatalogue(words);
      const list = R.catalogue(st.recipes, words).flatMap((g) => g.items);
      return { text: `The window “All recipes” is open${words.trim() ? `, searched for “${words}”` : ""}: ${list.length} recipe(s)${words.trim() ? ` (${list.map((r) => r.id).join(", ") || "none"})` : ""}. The person starts one with its Start button; start_recipe does the same.` };
    },
    read_recipe: async ({ recipe: id } = {}) => {
      await load();
      const r = recipe(id);
      const adds = r.steps.flatMap((s) => s.pipeline ?? []).map((p) => `${p.id} (${p.module})`).join(", ");
      return { id: r.id, title: r.title, goal: r.goal, kind: r.kind ?? "recipe", adds: adds || "nothing (it hands over to the recipe you pick)",
        needs: (r.tables ?? []).map((t) => ({ table: t.role, title: t.title, optional: !!t.optional, columns: (t.columns ?? []).map((c) => `${c.role}: ${c.title}${c.type && c.type !== "any" ? ` (${c.type})` : ""}${c.many ? " (several)" : ""}${c.optional ? " (optional)" : ""}`) })),
        options: (r.options ?? []).map((o) => `${o.id}: ${o.title} (${o.type}, default ${JSON.stringify(o.default)})`),
        steps: r.steps.map((s) => ({ step: s.type === "ask" ? `ask ${s.ask}` : s.type, title: s.title ?? "", in: s.card.in, does: s.card.does, out: s.card.out })) };
    },
    start_recipe: async ({ recipe: id = "start", data = null, words = "" } = {}) => {
      await load();
      recipe(id);
      await begin(id);
      st.text = words;
      // Data given at once: answer the data question with it.
      if (data && R.currentStep(st.r, st.run)?.ask === "data") await reply(st.r.any_tables ? { tables: [].concat(data) } : data);
      refresh();
      return state();
    },
    read_recipe_state: () => state(),
    answer_recipe_question: async ({ answer } = {}) => {
      const s = st.r && R.currentStep(st.r, st.run);
      if (s?.type === "build") throw new Error("this step adds steps to the pipeline: use build_recipe (the person confirms it)");
      const out = await reply(answer);
      refresh();
      return out;
    },
    use_recipe: (args) => useRecipe(args),
    build_recipe: async () => { const out = await build(); refresh(); return out; },
    rerun_recipe: async () => {
      const rec = host.model().recipe;
      if (!rec?.id) throw new Error("this model was not built with a recipe");
      await load();
      await begin(rec.id, { tables: rec.answers?.tables, roles: rec.answers?.roles, options: rec.answers?.options, rules: rec.answers?.rules });
      st.replace = (rec.steps ?? []).filter((id) => host.model().pipeline.steps.some((x) => x.id === id));
      refresh();
      return { ...state(), text: `Recipe “${st.r.title}” started again with the answers of last time. When it builds, it replaces the steps it added before (${st.replace.join(", ") || "none left"}).` };
    },
  };

  return { open, chooseFor, openCatalogue, load, handlers, state, refresh, recipeTitle: (id) => st.recipes?.find((r) => r.id === id)?.title ?? id };
}
