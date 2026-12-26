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
// "Help me choose" in every step (ROADMAP A46): the field on the page of a step, its proposal and
// the assistant's tools for it. A person types what the step should do; the settings that follow
// stand in a table, now and after, and nothing changes before a yes. The rules, and what is asked
// of a language model: propose.js. ws.js gives the host.
import { proposeSettings, proposeMessages, proposeSchema, readProposal, clean, withSettings, settingChanges, changesHTML } from "./propose.js";

export function createProposeUI(host) {
  const { S, esc, $ } = host;
  const kept = new Map(); // `${kind}:${step}` -> {words, model, open: the proposal on show, say, busy}
  let last = null, turn = 0;
  const at = (kind, id) => { const k = `${kind}:${id}`; let x = kept.get(k); if (!x || x.model !== S.model) kept.set(k, x = { words: "", model: S.model, open: null, say: "", busy: false }); return x; };
  const stepOf = (kind, id) => { const wf = host.wfOf(kind), s = wf?.steps.find((x) => x.id === id), def = s && host.defOf(s); return { s, def }; };
  const need = (kind, id) => { const x = stepOf(kind, id); if (!x.def) throw new Error(`no step “${id}” in the ${kind} pipeline; steps: ${(host.wfOf(kind)?.steps ?? []).map((y) => y.id).join(", ") || "none"}`); return x; };
  const isCode = (def) => host.isCode(def.id);

  // What the rules and the language model get to see: the columns with their readable names and some values.
  async function context(kind, s, words) {
    let c = host.choices(kind, s), why = null;
    if (!c.known && !S.running) { const x = await host.peek(kind, s); if (!x.ok) why = x.error; c = host.choices(kind, s); }
    const names = host.names(kind, s), rows = host.values(kind, s);
    const columns = c.columns.map((x) => ({ ...x, ...(names[x.name] ? { label: names[x.name] } : {}), ...(rows[x.name]?.length ? { values: rows[x.name] } : {}) }));
    const wf = host.wfOf(kind), before = wf.steps.slice(0, wf.steps.indexOf(s));
    return { ctx: { words, columns, params: s.params ?? {}, datasets: Object.keys(S.model?.data ?? {}), steps: before.map((x) => ({ id: x.id, label: host.label(x), module: x.module })) }, why: c.known ? null : why ?? "a run is going", names };
  }
  // The proposal for a step. given: settings that the assistant proposes itself, checked like any other.
  // ai: the language model may be asked for what the rules did not understand.
  async function make(kind, id, words, { given = null, ai = false } = {}) {
    const { s, def } = need(kind, id), x = at(kind, id), mine = ++turn;
    x.words = words; x.open = null; x.say = "";
    if (isCode(def)) { x.say = "This step holds Python code, which this field does not write. Ask the assistant for a step with Python code (size M can write it), or type the code below. Code runs only after you have approved it."; return null; }
    const { ctx, why, names } = await context(kind, s, words), rules = proposeSettings(def, ctx);
    let p = { ...rules, dropped: [], by: "rules" };
    if (given && Object.keys(given).length) { const r = clean(def, given, ctx); p = { params: r.params, dropped: r.dropped, guessed: [], left: [], note: "", by: "assistant" }; }
    else if (ai && words.trim() && (rules.left.length || !Object.keys(rules.params).length) && host.canAsk()) {
      x.busy = true; x.say = "The language model reads your words…"; paint(kind, id);
      const out = await host.aiJson(proposeMessages(def, ctx, rules), proposeSchema(def, ctx)).catch((e) => { host.log("WARN", "editor", `Help me choose: the language model gave no proposal (${e.message}); the rules of the app made it.`, id); return null; });
      const r = out ? readProposal(def, ctx, out, rules) : null;
      // An answer that only repeats what is set says that the words were not understood: the rules tell which.
      if (r && settingChanges(def, s.params ?? {}, withSettings(s.params, r.params), names).length) p = { ...r, by: "model" };
    }
    x.busy = false;
    if (mine !== turn || S.model !== x.model || stepOf(kind, id).s?.module !== def.id) { x.say = ""; throw new Error("the step changed in the meantime; ask again"); }
    const now = stepOf(kind, id).s, changes = settingChanges(def, now.params ?? {}, withSettings(now.params, p.params), names);
    x.say = "";
    x.open = { kind, id, words, params: p.params, guessed: p.guessed, left: p.left, dropped: p.dropped, note: p.note, by: p.by, columns_not_known: why, names };
    if (!changes.length) x.say = p.note || (Object.keys(p.params).length ? "The step is already set like this." : words.trim() ? "The app did not understand which settings you mean. Name a column, a calculation or a number, for example “average income per region”." : "There is nothing to choose: type what this step should do.");
    if (changes.length) last = { kind, id };
    else { x.nothing = { ...x.open, say: x.say }; x.open = null; }
    host.log("INFO", "editor", `Help me choose for “${id}”: ${changes.length ? `${changes.length} setting(s) proposed by the ${p.by === "model" ? "language model" : p.by === "assistant" ? "assistant" : "app"}; nothing is changed yet` : "nothing to change"}.`, id);
    return changes.length ? x.open : null;
  }
  const changesOf = (o) => { const { s, def } = need(o.kind, o.id); return settingChanges(def, s.params ?? {}, withSettings(s.params, o.params), o.names); };
  function openOne(kind, id) {
    const k = id ? { kind: kind ?? "model", id } : last, x = k && kept.get(`${k.kind}:${k.id}`);
    return x?.open && x.model === S.model && stepOf(k.kind, k.id).s ? x.open : null;
  }
  const extras = (o) => [o.left.length ? `Not understood: ${o.left.join(", ")}.` : "", ...o.dropped.map((d) => `Left out, ${d}.`), o.note, o.columns_not_known ? `The columns are not known yet: ${o.columns_not_known}` : ""].filter(Boolean).join(" ");
  function facts(o) {
    const list = changesOf(o);
    return { step: o.id, pipeline: o.kind, words: o.words, changes: list.map((c) => ({ param: c.key, name: c.name, now: c.from, becomes: c.to, ...(o.guessed.includes(c.key) ? { chosen_by_the_app: true } : {}) })), params: o.params,
      ...(o.left.length ? { not_understood: o.left } : {}), ...(o.dropped.length ? { left_out: o.dropped } : {}), ...(o.note ? { note: o.note } : {}), ...(o.columns_not_known ? { columns_not_known: o.columns_not_known } : {}), text: `Proposed for step ${o.id}: ${list.map((c) => `${c.name} (${c.key}): ${c.from} becomes ${c.to}${o.guessed.includes(c.key) ? " (chosen by the app)" : ""}`).join("; ")}. ${extras(o)} Nothing is changed yet; apply_step_proposal fills it in.`.replace(/\s+/g, " "), next: "apply_step_proposal fills in the step" };
  }
  function apply(o) {
    const { s } = need(o.kind, o.id), n = changesOf(o).length, x = at(o.kind, o.id);
    if (s.params && Object.keys(o.params).every((k) => JSON.stringify(s.params[k] ?? null) === JSON.stringify(o.params[k]))) { x.open = null; return { step: o.id, params: s.params, problems: [], text: "The step was already set like this." }; }
    const r = host.setParams({ step: o.id, params: o.params, pipeline: o.kind });
    x.open = null; x.words = ""; x.say = `Filled in: ${n} setting${n === 1 ? "" : "s"}.${r.problems.length ? ` Still to do: ${r.problems.join(" ")}` : ""}`;
    paint(o.kind, o.id);
    host.previewSoon(o.kind, o.id);
    return r;
  }

  // ------------------------------------------------------------ on the page of a step
  const EXAMPLE = { "data.filter": "only 2020 and later", "stats.aggregate": "average income per region", "viz.chart": "a line of sales per month", "data.sort": "highest sales first", "data.compute": "sales minus costs, called margin", "data.top_n": "the 10 highest per region", "ts.forecast": "forecast sales 12 periods ahead" };
  function outHTML(kind, id) {
    const x = at(kind, id), o = x.open, { s, def } = stepOf(kind, id);
    if (!o || !s) return x.say ? `<p class="small">${esc(x.say)}</p>` : "";
    const notes = [o.note, o.left.length ? `Not used: ${o.left.map((w) => `“${w}”`).join(", ")}.` : "", ...o.dropped.map((d) => `Left out: ${d}.`), o.columns_not_known ? `The columns are not known yet, so nothing could be checked against them. ${o.columns_not_known}` : "", o.by === "model" ? "Proposed by the language model: check it." : ""].filter(Boolean);
    return `<p><b>This is what changes</b> <span class="small muted">Nothing is changed yet.</span></p>${changesHTML(settingChanges(def, s.params ?? {}, withSettings(s.params, o.params), o.names), o.guessed)}
      ${notes.map((t) => `<p class="small">${esc(t)}</p>`).join("")}<p class="row"><button type="button" class="primary" data-hmok>OK, fill it in</button><button type="button" data-hmno>Cancel</button></p>`;
  }
  function html(kind, s, def, pre) {
    if (!def) return "";
    const x = at(kind, s.id);
    return `<div class="helpme" data-helpme="${esc(s.id)}"><label for="${pre}hm-q"><b>Help me choose</b> <span class="small muted">say what this step should do</span></label>
      <div class="hmrow"><input id="${pre}hm-q" type="text" autocomplete="off" maxlength="600" value="${esc(x.words)}" placeholder="${esc(EXAMPLE[def.id] ? `For example: ${EXAMPLE[def.id]}` : "In your own words")}"><button type="button" data-hmgo${x.busy ? " disabled" : ""}>Propose</button></div>
      <div data-hmout role="status" aria-live="polite">${outHTML(kind, s.id)}</div></div>`;
  }
  const el = (kind, id) => [...($(`i-${kind}`)?.querySelectorAll("[data-helpme]") ?? [])].find((x) => x.dataset.helpme === id) ?? null;
  function paint(kind, id) {
    const box = el(kind, id); if (!box) return;
    const x = at(kind, id), inp = box.querySelector("input");
    box.querySelector("[data-hmout]").innerHTML = outHTML(kind, id);
    box.querySelector("[data-hmgo]").disabled = x.busy;
    if (inp.value !== x.words) inp.value = x.words;
  }
  function wire(kind, s, root) {
    const box = root.querySelector("[data-helpme]"); if (!box) return;
    const id = s.id, inp = box.querySelector("input");
    const go = async () => {
      const x = at(kind, id); if (x.busy) return;
      x.busy = true; x.say = "Working out a proposal…"; x.open = null; paint(kind, id);
      try { await make(kind, id, inp.value, { ai: true }); } catch (e) { at(kind, id).say = cap(e.message); }
      at(kind, id).busy = false; paint(kind, id);
      el(kind, id)?.querySelector("[data-hmok]")?.focus(); // OK is one key away; Tab goes on to Cancel
    };
    inp.oninput = () => { at(kind, id).words = inp.value; };
    inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } };
    box.onclick = (e) => {
      if (e.target.closest("[data-hmgo]")) go();
      else if (e.target.closest("[data-hmno]")) { const x = at(kind, id); x.open = null; x.say = ""; paint(kind, id); inp.focus(); }
      else if (e.target.closest("[data-hmok]")) {
        const o = openOne(kind, id); if (!o) return;
        if (S.readOnly) { host.refuse(); return; }
        try { apply(o); host.toast(`Settings of “${host.label(stepOf(kind, id).s)}” filled in`, () => host.undo(kind)); } catch (e2) { at(kind, id).say = cap(e2.message); paint(kind, id); }
        el(kind, id)?.querySelector("input")?.focus();
      }
    };
  }
  const cap = (t) => String(t).replace(/^./, (c) => c.toUpperCase());

  // ------------------------------------------------------------ the assistant's tools
  // propose_step_settings never asks the language model: the one that calls it gives its own settings in params.
  const handlers = {
    propose_step_settings: async ({ step, words = "", params, pipeline = "model" } = {}) => {
      need(pipeline, step);
      const o = await make(pipeline, step, String(words), { given: params ?? null }), x = at(pipeline, step);
      S.sel[pipeline] = step; host.draw(pipeline);
      return o ? facts(o) : { step, pipeline, changes: [], ...(x.nothing?.left?.length ? { not_understood: x.nothing.left } : {}), ...(x.nothing?.dropped?.length ? { left_out: x.nothing.dropped } : {}), text: [x.say, x.nothing ? extras({ ...x.nothing, note: "" }) : ""].filter(Boolean).join(" ") };
    },
    read_step_proposal: ({ step, pipeline } = {}) => { const o = openOne(pipeline, step); return o ? facts(o) : { text: "No settings are proposed now. propose_step_settings makes a proposal for a step." }; },
    apply_step_proposal: ({ step, pipeline } = {}) => { const o = openOne(pipeline, step); if (!o) throw new Error("no settings are proposed now; propose_step_settings makes a proposal first"); return apply(o); },
  };
  return { html, wire, handlers, open: () => !!openOne() };
}
