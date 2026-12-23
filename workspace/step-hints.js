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

// The columns that come out of a step, without a run: null when only a run can tell.
const SAME = new Set(["data.distinct", "data.sort", "data.missing", "data.head", "data.sample", "data.top_n", "viz.table", "viz.chart"]);
export function columnsOut(wf, model, id) {
  const s = wf.steps.find((x) => x.id === id), p = s?.params ?? {};
  if (!s) return null;
  if (s.module.startsWith("io.")) {
    const d = model?.data?.[p.data], c = d?.embedded?.columns ?? d?.columns ?? p.table?.columns;
    return c?.length ? c.map((x) => (typeof x === "string" ? x : x.name)) : null;
  }
  const from = Object.values(s.inputs ?? {})[0], before = from ? columnsOut(wf, model, String(from).split(".")[0]) : null;
  if (SAME.has(s.module)) return before;
  if (s.module === "data.filter") return p.columns?.length ? p.columns : before;
  if (s.module === "data.compute") return before && p.name ? [...new Set([...before, p.name])] : null;
  if (s.module === "stats.aggregate") return [...(p.group_by ?? []), ...(p.aggregates?.length ? p.aggregates.map((a) => a.name || (a.column ? `${a.fn}_${a.column}` : a.fn)) : ["count"])];
  return null;
}

// For a request to change a text of the model itself ("Change the title of the model to …",
// "Set the field to Physics"): the tool, the path and what it says now; else null. Only the part
// before the new text counts, so that words in the new text mean nothing.
const MODEL_TEXTS = ["title", "field", "description", "theory", "references", "exercises"];
export function textHints(q, model) {
  if (!rx("^(?:{change_lead}\\s+)*{text_verb}\\b").test(q)) return null;
  const head = q.split(rx("\\s*[:“\"]|\\s+{text_to}\\s+(?!{of_model}\\b)"))[0], ofModel = rx("\\b{of_model}\\b").test(q);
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
  if (!rx("^(?:{change_lead}\\s+)*{build_verb}\\b").test(q)) return null;
  const latest = latestDefs(defs), named = modulesNamed(q);
  const there = wf.steps.filter((s) => named.includes(s.module) || new RegExp(`\\b${s.id.replace(/[^\w]/g, ".")}\\b`, "i").test(q));
  const edits = there.length > 0 && rx("^(?:{change_lead}\\s+)*{edit_verb}\\b").test(q);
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
    ].join("\n"),
  };
}
