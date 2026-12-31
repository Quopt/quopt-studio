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
// Is every step type complete? Reads the folders app/steps/<name>/ (steps/GUIDE.md) and names what is missing,
// so a new step type cannot forget the help page, the words of a language or the category. Also: the columns
// that the page expects are those that came out of the example.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { STEPS, stepFile, stepNames } from "./step-files.mjs";
import { INFO } from "../../steps/info.js";
import { STEP_WORDS } from "../../steps/words.js";
import { CATEGORIES } from "../catalog.js";
import { columnsAfter, columnsMade, infoOf, typesWith } from "../step-info.js";
import { kindsNamed } from "../new-step.js";

// The column chooser still offers every column after Show a table, also when it shows a few (known, 2026-12-30).
const KNOWN = ["viz_table"];
const LANGUAGES = Object.keys(STEP_WORDS), wrong = [], bad = (n, t) => wrong.push(`${n}: ${t}`);
const names = stepNames(), defs = names.map((n) => stepFile(n));
// A story may calculate these by itself, without the person pressing Run. A step type comes on this list
// only after its code was read for that: no Python, SQL or script from the file, no address, no file.
const READ_FOR_THIS = ["data.filter", "data.join", "data.head", "io.embedded_source", "viz.chart", "data.select", "data.sort", "data.compute", "stats.aggregate", "data.recode", "data.missing", "data.distinct",
  "data.stack", "data.pivot", "data.unpivot", "viz.table", "data.bin", "data.top_n", "data.window", "viz.kanban", "sim.cases_and_checks", "sim.water_over_land", "viz.map", "stats.scenario_compare", "viz.dashboard", "harm.reference_period"];
assert.deepEqual(typesWith("calculates_by_itself").sort(), [...READ_FOR_THIS].sort(), "a step type that calculates by itself needs a review first");

const guide = readFileSync(new URL("README.md", STEPS), "utf8"), USES = [...guide.matchAll(/^- `(\w+)`:/gm)].map((m) => m[1]);
const FILES = ["step.json", "step.py", "help.md", ...LANGUAGES.map((l) => `words.${l}.json`)], MORE = ["columns.js", "explain.json", "tests", "__pycache__"];
const APP = ["order", "category", "main", "names", "choices", "columns", "seconds_per_million_rows", "uses"];
for (const [i, n] of names.entries()) {
  const d = defs[i], a = d.app ?? {}, settings = Object.keys(d.params?.properties ?? {}), there = readdirSync(new URL(`${n}/`, STEPS));
  for (const f of FILES) if (!there.includes(f)) bad(n, `${f} is missing`);
  for (const f of there) if (!FILES.includes(f) && !MORE.includes(f)) bad(n, `${f} does not belong here`);
  for (const f of there.filter((x) => x.includes("."))) if (/\bTODO\b/.test(readFileSync(new URL(`${n}/${f}`, STEPS), "utf8"))) bad(n, `${f} still has a TODO`);
  if (d.implementation?.entry !== n) bad(n, `implementation.entry is ${d.implementation?.entry}`);
  if (!CATEGORIES.some((c) => c.id === a.category && c.id !== "other")) bad(n, `app.category ${a.category} is no category`);
  for (const k of Object.keys(a)) if (!APP.includes(k)) bad(n, `app.${k} is not known`);
  for (const u of a.uses ?? []) if (!USES.includes(u)) bad(n, `use ${u} is not known`);
  const holes = (a.columns?.adds ?? []).flatMap((x) => [...x.name.matchAll(/\{(\w+)/g)].map((m) => m[1]));
  for (const k of [...(a.main ?? []), ...Object.keys(a.names ?? {}), ...Object.keys(a.choices ?? {}), ...holes, ...(a.columns?.needs ?? []).flatMap((x) => x.split("|"))]) if (!settings.includes(k)) bad(n, `the setting ${k} does not exist`);
  for (const l of LANGUAGES) {
    const w = stepFile(n, `words.${l}.json`);
    for (const t of [...(w.names ?? []), ...(w.add ?? []), ...Object.values(w.choices ?? {}).flatMap((c) => Object.values(c).flat())]) { try { new RegExp(t, "iu"); } catch (e) { bad(n, `words.${l}.json: ${t}: ${e.message}`); } }
    for (const [k, c] of Object.entries(w.choices ?? {})) {
      const p = d.params?.properties?.[k], all = p?.enum ?? p?.items?.enum;
      if (!p) bad(n, `words.${l}.json: the setting ${k} does not exist`);
      else if (all) for (const v of Object.keys(c)) if (!all.map(String).includes(v)) bad(n, `words.${l}.json: ${k} has no choice ${v}`);
    }
    for (const t of w.try ?? []) if (!kindsNamed(t, defs).some((x) => (x.id ?? x) === d.id)) bad(n, `words.${l}.json: “${t}” does not find this step type`);
  }
  // the columns the page expects, against those that came out
  if (!there.includes("tests")) continue;
  const x = stepFile(n, "tests/example.json"), refs = Object.fromEntries(Object.keys(x.inputs ?? {}).map((k) => [k, `${k}.data`])), s = { id: "it", module: d.id, version: d.version, params: x.step.params, inputs: refs };
  const cols = (ref) => x.inputs?.[String(ref).split(".")[0]]?.columns.map((c) => ({ name: c })) ?? null, out = columnsAfter(s, cols, (name) => ({ name }));
  const got = x.outputs[d.outputs[0].name]?.columns;
  if (out && got && !KNOWN.includes(n) && JSON.stringify(out.map((c) => c.name)) !== JSON.stringify(got)) bad(n, `the page expects the columns ${out.map((c) => c.name)}; the example has ${got}`);
}
for (const id of Object.keys(INFO)) if (!defs.some((d) => d.id === id)) bad(id, "is in steps/info.js without a folder");
assert.deepEqual(wrong, [], wrong.join("\n"));
assert.equal(infoOf("toString").category, undefined);
assert.equal(columnsMade({ module: "stats.describe", params: {} }), null);
console.log(`step types complete (${names.length}, ${names.filter((n) => readdirSync(new URL(`${n}/`, STEPS)).includes("tests")).length} with an example)`);
