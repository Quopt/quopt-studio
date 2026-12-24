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
// In-place editing of a model file (owner, 2026-12-19). Every text in the .qs
// can be changed where it is shown: click it, type, Enter or click away keeps
// the change as a draft in this browser, Esc cancels, and only "Save model"
// writes the file. What the assistant learns (other names of a variable, the
// main chart) is stored without asking and can be undone, renamed or removed;
// a tour can be made from the notebook. The licence and source of external
// data, the model id and the format version stay locked.
//
// Paths name one text of the model:
//   title, field, description, theory, references, exercises, notes
//   data.<name>.title, data.<name>.description   (licence, source, attribution: locked)
//   step.<id>.title                              (a step of the model pipeline)
//   tour.title, tour.<n>.title, tour.<n>.text     (n counts from 1)
//   story.<n>.text                               (a text of the notebook story, n counts from 1)
//   question.<n>.question, question.<n>.answer   (the prewritten questions of the notebook)
//   note.<step>                                  (what the maker says about a step under How is this calculated)
//   variant.<name>.title, scenario.<name>.title   (the names shown for them; the name itself stays)
//   alias.<word>        the variable another word stands for; "" removes it
//   loop.<loop>         the name of a feedback loop; "" removes it
//   main_variable       the variable of the main chart
// This module is pure (no DOM): ws.js shows and wires it, the tests run it in Node.

import { questionsOf, editQuestion, notesOf, setNote } from "./story.js";

export const LOCKED = ["id", "qs_model", "version"];
const LOCKED_DATA = ["licence", "license", "source", "attribution", "embedded"];
const TOP = { title: ["title"], field: ["field"], description: ["description"], theory: ["provenance", "theory"], references: ["provenance", "references"], exercises: ["provenance", "exercises"], notes: ["provenance", "notes"] };
const LISTS = new Set(["references", "exercises"]);
const MAX = 20000;

const clean = (v) => String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, MAX);
const lines = (v) => clean(v).split("\n").map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean);

function split(path) {
  const p = String(path ?? "");
  for (const pre of ["alias.", "loop.", "note."]) if (p.startsWith(pre)) return [pre.slice(0, -1), p.slice(pre.length)];
  return p.split(".");
}
function lockedWhy(model, parts) {
  if (LOCKED.includes(parts[0])) return `${parts[0]} is locked: it identifies the model and its format`;
  if (parts[0] === "data" && LOCKED_DATA.includes(parts[2])) return `the ${parts[2]} of data ${parts[1]} is locked: it states where external data comes from and on which terms`;
  return null;
}
const storyText = (model, n) => { const b = Array.isArray(model.notebook?.story) ? model.notebook.story[Number(n) - 1] : null; return b?.type === "text" ? b : null; };
const tourSteps = (model) => model.notebook?.tour?.steps ?? [];

// The current value of a path (a list as one line per item), or undefined.
export function readText(model, path) {
  const parts = split(path);
  const [a, b, c] = parts;
  if (TOP[a] && parts.length === 1) {
    const v = TOP[a].reduce((o, k) => o?.[k], model);
    return Array.isArray(v) ? v.join("\n") : v;
  }
  if (LOCKED.includes(a)) return model[a];
  if (a === "data") return model.data?.[b]?.[c];
  if (a === "step") return (model.pipeline?.steps ?? []).find((s) => s.id === b)?.title;
  if (a === "tour") return b === "title" ? model.notebook?.tour?.title : tourSteps(model)[Number(b) - 1]?.[c];
  if (a === "story") return c === "text" ? storyText(model, b)?.text : undefined;
  if (a === "question") return ["question", "answer"].includes(c) ? questionsOf(model).find((q) => q.n === Number(b))?.[c] : undefined;
  if (a === "note") return notesOf(model)[b];
  if (a === "variant") return c === "title" ? model.variants?.[b]?.title : undefined;
  if (a === "scenario") return c === "title" ? model.scenarios?.[b]?.title : undefined;
  if (a === "alias") return model.assistant?.aliases?.[b];
  if (a === "loop") return model.assistant?.loop_names?.[b];
  if (a === "main_variable") return model.assistant?.main_variable;
  return undefined;
}

// Change one text. Returns {path, before, after}; throws on a locked or unknown path.
export function editText(model, path, value) {
  const parts = split(path);
  const [a, b, c] = parts;
  const why = lockedWhy(model, parts);
  if (why) throw new Error(why);
  const before = readText(model, path);
  const v = clean(value);
  if (TOP[a] && parts.length === 1) {
    if (a === "title" && !v) throw new Error("a model needs a title");
    const [k1, k2] = TOP[a];
    const val = LISTS.has(a) ? lines(value) : v;
    if (k2) { model[k1] = typeof model[k1] === "object" && model[k1] ? model[k1] : (model[k1] ? { notes: String(model[k1]) } : {}); if (val === "" || (Array.isArray(val) && !val.length)) delete model[k1][k2]; else model[k1][k2] = val; }
    else if (v === "" && a !== "title") delete model[k1]; else model[k1] = val;
  } else if (a === "data") {
    const d = model.data?.[b];
    if (!d) throw new Error(`no data '${b}' in this model`);
    if (!["title", "description"].includes(c)) throw new Error(`data.${b}.${c ?? ""} cannot be edited; title and description can`);
    if (v) d[c] = v; else delete d[c];
  } else if (a === "step") {
    const s = (model.pipeline?.steps ?? []).find((x) => x.id === b);
    if (!s) throw new Error(`no step '${b}' in the model pipeline`);
    if (c !== "title") throw new Error("only the name (title) of a step is edited here; its settings are on the Pipeline page");
    if (v) s.title = v.slice(0, 80); else delete s.title;
  } else if (a === "tour") {
    if (!model.notebook?.tour) throw new Error("this model has no tour; make one from the notebook first");
    if (b === "title") { model.notebook.tour.title = v || model.notebook.tour.title; }
    else {
      const st = tourSteps(model)[Number(b) - 1];
      if (!st || !["title", "text"].includes(c)) throw new Error(`no tour step ${b} with a ${c ?? "field"}`);
      if (c === "title" && !v) throw new Error("a tour step needs a title");
      st[c] = v;
    }
  } else if (a === "story") {
    const x = c === "text" ? storyText(model, b) : null;
    if (!x) throw new Error(`no text ${b} in the story of the notebook`);
    if (!v) throw new Error("a text of the story cannot be empty; remove the block instead");
    x.text = v;
  } else if (a === "question") {
    if (!["question", "answer"].includes(c)) throw new Error("of a question, its question and its answer can be edited");
    editQuestion(model, b, { [c]: v });
  } else if (a === "note") {
    setNote(model, b, v);
  } else if (a === "variant" || a === "scenario") {
    const x = (a === "variant" ? model.variants : model.scenarios)?.[b];
    if (!x) throw new Error(`no ${a} '${b}' in this model`);
    if (c !== "title") throw new Error(`only the title of a ${a} is edited here`);
    if (v) x.title = v.slice(0, 80); else delete x.title;
  } else if (a === "alias") {
    const word = clean(b).toLowerCase();
    if (!word) throw new Error("name the other word");
    const al = { ...(model.assistant?.aliases ?? {}) };
    if (v) al[word] = v; else delete al[word];
    model.assistant = { ...(model.assistant ?? {}), aliases: al };
  } else if (a === "loop") {
    const ln = { ...(model.assistant?.loop_names ?? {}) };
    if (v) ln[b] = v.slice(0, 60); else delete ln[b];
    model.assistant = { ...(model.assistant ?? {}), loop_names: ln };
  } else if (a === "main_variable") {
    model.assistant = { ...(model.assistant ?? {}) };
    if (v) model.assistant.main_variable = v; else delete model.assistant.main_variable;
  } else {
    throw new Error(`'${path}' is not a text of the model; editable: ${Object.keys(TOP).join(", ")}, data.<name>.title|description, step.<id>.title, tour.title, tour.<n>.title|text, story.<n>.text, question.<n>.question|answer, note.<step>, variant.<name>.title, scenario.<name>.title, alias.<word>, loop.<loop>, main_variable`);
  }
  return { path: String(path), before: before ?? null, after: readText(model, path) ?? null };
}

// Every text of the model, for the assistant (AI-first) and the review list:
// {path, label, value, multiline, locked}.
export function editableTexts(model) {
  const out = [];
  const add = (path, label, multiline = false) => out.push({ path, label, value: readText(model, path) ?? "", multiline, locked: !!lockedWhy(model, split(path)) });
  add("title", "Title"); add("field", "Field"); add("description", "Description", true); add("theory", "Theory", true);
  add("references", "References (one per line)", true); add("exercises", "Exercises (one per line)", true);
  if (model.provenance?.notes && !model.provenance?.theory) add("notes", "Notes", true);
  for (const k of LOCKED) add(k, k);
  for (const [n, d] of Object.entries(model.data ?? {})) {
    add(`data.${n}.title`, `Data ${n}: title`); add(`data.${n}.description`, `Data ${n}: description`, true);
    for (const k of ["licence", "source", "attribution"]) if (d?.[k]) add(`data.${n}.${k}`, `Data ${n}: ${k}`);
  }
  for (const s of model.pipeline?.steps ?? []) add(`step.${s.id}.title`, `Step ${s.id}: name`);
  if (model.notebook?.tour) {
    add("tour.title", "Tour: title");
    tourSteps(model).forEach((_, i) => { add(`tour.${i + 1}.title`, `Tour step ${i + 1}: title`); add(`tour.${i + 1}.text`, `Tour step ${i + 1}: text`, true); });
  }
  (Array.isArray(model.notebook?.story) ? model.notebook.story : []).forEach((b, i) => { if (b?.type === "text") add(`story.${i + 1}.text`, `Story, text ${i + 1}`, true); });
  for (const q of questionsOf(model)) { add(`question.${q.n}.question`, `Question ${q.n}`); add(`question.${q.n}.answer`, `Question ${q.n}: answer`, true); }
  for (const id of Object.keys(notesOf(model))) add(`note.${id}`, `How step ${id} is calculated`, true);
  for (const n of Object.keys(model.variants ?? {})) add(`variant.${n}.title`, `Variant ${n}: title`);
  for (const n of Object.keys(model.scenarios ?? {})) add(`scenario.${n}.title`, `Scenario ${n}: title`);
  for (const w of Object.keys(model.assistant?.aliases ?? {})) add(`alias.${w}`, `Other name “${w}”`);
  for (const l of Object.keys(model.assistant?.loop_names ?? {})) add(`loop.${l}`, `Loop ${l}: name`);
  add("main_variable", "Main chart: variable");
  return out;
}

// ---------------------------------------------------------------- other names, learned
// After "which variable do you mean?" the person names it again, or clicks ✦
// on its chart. The word of the first question that the second one dropped is
// another name for that variable: "why does bevolking fall?" → (✦ on
// Population) → bevolking = pop. noise: question and trend words of every
// language (phrase packs), never a name.
const tokens = (q) => (String(q ?? "").toLowerCase().match(/[\p{L}][\p{L}\d'-]*/gu) ?? []);
export function learnAlias(failedQ, resolvedQ, target, { labels = [], aliases = {}, noise = [] } = {}) {
  if (!target?.name) return null;
  const known = new Set([...labels.flatMap((l) => tokens(`${l.title ?? ""} ${l.name ?? ""}`)), ...Object.keys(aliases).flatMap(tokens), ...tokens(target.name), ...tokens(target.title)]);
  const stop = new Set(noise.flatMap(tokens));
  const later = new Set(tokens(resolvedQ));
  const first = tokens(failedQ);
  const keep = first.map((w) => w.length >= 3 && !stop.has(w) && !known.has(w) && !later.has(w));
  const words = first.filter((_, i) => keep[i]);
  if (!words.length) return null;
  // Two neighbouring words make one name ("labour force"); otherwise the longest word.
  for (let i = 0; i + 1 < first.length; i++) if (keep[i] && keep[i + 1] && words.length === 2) return `${first[i]} ${first[i + 1]}`;
  const w = words.slice().sort((x, y) => y.length - x.length)[0];
  return aliases[w] ? null : w;
}

// ---------------------------------------------------------------- a tour from the notebook
// The notebook's questions and runs, oldest first, become the steps of a tour
// (Ctrl+K "Make tour from notebook"; it replaces the tour, with Undo).
const firstSentences = (t, n = 2) => clean(t).split(/(?<=[.!?])\s+/).slice(0, n).join(" ");
const shortTitle = (q) => { const t = clean(q).replace(/[?.!]+$/, ""); return t.length > 48 ? `${t.slice(0, 46).replace(/\s+\S*$/, "")}…` : t; };
export function tourFromCells(cells, { title = "Model", description = "" } = {}) {
  const steps = [];
  const seen = new Set();
  let ran = false;
  for (const c of [...(cells ?? [])].reverse()) {
    if (c.errors || c.status) continue;
    if (c.kind === "run") {
      if (ran) continue;
      ran = true;
      steps.push({ title: c.pipeline === "analysis" ? "Run the analysis" : "Run it", text: `Press Run. The result lands in the notebook${c.title ? ` as “${clean(c.title)}”` : ""}, with its tables and charts.`, action: "run" });
    } else if (c.kind === "ask" && c.question && !seen.has(clean(c.question).toLowerCase())) {
      seen.add(clean(c.question).toLowerCase());
      const said = c.answer?.before || c.answer?.text || c.text || "";
      const o = c.object;
      steps.push({ title: shortTitle(c.question), text: firstSentences(said) || "The app answers from the model's own numbers.", action: "ask", ask: clean(c.question),
        ...(o?.type ? { object: { type: o.type, ...(o.variable ? { variable: o.variable } : {}), ...(o.type === "step" && o.id ? { id: o.id } : {}) } } : {}),
        ...(ran || o?.type === "chart" || o?.type === "scenarios" ? { needs_run: true } : {}) });
    }
    if (steps.length >= 12) break;
  }
  if (!steps.length) throw new Error("the notebook has no questions or runs to make a tour from");
  if (description && steps[0]?.ask !== "What does this model do?") steps.unshift({ title: clean(title), text: firstSentences(description, 3) });
  return { title: `${clean(title)}: a short tour`, steps };
}

// ---------------------------------------------------------------- review concepts and relations
// One list of everything the assistant proposed or learned, for Ctrl+K
// "Review concepts and relations": other names of variables, loop names, the
// main chart, and relations between sources (proposed or confirmed). Each item
// can be confirmed, edited or deleted. relations: compare.js comparablePairs.
export function reviewList(model, relations = []) {
  const out = [];
  for (const [w, v] of Object.entries(model.assistant?.aliases ?? {})) out.push({ kind: "alias", key: w, path: `alias.${w}`, label: `“${w}” means ${v}`, value: v, confirmed: true });
  for (const [l, n] of Object.entries(model.assistant?.loop_names ?? {})) out.push({ kind: "loop", key: l, path: `loop.${l}`, label: `Loop ${l} is called “${n}”`, value: n, confirmed: true });
  if (model.assistant?.main_variable) out.push({ kind: "main", key: "main_variable", path: "main_variable", label: `Main chart: ${model.assistant.main_variable}`, value: model.assistant.main_variable, confirmed: true });
  for (const r of relations) out.push({ kind: "relation", key: `${r.a}|${r.b}`, a: r.a, b: r.b, label: `${r.a} ↔ ${r.b}: ${r.confirmed ? r.relation : `proposed ${r.proposed}`}`, value: r.confirmed ? r.relation : r.proposed, confirmed: !!r.confirmed, reason: r.reason ?? "" });
  return out;
}
