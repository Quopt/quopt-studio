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
// Authoring a guided tour step by step (owner, 2026-12-21). /maketour turns the
// notebook's questions and runs into a tour; here a step that only explains
// (text), shows a page (goto), asks a question (ask) or runs the model (run)
// is added, changed or removed, in the tour panel or with the add_tour_step,
// edit_tour_step and delete_tour_step tools. Texts are edited with
// model-edit.js (tour.<n>.title|text). n counts from 1.
// This module is pure (no DOM): ws.js shows and wires it, the tests run it in Node.

// The pages a goto step can show; the same check as model-file.js (^#[a-z]+$).
export const TOUR_PAGES = ["#home", "#model", "#data", "#pipeline", "#analysis", "#scenarios", "#output", "#log"];
export const TOUR_ACTIONS = ["text", "ask", "run", "goto"];

// What a question of the tour is about, as one word: model, step:<id>, chart:<variable>,
// scenarios or dominance (the object of the step, as in a notebook cell).
export function aboutOf(o) {
  if (!o) return "model";
  return o.type === "step" ? `step:${o.id}` : o.type === "chart" ? `chart:${o.variable ?? ""}` : o.type;
}
export function objectOf(about) {
  const a = String(about ?? "model").trim();
  if (a === "model" || a === "") return { type: "model" };
  if (a === "scenarios" || a === "dominance") return { type: a };
  const m = /^(step|chart):(.+)$/.exec(a);
  if (!m) throw new Error("about is model, step:<id>, chart:<variable>, scenarios or dominance");
  return m[1] === "step" ? { type: "step", id: m[2] } : { type: "chart", variable: m[2] };
}

const clean = (v, max = 4000) => String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);
const steps = (model) => model.notebook?.tour?.steps ?? [];
// What a tool returns about a step: flat, so the language model reads it at once.
const brief = (st) => ({ title: st.title, action: st.action ?? "text", ...(st.goto ? { goto: st.goto } : {}), ...(st.ask ? { ask: st.ask, about: aboutOf(st.object) } : {}) });

function at(model, n) {
  const st = steps(model)[Number(n) - 1];
  if (!st) throw new Error(`no tour step ${n}; the tour has ${steps(model).length} step(s)`);
  return st;
}

// Sets the action of a step: text (none), ask (with a question), run, or goto (a page).
function setAction(st, { action, goto, ask, about }) {
  const a = action == null || action === "" ? (goto ? "goto" : ask ? "ask" : st.action ?? "text") : String(action);
  if (!TOUR_ACTIONS.includes(a)) throw new Error(`action is one of ${TOUR_ACTIONS.join(", ")}`);
  if (a === "goto") {
    const g = String(goto ?? st.goto ?? "").trim().toLowerCase();
    const page = g.startsWith("#") ? g : `#${g}`;
    if (!TOUR_PAGES.includes(page)) throw new Error(`goto is a page: ${TOUR_PAGES.join(", ")}`);
    st.goto = page;
  } else delete st.goto;
  if (a === "ask") {
    const q = clean(ask ?? st.ask ?? "", 500);
    if (!q) throw new Error("an ask step needs the question in ask");
    st.ask = q;
    if (about !== undefined) st.object = objectOf(about);
    else st.object ??= { type: "model" };
  } else { delete st.ask; delete st.object; delete st.needs_run; }
  if (a === "text") delete st.action; else st.action = a;
}

// Adds a step after step `after` (0: at the start; left out: at the end). A model without a tour gets one.
export function addTourStep(model, { after, title, text = "", action, goto, ask, about } = {}) {
  const t = clean(title, 200);
  if (!t) throw new Error("a tour step needs a title");
  model.notebook = model.notebook ?? {};
  model.notebook.tour = model.notebook.tour ?? { title: model.title ? `${model.title}: a tour` : "Tour", steps: [] };
  const list = model.notebook.tour.steps = model.notebook.tour.steps ?? [];
  const pos = after == null || after === "" ? list.length : Math.trunc(Number(after));
  if (!Number.isFinite(pos) || pos < 0 || pos > list.length) throw new Error(`after is a step number from 0 to ${list.length}`);
  const st = { title: t, text: clean(text) };
  setAction(st, { action: action ?? (goto ? "goto" : ask ? "ask" : "text"), goto, ask, about });
  list.splice(pos, 0, st);
  return { n: pos + 1, steps: list.length, ...brief(st) };
}

export function editTourStep(model, n, { title, text, action, goto, ask, about } = {}) {
  const st = at(model, n);
  if (title !== undefined) { const t = clean(title, 200); if (!t) throw new Error("a tour step needs a title"); st.title = t; }
  if (text !== undefined) st.text = clean(text);
  if (action !== undefined || goto !== undefined || ask !== undefined || about !== undefined) setAction(st, { action, goto, ask, about });
  return { n: Number(n), steps: steps(model).length, ...brief(st) };
}

export function deleteTourStep(model, n) {
  at(model, n);
  const list = model.notebook.tour.steps;
  const [gone] = list.splice(Number(n) - 1, 1);
  if (!list.length) delete model.notebook.tour;
  return { deleted: gone.title, steps: list.length };
}

// Moves step n to position `to` (both from 1).
export function moveTourStep(model, n, to) {
  at(model, n);
  const list = model.notebook.tour.steps, k = Math.trunc(Number(to));
  if (!(k >= 1 && k <= list.length)) throw new Error(`to is a step number from 1 to ${list.length}`);
  const [st] = list.splice(Number(n) - 1, 1);
  list.splice(k - 1, 0, st);
  return { n: k, steps: list.length };
}
