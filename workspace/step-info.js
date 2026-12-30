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
// What the app knows about a step type next to its definition: the part "app" of
// steps/<name>/step.json and steps/<name>/columns.js. Every file that needs such knowledge
// asks here; none keeps a list of step types of its own. Pure; tested in tests/step-info.test.mjs.
import { INFO, COLUMNS } from "../steps/info.js";

const none = Object.freeze({});
export const infoOf = (id) => (Object.hasOwn(INFO, id) ? INFO[id] : none);
// The step types marked with a use, such as "calculates_by_itself"; what each means: steps/README.md.
export const typesWith = (use) => Object.keys(INFO).filter((id) => INFO[id].uses?.includes(use));
// {step type: value} of one field, for the step types that have it.
export const fieldOf = (key) => Object.fromEntries(Object.entries(INFO).filter(([, x]) => x[key] !== undefined).map(([id, x]) => [id, x[key]]));

// ---- the columns that come out of a step, from its settings
const codeOf = (id) => (Object.hasOwn(COLUMNS, id) ? COLUMNS[id] : none);
// A name in step.json: "{into}|{method=rank}_{column}" is the first form whose settings are filled in.
export function columnName(form, p) {
  let last = "";
  for (const one of form.split("|")) {
    let whole = true;
    last = one.replace(/\{(\w+)(?:=(\w+))?\}/g, (_, key, usual) => { const v = p[key] ?? usual; if (!v) whole = false; return String(v); });
    if (whole) return last;
  }
  return last;
}
const added = (rule, p) => (rule.adds ?? []).map((a) => ({ name: columnName(a.name, p), type: a.type ?? null }));
const plusFor = (cols, ...more) => [...cols.filter((c) => !more.some((m) => m.name === c.name)), ...more];

// The columns after step s, or null when only a run can tell. cols(ref): the columns of a result
// ([{name, …}]) or null; own(name, type): how the caller writes a column that the step makes.
export function columnsAfter(s, cols, own) {
  const p = s.params ?? {}, rule = infoOf(s.module).columns, code = codeOf(s.module);
  const c = cols(s.inputs?.data ?? Object.values(s.inputs ?? {})[0]);
  if (code.out) return c || code.withoutInput ? code.out({ p, s, c, cols, own, plus: plusFor, find: (n) => c?.find((x) => x.name === n) }) : null;
  if (!c || !rule?.keeps || rule.more_after_a_run) return null;
  if ((rule.needs ?? []).some((form) => !form.split("|").some((k) => p[k]))) return null;
  return rule.adds ? plusFor(c, ...added(rule, p).map((a) => own(a.name, a.type))) : c;
}
// The names a step makes or changes, when it hands on every other column as it is; else null.
export function columnsMade(s) {
  const p = s.params ?? {}, code = codeOf(s.module), rule = infoOf(s.module).columns;
  return code.made ? code.made(p) : rule?.keeps ? added(rule, p).map((a) => a.name) : null;
}
// Where a column of a result comes from, for a step with its own rule: {anyOutput, from(…)} or null.
export const originRule = (id) => (codeOf(id).from ? codeOf(id) : null);
export const inRecipe = (id) => codeOf(id).inRecipe ?? null;
