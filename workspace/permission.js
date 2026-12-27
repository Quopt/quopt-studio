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
// What the person reads before a change of the language model is made (ADR-0038; owner, 2026-12-27): the
// whole change, with the step's name next to its id and every value as it was and as it becomes.
// Pure, no DOM; tested in Node: tests/permission.test.mjs.
import { stepLabel } from "./layout.js";
import { editableTexts } from "./model-edit.js";

export const FOLD = 160; // a longer value folds: its start is on screen, a click shows all of it
const say = (v) => (v === undefined || v === null || v === "" ? null : typeof v === "string" ? v : JSON.stringify(v));
const PLAIN = { set_params: "change the settings of", remove_step: "delete", rename_step: "rename", move_step: "move", connect_step: "connect", add_step: "add a step", edit_model_text: "change a text of the model", build_pipeline: "change the pipeline" };
const OPS = { add: "add_step", remove: "remove_step", move: "move_step", connect: "connect_step", rename: "rename_step", set_params: "set_params" };

// {what: "change the settings of the step “Water level” (chart)", rows: [{name, was, now}]}; was and now are
// texts, null for nothing. own: settings of a new step that the request does not give (new-step.js). has: whether the row had a value before (then was is shown, also when empty).
export function permissionFacts(id, params = {}, { model = null, defs = [], own = [], doubt = [] } = {}) {
  const { step, pipeline, ...rest } = params ?? {}, wf = pipeline === "analysis" ? model?.analyses?.[0]?.pipeline : model?.pipeline;
  const steps = wf?.steps ?? [], s = typeof step === "string" ? steps.find((x) => x.id === step) : null;
  const named = s ? `the step “${stepLabel(s)}” (${s.id})` : step !== undefined && step !== "" ? `the step ${say(step)}` : "";
  const what = [PLAIN[id] ?? id.replace(/_/g, " "), named && (PLAIN[id] ? named : `for ${named}`), pipeline === "analysis" ? "in the answer pipeline" : ""].filter(Boolean).join(" ");
  const row = (name, now, was) => ({ name, now: say(now), ...(was === undefined ? {} : { has: true, was: say(was) }) });
  const all = () => Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => row(k.replace(/_/g, " "), v));
  if (id === "set_params") {
    const def = defs.find((d) => d.id === s?.module), set = rest.params;
    if (!set || typeof set !== "object" || Array.isArray(set)) return { what, rows: all() };
    return { what, rows: Object.entries(set).map(([k, v]) => row(k, v, s?.params?.[k] ?? def?.params?.properties?.[k]?.default ?? null)) };
  }
  if (id === "rename_step") return { what, rows: [...(rest.title ? [row("name", rest.title, s ? stepLabel(s) : null)] : []), ...(rest.id ? [row("id", rest.id, s?.id ?? null)] : [])] };
  if (id === "move_step") { const at = steps.indexOf(s) + 1, by = Number(rest.by); return { what, rows: at && Number.isFinite(by) ? [row("place", at + by, at)] : all() }; }
  if (id === "connect_step") return { what, rows: [row(`input ${rest.input ?? ""}`.trim(), rest.output, s?.inputs?.[rest.input] ?? null)] };
  if (id === "remove_step") return { what, rows: all() };
  if (id === "edit_model_text") return { what, rows: [row(rest.path, rest.value, model ? editableTexts(model).find((x) => x.path === rest.path)?.value ?? null : null)] };
  if (id === "add_step") {
    const def = defs.find((d) => d.id === rest.module), { module, params: set, ...more } = rest;
    return { what: `${what}: “${def?.title ?? module}”${def ? ` (${def.id})` : ""}`, rows: [...Object.entries(set && typeof set === "object" ? set : {}).map(([k, v]) => row(own.includes(k) ? `${k} (not in your request)` : k, v)), ...Object.entries(more).filter(([, v]) => say(v) !== null).map(([k, v]) => row(k, v)), ...(doubt.length ? [row("In your request, not in this step", doubt.join(", "))] : [])] };
  }
  if (id === "build_pipeline" && Array.isArray(rest.ops)) {
    return { what, rows: rest.ops.flatMap((o, i) => {
      const { op, ...args } = o ?? {};
      if (!OPS[op]) return [row(`${i + 1}.`, o)];
      const f = permissionFacts(OPS[op], { ...args, pipeline }, { model, defs });
      return [row(`${i + 1}.`, f.what), ...f.rows];
    }) };
  }
  return { what, rows: all() };
}
// The same as one text, for a screen reader and the log.
export const permissionText = ({ what, rows }) => `${what}${rows.length ? `. ${rows.map((r) => `${r.name}: ${r.has ? `${r.was ?? "empty"} becomes ` : ""}${r.now ?? "empty"}`).join("; ")}` : ""}`;
