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
// What the language model must know to add or change a step in one go (owner,
// 2026-12-22, test/browser/prompt_build.mjs): which kinds of step fit the
// request, with the names and types of their settings, the steps there are, and
// the columns a new step reads. Without it size M said that the model had to be
// run first, or made up settings.
// Pure, no DOM; tested in Node: tests/step-hints.test.mjs.
import { PACKS, rx } from "../locales/index.js";
import { latestDefs } from "../editor/model.js";
import { editableTexts } from "./model-edit.js";
import { stepLabel } from "./layout.js";
import { changeOfStep, asksWhether } from "./change-check.js";
import { columnsAfter } from "./step-info.js";

const typeName = (p) => {
  if (p?.enum) return p.enum.map((e) => JSON.stringify(e)).join("|");
  const t = Array.isArray(p?.type) ? p.type.filter((x) => x !== "null").join("|") : p?.type ?? "any";
  if (t === "array") return `[${p.items ? typeName(p.items) : "any"}]`;
  if (t === "object" && p.properties) return `{${Object.entries(p.properties).map(([k, v]) => `${k}${(p.required ?? []).includes(k) ? "" : "?"}: ${typeName(v)}`).join(", ")}}`;
  return t;
};
// The settings of a module in one line: where?: [{column: string, op: "=="|…, value?: …}], columns?: [string].
export function settingsText(def) {
  return Object.entries(def?.params?.properties ?? {}).map(([k, p]) => `${k}${(def.params.required ?? []).includes(k) ? "" : "?"}: ${typeName(p)}`).join(", ") || "none";
}

// The settings of a step for a language model that is to change them (owner, 2026-12-27). A small model called
// set_params without any setting, because the form of the tool did not say which there are. The settings the
// question names come first, then those that have a value; at most MANY, so that they fit in every context.
const MANY = 12;
const low = (s) => String(s ?? "").toLowerCase();
function settingsFor(def, step, q = "") {
  const words = low(q).split(/[^\p{L}\d]+/u).filter((w) => w.length > 2), set = step?.params ?? {}, must = def?.params?.required ?? [];
  const score = ([k, p]) => (words.some((w) => low(k).split("_").some((x) => x === w || (w.length > 4 && x.startsWith(w)))) ? 8 : 0) + (words.some((w) => w.length > 3 && low(p.description).includes(w)) ? 2 : 0) + (k in set ? 2 : 0) + (must.includes(k) ? 1 : 0);
  return Object.entries(def?.params?.properties ?? {}).map((x, i) => ({ x, i, s: score(x) })).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, MANY).map(({ x }) => x);
}
// As the form of the tool: plain types only, for any engine.
export function settingsSchema(def, step, q) {
  const plain = (p, deep = 0) => {
    const { anyOf, ...own } = p ?? {}, s = anyOf ? { ...own, ...anyOf.find((x) => x.type !== "null") } : own;
    const types = [s.type ?? []].flat().filter((t) => t !== "null"), mixed = types.length > 1;
    const out = { type: mixed ? [...types].sort((a, b) => (b === "string") - (a === "string")) /* the form shows the first */ : types[0] ?? (s.properties ? "object" : s.items ? "array" : "string") };
    const say = [String(s.description ?? "").split(/(?<=[.:])\s/)[0].slice(0, 90), mixed ? `A ${types.filter((t) => t !== "array").join(" or ")}.` : ""].filter(Boolean).join(" ");
    if (say && !deep) out.description = say;
    if (s.enum) out.enum = s.enum;
    if (out.type === "array") out.items = plain(s.items ?? { type: "string" }, deep + 1);
    if (out.type === "object" && s.properties) { out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, plain(v, deep + 1)])); if (s.required) out.required = s.required; }
    return out;
  };
  return { type: "object", properties: Object.fromEntries(settingsFor(def, step, q).map(([k, p]) => [k, plain(p)])) };
}
// As one line of text: every setting with its type or choices and what it is now.
export function settingsNow(def, step, q) {
  const all = Object.keys(def?.params?.properties ?? {}), some = settingsFor(def, step, q);
  const line = some.map(([k, p]) => { const v = step?.params?.[k] ?? p.default; return `${k}: ${typeName(p)}, now ${v === undefined || v === null || v === "" ? "empty" : JSON.stringify(v).slice(0, 80)}`; }).join("; ");
  const more = all.filter((k) => !some.some(([n]) => n === k));
  return `Settings of step ${step.id} (${def.title}): ${line || "none"}.${more.length ? ` Also: ${more.join(", ")}.` : ""}`;
}
// A value written as text where the setting takes a number or a text: "5" is 5.
export function withNumbers(schema, v) {
  const types = [schema?.type ?? []].flat();
  if (typeof v === "string" && types.includes("number") && types.includes("string") && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)) return Number(v);
  if (Array.isArray(v)) return v.map((x) => withNumbers(schema?.items, x));
  if (v && typeof v === "object" && schema?.properties) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withNumbers(schema.properties[k], x)]));
  return v;
}

// Settings a module does not have, also inside a list of small objects. `data`
// names a dataset of the model and is no setting of the module (ADR-0022).
export function unknownSettings(def, params) {
  const out = [];
  const look = (schema, value, path) => {
    if (!schema?.properties || schema.additionalProperties !== false || !value || typeof value !== "object" || Array.isArray(value)) return;
    for (const [k, v] of Object.entries(value)) {
      const p = schema.properties[k];
      if (!p) { if (path || k !== "data") out.push(`${path}${k}`); continue; }
      if (Array.isArray(v) && p.items) v.forEach((x) => look(p.items, x, `${path}${k}.`)); else look(p, v, `${path}${k}.`);
    }
  };
  look(def?.params, params, "");
  return [...new Set(out)];
}

// The modules a request names ("sort", "group by", "bar chart"), from the phrase packs.
function modulesNamed(q) {
  const out = [];
  for (const p of PACKS) for (const [id, words] of Object.entries(p.step_words ?? {})) {
    const at = words.map((w) => q.search(new RegExp(`\\b(?:${w})\\b`, "i"))).filter((i) => i >= 0);
    if (at.length) out.push({ id, at: Math.min(...at) });
  }
  return [...new Set(out.sort((a, b) => a.at - b.at).map((x) => x.id))];
}

// The step of this pipeline a text names, by its name ("the step Totals", "Body mass per species"), its
// id next to the word step, or its kind when there is one of that kind ("the chart"); else null.
export function stepNamed(q, wf) {
  const steps = wf?.steps ?? [], has = (n, form) => rx(form.replace("#", () => `(?<![\\p{L}\\d_-])${plainText(n)}(?![\\p{L}\\d_-])`), "iu").test(q);
  const byName = steps.flatMap((s) => [s.title, stepLabel(s), s.id].filter(Boolean).filter((n) => has(n, "{step_word}\\s+[\"“‘']?#") || has(n, "#[\"”’']?\\s+{step_word}\\b") || (n !== s.id && n.length > 3 && has(n, "#"))).map((n) => ({ s, n })))
    .sort((a, b) => b.n.length - a.n.length)[0];
  if (byName) return byName.s;
  for (const id of modulesNamed(q)) { const of = steps.filter((s) => s.module === id); if (of.length === 1) return of[0]; }
  return null;
}
// "Take the step sex out": the same request with the verb in one piece. The rest of the
// text stays as it is; any other text comes back unchanged (owner, 2026-12-27).
export function wholeVerb(q) {
  const m = rx("^((?:{change_lead}\\s+)*){split_verb}\\s+((?:\\S+\\s+){0,11}?\\S+)\\s+{split_tail}(?=\\s*$|\\s*[.,;!?]|\\s+{split_end}\\b)", "i").exec(String(q ?? "").trim());
  return m ? `${m[1]}delete ${m[2]}${String(q).trim().slice(m[0].length)}` : q;
}
// A request to change something, at the start of a text. "Make the chart a column chart" only
// when it names a step that is there: "make a chart" and "make a summary" are not a change (owner, 2026-12-24).
const makes = (q, wf) => rx("^(?:{change_lead}\\s+)*{make_verb}\\s+{definite}\\s").test(q) && !!stepNamed(q, wf);
// defs: the step types; with them any other verb counts too when the text names a step and what changes in it.
export const asksChange = (q, wf, defs = null) => rx("^(?:{change_lead}\\s+)*{change_verb}\\b").test(wholeVerb(q)) || makes(q, wf) || (!!defs && !!changeOfStep(q, wf?.steps ?? [], defs));
// What the tool loop is told for such a text: the tool, the step and its settings; else null.
export function changeHints(q, { wf, defs }) {
  const c = changeOfStep(q, wf?.steps ?? [], defs), def = c && defs.find((d) => d.id === c.step.module);
  if (!c) return null;
  const about = `the step ${JSON.stringify(c.step.id)} (“${stepLabel(c.step)}”)`;
  if (c.what === "remove") return { tools: ["remove_step"], text: `This asks to delete ${about}: call remove_step.` };
  if (c.what === "rename") return { tools: ["rename_step", "set_params"], text: `This asks for another name of ${about}: call rename_step with title, the new name exactly as asked; leave id out.` };
  return { tools: ["set_params"], text: `This asks for a change of ${about}: call set_params with step and params. ${def ? settingsNow(def, c.step, q) : ""}` };
}
// "Can I …?", "How do I …?" about a pipeline that is there: explained, not carried out (owner, 2026-12-27).
export function whetherHints(q, { wf, defs }) {
  if (!asksWhether(q) || !wf?.steps?.length) return null;
  const s = stepNamed(q, wf), def = s && defs.find((d) => d.id === s.module);
  return { text: `The person asks whether or how something can be done. Explain it in a few sentences; change nothing, and say that nothing was changed. You may offer to do it when they ask for it. By hand: a step and its settings are on the Model page: choose the step, then change its settings, its name, or delete it.${def ? ` ${settingsNow(def, s, q)}` : ""}` };
}
// The step whose settings a question asks for ("which columns can I choose for the chart?"); else null.
export const asksChoices = (q, wf) => (rx("\\b{settings_q}\\b").test(q) && !rx("{why}").test(q) && !asksChange(q, wf) ? stepNamed(q, wf) : null);

// The columns that come out of a step, without a run: null when only a run can tell.
// The language model is told the columns after these steps only. step-info.js knows them for more
// steps (rank, window, bin, dates, join, …); telling those too is a change of the prompt.
const TOLD = new Set(["data.distinct", "data.sort", "data.missing", "data.head", "data.sample", "data.top_n", "data.filter", "data.compute", "stats.aggregate", "viz.table"]);
export function columnsOut(wf, model, id) {
  const s = wf.steps.find((x) => x.id === id), p = s?.params ?? {};
  if (!s) return null;
  if (s.module.startsWith("io.")) {
    const d = model?.data?.[p.data], c = d?.embedded?.columns ?? d?.columns ?? p.table?.columns;
    return c?.length ? c.map((x) => (typeof x === "string" ? x : x.name)) : null;
  }
  const before = (ref) => (ref ? columnsOut(wf, model, String(ref).split(".")[0]) : null), first = Object.values(s.inputs ?? {})[0];
  if (s.module === "viz.chart") return before(first);
  if (!TOLD.has(s.module)) return null;
  if (s.module === "data.filter" && p.columns?.length) return p.columns;
  return columnsAfter(s, () => before(first)?.map((name) => ({ name })) ?? null, (name) => ({ name }))?.map((c) => c.name) ?? null;
}

// For a request to change the name of a step ("Change the name of the step chart to Water level",
// "Rename sim to Bath"): the tool and which step it is; else null. A step has a name, shown in the
// pipeline, and an id that others refer to: a person means the name, unless they say id. The title
// inside a chart is a setting of the chart, not the name of its step (owner, 2026-12-23).
const plainText = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function nameHints(q, model) {
  if (!rx("^(?:{change_lead}\\s+)*{text_verb}\\b").test(q)) return null;
  const what = "(?:{step_name}|{step_id})", the = "(?:{article}\\s+)?", quote = "[\"“”‘’']?";
  const rename = `^(?:{change_lead}\\s+)*{rename_verb}\\s+${the}`, nameOf = `\\b${what}\\s+{step_of}\\s+${the}`;
  // The step it names, by its name or its id: "step X" and "the X step", or X where only a step can stand.
  const steps = [["model", model.pipeline], ["analysis", model.analyses?.[0]?.pipeline]].flatMap(([pipeline, wf]) => (wf?.steps ?? []).map((s) => ({ s, pipeline })));
  let hit = null;
  for (const { s, pipeline } of steps) for (const name of new Set([s.title, stepLabel(s), s.id].filter(Boolean))) {
    const n = `(?<![\\p{L}\\d_-])${quote}${plainText(name)}${quote}(?![\\p{L}\\d_-])`;
    const forms = [`\\b{step_word}\\s+${n}`, `${n}\\s+{step_word}\\b`];
    if (!rx("^{other_part}$").test(name)) forms.push(`(?<=${nameOf})${n}`, `(?<=${rename})${n}`); // "the title of the chart" is not the step with the id chart
    for (const f of forms) {
      const m = rx(f, "iu").exec(q);
      if (m && (!hit || m.index < hit.at || (m.index === hit.at && m[0].length > hit.text.length))) hit = { s, pipeline, at: m.index, text: m[0] };
    }
  }
  // The request with # for the step: it must be the step's own name that changes, not that of a column in it.
  const r = hit ? `${q.slice(0, hit.at)}#${q.slice(hit.at + hit.text.length)}` : q, step = hit ? "#" : "{step_word}\\b";
  if (!rx(`${rename}${step}|${nameOf}${step}|#(?:'s)?\\s+${what}\\b`).test(r)) return null;
  const byId = rx(`\\b{step_id}\\s+{step_of}\\s+${the}${step}|#(?:'s)?\\s+{step_id}\\b`).test(r);
  const id = hit?.s.id ?? "<its id>";
  return {
    tools: ["rename_step"],
    text: [
      `This asks for another ${byId ? "id" : "name"} of a step of the pipeline: call rename_step with step ${JSON.stringify(id)}${hit?.pipeline === "analysis" ? `, pipeline "analysis"` : ""} and ${byId ? "id, the new id" : "title, the new name exactly as asked; leave id out"}.`,
      hit ? `The step is now called “${stepLabel(hit.s)}”.` : `The steps, as id (name): ${steps.slice(0, 40).map((x) => `${x.s.id} (${stepLabel(x.s)})`).join(", ")}.`,
    ].join(" "),
  };
}


// For a request to delete steps ("Delete the step sex", "Remove the steps flip and sex"): which steps, and
// what the tool loop is told; else null. sure: the whole text says only that, so the app deletes them itself,
// without a language model. Size S deleted cell 6 of the notebook for "Delete the step sex" and said that the
// step was gone (owner, 2026-12-25). at: the pipeline on screen, where a name is looked up first.
// "…and tell me what is left" (XS did not carry that out, 2026-12-26): what comes after the names is said, not
// done, so the app still deletes. left: it asks which steps remain; then: another question, to ask after it.
const AFTER_DELETE = "^\\s*[.;,]?\\s*(?:{and_also}\\s+)?(?:{then_word}\\s+)?";
export function removal(q, model, at = "model") {
  const text = String(wholeVerb(q) ?? "").trim().replace(/[\s.!?]+$/, "");
  const lead = rx("^(?:{change_lead}\\s+)*{remove_verb}\\s+(?:{article}\\s+)?").exec(text);
  if (!lead || !rx("\\b{step_word}\\b").test(text)) return null;
  const rest = text.slice(lead[0].length), flows = [["model", model.pipeline], ["analysis", model.analyses?.[0]?.pipeline]].sort((a) => (a[0] === at ? -1 : 1));
  const word = rx("^{step_word}\\s+").exec(rest), quote = "[\"“”‘’']?";
  let found = null;
  for (const [pipeline, wf] of flows) {
    const names = (wf?.steps ?? []).flatMap((s) => [...new Set([s.title, stepLabel(s), s.id].filter(Boolean))].map((n) => ({ s, n }))).sort((a, b) => b.n.length - a.n.length);
    // The names one after another, from the start of what is to go: "sex", "flip and sex", "sex step".
    const ids = new Set();
    let left = word ? rest.slice(word[0].length) : rest, clear = true, ended = false, tail = "";
    for (;;) {
      const hits = names.filter(({ n }) => new RegExp(`^${quote}${plainText(n)}(?![\\p{L}\\d_-])`, "iu").test(left)), longest = hits.filter((h) => h.n.length === hits[0].n.length);
      if (!hits.length) break;
      if (new Set(longest.map((h) => h.s)).size > 1) { clear = false; break; } // two steps with this name
      left = left.slice(new RegExp(`^${quote}${plainText(longest[0].n)}${quote}`, "iu").exec(left)[0].length);
      const after = rx("^\\s+{step_word}\\b").exec(left);
      if (!word && !ids.size && !after) break; // "delete the sex column of the step flip" is about no step
      if (after) left = left.slice(after[0].length);
      ids.add(longest[0].s);
      if (!left.trim()) { ended = true; break; }
      tail = left;
      const next = rx("^\\s*(?:,\\s*(?:{and_also}\\s+)?|\\s{and_also}\\s+)(?:{article}\\s+)?(?:{step_word}\\s+)?").exec(left);
      if (!next) break;
      left = left.slice(next[0].length);
    }
    if (ids.size || !clear) { 
      const more = !ended && clear ? { left: rx(`${AFTER_DELETE}(?:{tell_word}\\s+)?{what_left}$`).test(tail), then: rx(`${AFTER_DELETE}(?={tell_word}\\s+\\S)`).exec(tail) } : {};
      found = { pipeline, steps: [...ids], sure: clear && (ended || !!more.left || !!more.then), left: !!more.left, then: !more.left && more.then ? tail.slice(more.then[0].length) : "" };
      break;
    }
  }
  if (!found?.sure && (rx("\\b{any_cell}\\b").test(rest) || (!found && !word))) return null; // "the results of the step sex in the notebook"
  const { pipeline = at, steps = [], sure = false } = found ?? {}, all = flows.find(([k]) => k === pipeline)?.[1]?.steps ?? [];
  return {
    pipeline, sure, left: !!found?.left, then: found?.then ?? "", steps: steps.map((s) => ({ id: s.id, label: stepLabel(s) })), tools: ["remove_step"],
    text: `This asks to delete a step of the pipeline, not a cell of the notebook: call remove_step${pipeline === "analysis" ? ` with pipeline "analysis"` : ""}${steps.length ? ` for ${steps.map((s) => `step ${JSON.stringify(s.id)}`).join(" and for ")}` : ""}. The steps, as id (name): ${all.slice(0, 40).map((s) => `${s.id} (${stepLabel(s)})`).join(", ")}.`,
  };
}
// Why a tool may not delete this: it is something else than the request names. Null: it may.
export function wrongDeletion(q, asked, tool, args = {}) {
  if (!/^(?:delete|remove)_/.test(tool)) return null;
  q = wholeVerb(q);
  const names = (asked?.steps ?? []).map((s) => s.id);
  if (asked && tool !== "remove_step") return `nothing was deleted: the request is to delete ${names.length ? `the step ${names.join(" and ")}` : "a step of the pipeline"}; use remove_step`;
  if (asked?.sure && !names.includes(args.step)) return `nothing was deleted: the request is to delete the step ${names.join(" and ")}, not ${args.step}`;
  if (/^delete_(?:cell|answers)$/.test(tool) && rx("^(?:{change_lead}\\s+)*{remove_verb}\\b").test(q) && rx("\\b{part_no_cell}\\b").test(q) && !rx("\\b{any_cell}\\b").test(q)) return "nothing was deleted: the request is not about a cell of the notebook";
  return null;
}

// For a request to change a text of the model itself ("Change the title of the model to …",
// "Set the field to Physics"): the tool, the path and what it says now; else null. Only the part
// before the new text counts, so that words in the new text mean nothing.
const MODEL_TEXTS = ["title", "field", "description", "theory", "references", "exercises"];
export function textHints(q, model) {
  if (!rx("^(?:{change_lead}\\s+)*{text_verb}\\b").test(q)) return null;
  // "the title in the chart to …": "in the chart" says where the title is, not what it becomes.
  const head = q.split(rx("\\s*[:“\"]|\\s+{text_to}\\s+(?!{of_model}\\b|{article}\\s+{other_part}\\b.*(?:[:“\"]|\\s{text_to}\\s))"))[0], ofModel = rx("\\b{of_model}\\b").test(q);
  if (rx("\\b{other_part}\\b").test(head)) return null;
  const named = MODEL_TEXTS.filter((k) => rx(`\\b{text_${k}}\\b`).test(head));
  if (!named.length && ofModel && rx("^(?:{change_lead}\\s+)*{rename_verb}\\b").test(q)) named.push("title");
  if (!named.length) return null;
  const now = Object.fromEntries(editableTexts(model).map((x) => [x.path, String(x.value)]));
  return {
    tools: ["edit_model_text"],
    text: `This asks for a change of a text of the model itself: call edit_model_text with path and value, the whole new text. ${named.map((k) => `Path "${k}" says now: ${now[k] ? JSON.stringify(now[k].slice(0, 300)) : "nothing"}`).join(". ")}.`,
  };
}

// For a request to add or change a step: { tools, text } for the tool loop, else null.
export function stepHints(q, { wf, defs, model }) {
  const made = makes(q, wf);
  if (!made && !rx("^(?:{change_lead}\\s+)*{build_verb}\\b").test(q)) return null;
  const latest = latestDefs(defs), named = modulesNamed(q);
  const there = wf.steps.filter((s) => named.includes(s.module) || new RegExp(`\\b${s.id.replace(/[^\w]/g, ".")}\\b`, "i").test(q));
  const edits = there.length > 0 && (made || rx("^(?:{change_lead}\\s+)*{edit_verb}\\b").test(q));
  if (!named.length && !edits) return null;
  const last = wf.steps.findLast((s) => !/^(out|viz)\./.test(s.module)), cols = last && columnsOut(wf, model, last.id);
  const kinds = [...new Set(edits ? there.map((s) => s.module) : named)].slice(0, 3).map((id) => latest.find((d) => d.id === id)).filter(Boolean);
  const reads = (s) => Object.values(s.inputs ?? {}).join(" and ");
  return {
    tools: edits ? ["set_params", "add_step"] : ["add_step", "set_params"],
    text: [
      `This asks for a change of the pipeline. Steps can be added and changed before the model has run. ${edits ? "Change a step with set_params (step: its id; params: its settings)." : "Add a step with add_step (module, params: its settings); it is added at the end and reads the last step by itself."}`,
      ...(wf.steps.length ? [`Steps: ${wf.steps.slice(-8).map((s) => `${s.id} (${s.module}${reads(s) ? `, reads ${reads(s)}` : ""}, params ${JSON.stringify(s.params ?? {}).slice(0, 160)})`).join("; ")}.`] : []),
      ...(cols ? [`Columns after step ${last.id}: ${cols.slice(0, 20).join(", ")}.`] : []),
      ...kinds.map((d) => `Settings of module ${d.id} (${d.title}): ${settingsText(d)}.`),
      ...(kinds.some((d) => d.id === "viz.chart") ? [`In a chart, per joins the rows of a period (per month: per "month") and calc says how: "sum" = the total, "mean" = the average, also when calc is empty.${rx("\\b{sum_word}\\b").test(q) ? ` A total is asked, so calc must be "sum".` : ""}`] : []),
    ].join("\n"),
  };
}
