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
// Repair a mistake (ROADMAP A48; owner, 2026-12-25): the buttons “Use “rain”” under an error in the
// step pane and in the notebook, a proposal for better Python code shown as a difference, and the
// tools for the assistant. What can be repaired: repairs.js. ws.js gives the host.

import { repairsOf, applyRepair, readError, ownCodeRepair, codeMessages, CODE_SCHEMA, withLines, diffLines } from "./repairs.js";
import { signature, columnsOfRef } from "./step-columns.js";

export function createRepairs(host) {
  const { S, esc } = host;
  let failed = {}, proposals = {}, busy = null, codeError = {}; // failed: the last error per pipeline {step, text, sig, cell}; proposals and codeError per "model:step"
  const stepOf = (kind, id) => host.wf(kind)?.steps.find((x) => x.id === id), key = (kind, id) => `${kind}:${id}`;
  // The error of the last run, as long as the step and everything above it are the same.
  const errorAt = (kind, id) => { const f = failed[kind]; return f?.step === id && f.sig === signature(host.wf(kind), id) ? f.text : null; };
  const repairsAt = (kind, s) => repairsOf(s, host.ctx(kind), errorAt(kind, s.id));
  // A run or a preview ended: keep the error of the step that stopped it, forget the one before.
  // ids: the steps of a preview; it says nothing about the others.
  function note(kind, wf, reply, ids = null) {
    if (reply?.errors && reply.step) failed[kind] = { step: reply.step, text: reply.errors[0], sig: signature(wf, reply.step) };
    else if (!ids || ids.includes(failed[kind]?.step)) delete failed[kind];
  }
  const reset = () => { failed = {}; proposals = {}; codeError = {}; };
  // The code error of a Python step: {line, type, text, key}, not that it waits for approval.
  const codeErrorAt = (kind, s) => (host.isCode(s) ? readError(errorAt(kind, s.id))?.code ?? null : null);
  const proposalAt = (kind, s) => { const x = proposals[key(kind, s.id)]; return x && x.was === (s.params?.code ?? "") ? x : null; };
  const inputsOf = (kind, s) => Object.entries(s.inputs ?? {}).map(([name, ref]) => ({ name, columns: columnsOfRef(ref, host.ctx(kind))?.columns ?? null }));

  // ------------------------------------------------------------ the page
  const button = (kind, r) => `<button type="button" data-repair="${esc(r.id)}" data-rkind="${esc(kind)}" data-rstep="${esc(r.step)}">Use “${esc(r.right)}”</button>`;
  const line = (kind, r, says) => `<li>${says ? `${esc(r.says)} ` : ""}Did you mean <b>${esc(r.title ? `${r.title} (${r.right})` : r.right)}</b>${r.listed && !says ? ` instead of ${esc(r.wrong)}` : ""}? ${button(kind, r)}</li>`;
  function paneHTML(kind, s) {
    const list = repairsAt(kind, s), code = codeHTML(kind, s);
    return `${list.length ? `<div class="probbox repairs" role="alert"><b>Repair</b><ul>${list.map((r) => line(kind, r, !r.listed)).join("")}</ul></div>` : ""}${code}`;
  }
  function codeHTML(kind, s) {
    if (!host.isCode(s)) return "";
    const p = proposalAt(kind, s), e = codeErrorAt(kind, s), k = key(kind, s.id), at = `data-rkind="${esc(kind)}" data-rstep="${esc(s.id)}"`;
    if (p) return `<div class="probbox codeok codefix" data-codefix><b>Proposed change of the code</b><p class="small">${esc(p.why)} ${p.by === "app" ? "" : "Proposed by the language model: read it before you use it."}</p>
      <ol class="codelines codediff mono" aria-label="The difference, line by line">${diffLines(p.was, p.code).map((d) => `<li class="${d.op === "+" ? "added" : d.op === "-" ? "gone" : ""}"><span class="sr-only">${d.op === "+" ? "New: " : d.op === "-" ? "Removed: " : ""}</span><code>${d.op} ${esc(d.text)}</code></li>`).join("")}</ol>
      <button type="button" class="primary" data-codeuse ${at}>Use this code</button> <button type="button" data-codedrop ${at}>Discard</button> <span class="small muted">The code still needs your approval below before it runs.</span></div>`;
    if (!e && busy !== k) return "";
    return `<div class="probbox" role="alert"><b>The code stopped${e?.line ? ` in line ${e.line}` : ""}</b>${e ? `<p class="small">${esc(`${e.type}: ${e.text}`)}</p>` : ""}
      <button type="button" data-codepropose ${at}${busy ? " disabled" : ""}>Propose better code</button> <span class="small" role="status">${busy === k ? "The language model reads the code…" : esc(codeError[k] ?? "")}</span></div>`;
  }
  // Under the errors of the newest run in the notebook.
  function cellHTML(c) {
    const kind = c.pipeline === "analysis" ? "analysis" : "model", f = failed[kind], s = f && stepOf(kind, f.step);
    if (!s || !c.errors?.includes(f.text) || S.cells.find((x) => x.kind === "run" && (x.pipeline === "analysis" ? "analysis" : "model") === kind) !== c) return "";
    const list = repairsAt(kind, s);
    return list.length ? `<ul class="repairs">${list.map((r) => line(kind, r, false)).join("")}</ul>` : codeErrorAt(kind, s) ? `<p class="repairs"><button type="button" data-codepropose data-rkind="${esc(kind)}" data-rstep="${esc(s.id)}"${busy ? " disabled" : ""}>Propose better code</button></p>` : "";
  }

  // ------------------------------------------------------------ doing it
  function repair(kind, step, id) {
    const s = stepOf(kind, step), list = s ? repairsAt(kind, s) : [], r = id ? list.find((x) => x.id === id) : list.length === 1 ? list[0] : null;
    if (!r) return null;
    host.snapshot(kind);
    applyRepair(s, r);
    host.edited(kind, s.id);
    host.log("INFO", "editor", `Repaired in step “${s.id}”: ${r.setting}, “${r.wrong}” is now “${r.right}”.`, s.id);
    return r;
  }
  function useCode(kind, step) {
    const s = stepOf(kind, step), p = s && proposalAt(kind, s);
    if (!p) return false;
    host.snapshot(kind);
    s.params.code = p.code;
    delete proposals[key(kind, step)];
    host.edited(kind, step);
    host.log("INFO", "editor", `The proposed code is in step “${step}”; it waits for approval.`, step);
    return true;
  }
  const problem = (kind, s) => ({ code: s.params?.code ?? "", error: codeErrorAt(kind, s), description: s.params?.description ?? "", inputs: inputsOf(kind, s) });
  const propose = (kind, s, code, why, by) => { proposals[key(kind, s.id)] = { was: s.params?.code ?? "", code, why, by }; delete codeError[key(kind, s.id)]; };
  const own = (kind, s) => { const x = problem(kind, s); return ownCodeRepair(x.code, x.error, [...new Set(x.inputs.flatMap((i) => i.columns?.map((c) => c.name) ?? []))]); };
  // The button: the app's own repair when there is one, else the language model.
  async function proposeCode(kind, step) {
    const s = stepOf(kind, step), k = key(kind, step);
    if (!s || busy) return;
    const mine = own(kind, s);
    if (mine) { propose(kind, s, mine.code, mine.why, "app"); host.show(kind, step); return; }
    const no = host.noModel();
    if (no) { codeError[k] = no; host.show(kind, step); return; }
    const x = problem(kind, s);
    busy = k; delete codeError[k]; host.show(kind, step);
    try {
      const a = await host.aiJson(codeMessages(x), CODE_SCHEMA);
      if (stepOf(kind, step)?.params?.code !== x.code) throw new Error("the code changed meanwhile");
      propose(kind, stepOf(kind, step), withLines(x.code, a?.lines, { indentError: /Indentation|Tab/.test(x.error?.type ?? "") }), String(a?.why ?? "").trim() || "The language model gave no reason.", "model");
    } catch (e) { codeError[k] = `No usable proposal: ${String(e?.message ?? e).split("\n")[0]}.`; host.log("WARN", "assistant", codeError[k], step); }
    finally { busy = null; host.show(kind, step); }
  }
  function click(e) {
    const b = e.target.closest?.("[data-repair],[data-codepropose],[data-codeuse],[data-codedrop]");
    if (!b) return;
    e.stopPropagation();
    const { rkind: kind, rstep: step } = b.dataset;
    if (S.readOnly) { host.refuse(); return; }
    if ("codepropose" in b.dataset) proposeCode(kind, step);
    else if ("codedrop" in b.dataset) { delete proposals[key(kind, step)]; host.show(kind, step); }
    else if ("codeuse" in b.dataset) { if (useCode(kind, step)) host.toast("The new code is in the step. Read it and press Approve code before the next run.", () => host.undo(kind)); }
    else {
      const r = repair(kind, step, b.dataset.repair);
      if (r) { host.announce(`Repaired: ${r.wrong} is now ${r.right}.`); host.toast(`“${r.wrong}” is now “${r.right}”.`, () => host.undo(kind)); }
    }
  }
  document.addEventListener("click", click, true); // before the notebook's and the pane's own clicks

  // ------------------------------------------------------------ tools (AI-first)
  const kindOf = (p) => (p === "analysis" ? "analysis" : "model");
  const need = (kind, step) => { const s = stepOf(kind, step); if (!s) throw new Error(`no step “${step}” in the ${kind} pipeline; steps: ${(host.wf(kind)?.steps ?? []).map((x) => x.id).join(", ")}`); return s; };
  const brief = (r) => ({ repair: r.id, step: r.step, wrong: `${r.says}`, did_you_mean: r.right, ...(r.title ? { readable_name: r.title } : {}), setting: r.setting });
  const handlers = {
    find_repairs: ({ step = null, pipeline = "model" } = {}) => {
      const kind = kindOf(pipeline), steps = step ? [need(kind, step)] : host.wf(kind)?.steps ?? [];
      const repairs = steps.flatMap((s) => repairsAt(kind, s)).map(brief), ids = new Set(repairs.map((r) => r.step));
      const code = steps.filter((s) => codeErrorAt(kind, s) || proposalAt(kind, s)).map((s) => { const e = codeErrorAt(kind, s); return { step: s.id, ...(e ? { error: `${e.line ? `line ${e.line}: ` : ""}${e.type}: ${e.text}` } : {}), next: proposalAt(kind, s) ? "a proposal is shown in the step pane; the person decides" : "propose_code_repair" }; });
      const other = steps.filter((s) => !ids.has(s.id) && !code.some((c) => c.step === s.id)).flatMap((s) => [...host.problems(kind, s.id), ...(errorAt(kind, s.id) ? [errorAt(kind, s.id)] : [])].map((text) => ({ step: s.id, problem: text })));
      return { summary: repairs.length ? `${repairs.length} mistake${repairs.length === 1 ? "" : "s"} with one clear repair; apply_repair does it.` : `No mistake with one clear repair.${code.length || other.length ? "" : " No other problem is known; a run finds more."}`,
        ...(repairs.length ? { repairs } : {}), ...(code.length ? { code } : {}), ...(other.length ? { no_clear_repair: other.slice(0, 8) } : {}) };
    },
    apply_repair: ({ step, repair: id = null, pipeline = "model" } = {}) => {
      const kind = kindOf(pipeline), s = need(kind, step), list = repairsAt(kind, s);
      if (!list.length) throw new Error(`no repair for step ${step}${proposalAt(kind, s) ? ": a proposal for its code is used by the person, in the step pane" : "; find_repairs lists the mistakes"}`);
      if (id ? !list.some((r) => r.id === id) : list.length > 1) throw new Error(`give repair, one of: ${list.map((r) => r.id).join(", ")}`);
      const r = repair(kind, step, id);
      return { repaired: `${r.setting}: “${r.wrong}” is now “${r.right}”`, step, problems: host.problems(kind, step), more_repairs: repairsAt(kind, stepOf(kind, step)).map((x) => x.id), next: "run the model again; undo takes it back" };
    },
    propose_code_repair: ({ step, code = null, why = "", pipeline = "model" } = {}) => {
      const kind = kindOf(pipeline), s = need(kind, step);
      if (!host.isCode(s)) throw new Error(`step ${step} has no Python code of its own`);
      const x = problem(kind, s), mine = code === null ? own(kind, s) : null;
      if (code === null && !mine) return { needs_code: "call this again with code, the whole new code, and why", code: x.code, ...(x.error ? { error: `${x.error.line ? `line ${x.error.line}: ` : ""}${x.error.type}: ${x.error.text}` } : { error: "none known: run the model first" }), columns: Object.fromEntries(x.inputs.map((i) => [i.name, i.columns?.map((c) => c.name).slice(0, 40) ?? "not known"])) };
      const next = mine?.code ?? String(code);
      if (!next.trim()) throw new Error("code: the whole new code of the step");
      if (next === x.code) throw new Error("the code is the same as it is now");
      propose(kind, s, next, mine?.why ?? (String(why).trim() || "No reason given."), mine ? "app" : "model");
      host.show(kind, step);
      return { proposed: step, difference: diffLines(x.code, next).filter((d) => d.op !== " ").slice(0, 30).map((d) => `${d.op} ${d.text}`), why: proposals[key(kind, step)].why, next: "Nothing is changed yet. The person sees the difference in the step pane, presses Use this code, and then approves the code." };
    },
  };
  // For the tool loop (tool-meta.js loopFits): the repair tools are offered only when something is wrong.
  function now() {
    const all = ["model", "analysis"].flatMap((kind) => (host.wf(kind)?.steps ?? []).map((s) => ({ kind, s })));
    const codeStopped = all.some(({ kind, s }) => codeErrorAt(kind, s));
    return { codeStopped, mistakes: codeStopped || all.some(({ kind, s }) => errorAt(kind, s.id) || host.problems(kind, s.id).length || repairsAt(kind, s).length) };
  }
  return { note, reset, now, paneHTML, cellHTML, handlers };
}
