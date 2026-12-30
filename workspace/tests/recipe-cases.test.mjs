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
// node app/workspace/tests/recipe-cases.test.mjs [recipe ...] — every build
// recipe on test data with a known outcome (recipe-cases.mjs): it is found by
// what a person types, it is among the three proposals for its data, its
// questions are answered as the form would, and the pipeline it builds runs in
// CPython and finds what was planted. Without python3 with numpy the pipelines
// are only built.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as R from "../recipe.js";
import { CASES, pipelineBefore } from "./recipe-cases.mjs";
import { stepFile } from "./step-files.mjs";

const APP = new URL("../../", import.meta.url), ROOT = new URL("../", APP);
const recipes = JSON.parse(readFileSync(new URL("recipes/index.json", APP), "utf8")).recipes.map((f) => R.parseRecipe(readFileSync(new URL(`recipes/${f}`, APP), "utf8")));
const meta = (id) => stepFile(id);
const only = process.argv.slice(2);
const TODAY = "2025-12-31";
if (!only.length) for (const r of recipes) assert.ok(r.kind === "start" || CASES.some((c) => c.recipe === r.id), `${r.id} has a case`);

// The Python to run with: the first that has every package, else one with numpy.
const has = (cmd, imports) => spawnSync(cmd[0], [...cmd.slice(1), "-c", `import ${imports}`]).status === 0;
const PYTHONS = [["python3"], ["python"], ["py", "-3"], ["py", "-3.13"]];
const python = PYTHONS.find((c) => has(c, "numpy, scipy, statsmodels, sklearn")) ?? PYTHONS.find((c) => has(c, "numpy")) ?? null;

const dir = new URL("test/out/recipe-cases/", ROOT);
mkdirSync(dir, { recursive: true });
const csv = (t) => [t.columns, ...t.rows].map((r) => r.map((v) => (v === null || v === undefined ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(",")).join("\n") + "\n";

// The questions, answered with what the recipe proposes and the case's own answers.
export function answerAll(r, profile, c, today = TODAY) {
  const m = R.matchRecipe(r, profile);
  assert.ok(m.fits, `${r.id} fits its data: ${R.whyNot(r, m, profile)}`);
  let run = R.startRun(r);
  for (let s; (s = R.currentStep(r, run)) && s.type === "ask";) {
    R.stepCard(r, s, run, { profile });
    let v = {};
    if (s.ask === "data") v = m.tables;
    else if (s.ask === "roles") { v = { ...m.roles, ...(c.roles ?? {}) }; }
    else if (s.ask === "options") v = Object.fromEntries((s.options ?? []).filter((id) => R.holds(r.options.find((o) => o.id === id).if, run.answers)).map((id) => [id, c.options?.[id] ?? run.answers.options[id]]));
    else if (s.ask === "rule") v = [];
    run = R.fillDefaults(r, R.answer(r, run, v, { profile }), profile, today);
  }
  return run;
}

async function test(c, k) {
  const name = `${c.recipe}_${k}`, r = recipes.find((x) => x.id === c.recipe);
  assert.ok(r, `no recipe ${c.recipe}`);
  for (const text of c.ask) assert.equal(R.findRecipes(recipes, text)[0]?.recipe.id, r.id, `“${text}” finds ${r.id}, not ${R.findRecipes(recipes, text).slice(0, 3).map((x) => `${x.recipe.id} ${x.score}`)}`);
  const data = c.data(), profile = R.profileData(c.before ? { "step:earlier.data": data[c.before.data] } : data);
  const top = R.suggest(recipes, profile).top.map((x) => x.recipe.id);
  assert.equal(R.suggest(recipes, profile, { text: c.ask[0] }).top[0].recipe.id, r.id, "first for these words and data");
  const run = answerAll(r, profile, c);
  const before = pipelineBefore(c, "io.csv_source", (id) => meta(id).version);
  const built = R.materialise(r, run.answers, { existing: before.map((s) => s.id), sourceFor: () => ({ module: "io.csv_source", version: meta("io.csv_source").version, params: {} }), versionOf: (id) => meta(id).version, profile });
  assert.ok(!JSON.stringify(built.steps).match(/\{(col|opt|data|expr|item):?/), `no placeholder left: ${JSON.stringify(built.steps).match(/.{40}\{(col|opt|data|expr|item):?.{40}/)?.[0]}`);
  assert.equal(R.currentStep(r, R.answer(r, run, built)).type, "run");
  if (!python) return { name, top };
  const steps = [...before, ...built.steps].map((s) => {
    if (s.module !== "io.csv_source") return s;
    writeFileSync(new URL(`${name}_${s.params.data}.csv`, dir), csv(data[s.params.data]));
    return { ...s, params: { path: `test/out/recipe-cases/${name}_${s.params.data}.csv` } };
  });
  const f = new URL(`${name}.json`, dir);
  writeFileSync(f, JSON.stringify({ schema_version: "0.1", id: name, title: c.name ?? r.title, steps }, null, 1));
  const out = await new Promise((done) => {
    const p = spawn(python[0], [...python.slice(1), fileURLToPath(new URL("python/tools/run_workflow.py", ROOT)), fileURLToPath(f), "--json"]);
    let o = "", e = "";
    p.stdout.on("data", (d) => (o += d)); p.stderr.on("data", (d) => (e += d));
    p.on("close", (code) => done({ code, o, e }));
  });
  const lacks = out.code !== 0 && out.e.match(/No module named '([\w.]+)'/)?.[1];
  if (lacks && !/^(qstudio|numpy)/.test(lacks) && ![`steps/${lacks}/step.py`, `steps/_shared/${lacks}.py`].some((f) => existsSync(new URL(f, APP)))) return { name, top, lacks }; // the browser test runs these
  assert.equal(out.code, 0, out.e.slice(-1500));
  const res = JSON.parse(out.o);
  const get = (key) => {
    const [tid, o] = key.split("."), t = res.tables[`${built.ids[tid]}.${o}`] ?? res.previews[`${built.ids[tid]}.${o}`];
    assert.ok(t, `no ${key}; there are ${Object.keys({ ...res.tables, ...res.previews }).join(", ")}`);
    const names = t.schema.map((x) => x.name);
    return { names, rows: t.rows, n: t.num_rows, col: (n) => { assert.ok(names.includes(n), `${key} has no column ${n}: ${names}`); return t.rows.map((r) => r[names.indexOf(n)]); } };
  };
  c.check(get, run);
  return { name, top };
}

if (!python) console.log("recipe-cases: no Python with numpy found; the pipelines are built but not run");
const list = CASES.map((c, i) => [c, i]).filter(([c]) => !only.length || only.includes(c.recipe));
const failed = [], notTop = [], notRun = [];
const queue = [...list];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let x; (x = queue.shift());) {
    const [c, i] = x, label = c.name ?? c.recipe;
    try { const o = await test(c, i); if (!c.ambiguous && !o.top.includes(c.recipe)) notTop.push(`${label} (proposed: ${o.top.join(", ")})`); else if (o.lacks) { notRun.push(label); console.log(`--  ${label}: built, not run (this Python has no ${o.lacks})`); } else console.log(`ok  ${label}`); } catch (e) { failed.push(`${label}: ${e.message}`); }
  }
}));
if (notTop.length) failed.push(...notTop.map((x) => `not among the three proposals for its own data: ${x}`));
if (failed.length) { console.log(`\nFAIL\n- ${failed.join("\n- ")}`); process.exit(1); }
console.log(`recipe-cases.test: ok (${list.length} cases${notRun.length ? `, ${notRun.length} built but not run: no Python here has every package` : ""})`);
