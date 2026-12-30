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
// The sliders of the notebook on the page (ADR-0040; owner, 2026-12-24). Moving a slider is a
// temporary choice: it changes no model and leaves no unsaved work. The model is calculated
// with the choices next to the last run, the outcome on the page is replaced in place, and the
// newest position wins: while one calculation runs, only the last position waits.
// What a slider is: sliders.js. story-ui.js draws the page around it.

import * as Sl from "./sliders.js";
import { fillText, fillHTML } from "./story.js";

export function createChoices(host) {
  const { S, esc, $ } = host;
  let values = {}, out = null, busy = null, again = false, error = "", turn = 0, sayT = 0;
  const sliders = () => (S.model ? Sl.slidersOf(S.model) : []);
  const active = () => !!S.model && Object.keys(Sl.moved(S.model, values)).length > 0;
  const valueOf = (s) => values[s.id] ?? s.start;
  // The tables with the choices: null without a run; those of the run when every slider is at its start.
  const tables = () => { const run = host.shownRun(); return !run ? null : !active() ? run.res.tables : out?.base === run.res ? out.tables : null; };
  // The run with only the choices next to it, for the charts; null when there is nothing to compare.
  const cell = (c) => (active() && out && out.base === host.shownRun()?.res ? { ...c, live: true, scenarios: [{ name: "choices", title: "Your choices", charts: out.charts }] } : null);
  function forget() { values = {}; out = null; error = ""; turn++; }

  // ------------------------------------------------------------ calculating
  function request() {
    if (busy) { again = true; return busy; }
    busy = (async () => {
      do {
        again = false;
        const mine = turn, model = S.model;
        if (!active()) { out = null; error = ""; host.refresh(); continue; }
        if (!host.shownRun()?.cell) await host.run();
        const run = host.shownRun();
        if (!run?.cell) { error = "The model has no result yet."; break; }
        const reply = await host.compute(Sl.withChoices(model, values)).catch((e) => ({ errors: [e.message] }));
        if (mine !== turn || model !== S.model) { again = active(); continue; } // another model, or back to the start
        if (host.shownRun()?.res !== run.res) { again = true; continue; }
        error = reply.errors ? String(reply.errors[0]) : "";
        out = reply.errors ? null : { base: run.res, tables: reply.tables, charts: host.series(run.cell.charts ?? [], reply.tables) };
        if (error) host.log("ERROR", "choices", error);
        host.refresh();
      } while (again);
    })().finally(() => { busy = null; host.refresh(); });
    return busy;
  }
  // A new run of the model: the choices are calculated again, next to it.
  function follow() { const run = host.shownRun(); if (active() && !busy && run?.cell && !error && out?.base !== run.res) request(); }
  function set(id, v) {
    const s = sliders().find((x) => x.id === id);
    if (!s) throw new Error(`no slider '${id}'; there are ${sliders().map((x) => x.id).join(", ") || "none in this model"}`);
    values = { ...values, [id]: Sl.snap(s, v) };
    error = "";
    const p = request();
    clearTimeout(sayT);
    sayT = setTimeout(async () => { await busy; if (active()) host.announce(`Calculated with your choices. ${host.outcome()}`.trim()); }, 900);
    return p;
  }
  function reset(id = null) {
    if (id) { const { [id]: _, ...rest } = values; values = rest; } else values = {};
    turn++; error = "";
    if (!active()) out = null;
    host.refresh();
    return active() ? request() : Promise.resolve();
  }

  // ------------------------------------------------------------ the block in the story
  const noteHTML = (s) => fillHTML(Sl.noteAt(s, valueOf(s)), host.figures(), host.md);
  const part = (s, v) => Number(((v - s.min) / (s.max - s.min)).toFixed(5)); // the place on the bar, 0 to 1
  // The result with the choices (the text of the block), in sight while a slider moves.
  const resultHTML = (b) => (typeof b?.text === "string" ? fillHTML(b.text, host.figures(), host.md) : "");
  function html(full, block = null) {
    const list = sliders();
    if (!list.length && !full) return "";
    return `<div class="slbox" role="group" aria-label="Your choices">${list.map((s, i) => { const v = valueOf(s); return `<div class="slrow${v !== s.start ? " moved" : ""}" data-sl="${esc(s.id)}">
      <div class="slhead"><label for="sl-${esc(s.id)}">${esc(s.label)}</label><output for="sl-${esc(s.id)}">${esc(Sl.shown(s, v))}</output><button data-slreset="${esc(s.id)}" title="Back to the start (${esc(Sl.shown(s, s.start))})" aria-label="${esc(s.label)}: back to the start"${v === s.start ? " disabled" : ""}>↺</button></div>
      <div class="slbar"><input type="range" id="sl-${esc(s.id)}" min="${s.min}" max="${s.max}" step="${s.step}" value="${v}" aria-valuetext="${esc(Sl.said(s, v))}"${s.note || s.note_moved ? ` aria-describedby="sln-${esc(s.id)}"` : ""}></div>
      ${s.start_text ? `<div class="slstart" aria-hidden="true"><span>${esc(s.start_text)}</span></div>` : ""}
      <div class="slends" aria-hidden="true"><span>${esc(Sl.shown(s, s.min))}${s.min_text ? `<br>${esc(s.min_text)}` : ""}</span><span>${esc(Sl.shown(s, s.max))}${s.max_text ? `<br>${esc(s.max_text)}` : ""}</span></div>
      ${s.note || s.note_moved ? `<div class="slnote" id="sln-${esc(s.id)}">${noteHTML(s)}</div>` : ""}${full ? formHTML(s, i, list.length) : ""}</div>`; }).join("") || `<p class="small muted">No sliders yet.</p>`}
      ${list.length && resultHTML(block) ? `<div class="slresult">${resultHTML(block)}</div>` : ""}
      <div class="slfoot"><button data-slreset="" ${active() ? "" : "disabled"}>Back to the start</button>${full && list.length ? `<button data-slkeep ${active() ? "" : "disabled"}>Keep as a scenario…</button>` : ""}<span class="small muted" data-slstate></span></div>
      ${full && list.length && block ? `<details class="slform small"><summary>Change the result</summary><div class="slfields"><label>Text below the sliders, with figures<textarea data-slresult rows="3" placeholder="{{step.column}} → {{step.column | choices}}">${esc(typeof block.text === "string" ? block.text : "")}</textarea></label><div><button data-slresultsave="${block.n}">Save</button></div></div></details>` : ""}
      ${full ? formHTML(null) : ""}</div>`;
  }
  // The form of the maker: a new slider, or the fields of one.
  function formHTML(s, i = 0, n = 0) {
    const f = (k, label, v, type = "text") => `<label>${label}<input data-slf="${k}" type="${type}"${type === "number" ? ' step="any"' : ""} value="${esc(v ?? "")}"></label>`;
    const t = s ? [] : Sl.targets(S.model, host.stepLabel);
    if (!s && !t.length) return "";
    return `<details class="slform small"><summary>${s ? "Change this slider" : "＋ Slider"}</summary><div class="slfields" data-slform="${esc(s?.id ?? "")}">
      ${s ? "" : `<label>Which number<select data-slf="target">${t.map((x, k) => `<option value="${k}">${esc(`${x.label} (now ${x.value})`)}</option>`).join("")}</select></label>`}
      ${f("label", "Label", s?.label)}${f("min", "From", s?.min, "number")}${f("max", "To", s?.max, "number")}${f("step", "Step", s?.step, "number")}${f("unit", "Unit", s?.unit)}${f("min_text", "Words at the low end", s?.min_text)}${f("start_text", "Words at the start", s?.start_text)}${f("max_text", "Words at the high end", s?.max_text)}
      <label>Text below it, with figures<textarea data-slf="note" rows="2" placeholder="{{step.column}} → {{step.column | choices}}">${esc(s?.note ?? "")}</textarea></label>
      <label>Added once it is moved<textarea data-slf="note_moved" rows="2" placeholder="With your choice: {{step.column | choices}}">${esc(s?.note_moved ?? "")}</textarea></label>
      <div><button data-slsave>${s ? "Save" : "Add"}</button>${s ? ` <button data-slmove="${i}" aria-label="Move up"${i ? "" : " disabled"}>↑</button> <button data-slmove="${i + 2}" aria-label="Move down"${i < n - 1 ? "" : " disabled"}>↓</button> <button data-sldelete>Delete</button>` : ""}</div></div></details>`;
  }
  // Where the start and the handle are, for the bar; set here because the page allows no style in its HTML.
  function place(root) {
    for (const s of sliders()) {
      const row = root.querySelector(`[data-sl="${CSS.escape(s.id)}"]`);
      row?.style.setProperty("--s", part(s, s.start)); row?.style.setProperty("--v", part(s, valueOf(s)));
    }
  }
  // After a calculation: values, texts and buttons in place, so that a slider keeps the focus and the drag.
  function refresh(root, block = null) {
    for (const s of sliders()) {
      const row = root.querySelector(`[data-sl="${CSS.escape(s.id)}"]`), v = valueOf(s);
      if (!row) continue;
      const input = row.querySelector("input[type=range]");
      if (Number(input.value) !== v && document.activeElement !== input) input.value = v;
      label(row, s, v);
      const note = row.querySelector(".slnote");
      if (note) { const h = noteHTML(s); if (note.innerHTML !== h) note.innerHTML = h; }
    }
    const res = root.querySelector(".slresult");
    if (res) { const h = resultHTML(block); if (res.dataset.was !== h) { res.innerHTML = h; res.dataset.was = h; } }
    root.querySelectorAll('.slfoot [data-slreset], [data-slkeep]').forEach((b) => { b.disabled = !active(); });
    root.querySelectorAll("[data-slstate]").forEach((x) => { x.textContent = error ? `This choice could not be calculated: ${error}` : ""; });
  }
  function label(row, s, v) {
    row.classList.toggle("moved", v !== s.start);
    row.querySelector("output").textContent = Sl.shown(s, v);
    row.querySelector("input[type=range]").setAttribute("aria-valuetext", Sl.said(s, v));
    row.style.setProperty("--v", part(s, v));
    row.querySelector("[data-slreset]").disabled = v === s.start;
  }
  const clash = (e) => { host.toast(e.message); };
  function wire(root) {
    root.addEventListener("input", (e) => {
      const row = e.target.closest?.("[data-sl]");
      if (!row || e.target.type !== "range") return;
      const s = sliders().find((x) => x.id === row.dataset.sl);
      if (!s) return;
      set(s.id, e.target.value);
      label(row, s, valueOf(s));
    });
    root.addEventListener("click", (e) => {
      const b = e.target.closest?.("button"), form = b?.closest("[data-slform]"), id = form?.dataset.slform;
      if (!b) return;
      if (b.dataset.slreset !== undefined) {
        const one = b.dataset.slreset || null;
        root.querySelectorAll("[data-sl]").forEach((r) => { const s = sliders().find((x) => x.id === r.dataset.sl); if (s && (!one || one === s.id)) r.querySelector("input[type=range]").value = s.start; });
        reset(one);
        (one ? root.querySelector(`#sl-${CSS.escape(one)}`) : root.querySelector("[data-sl] input"))?.focus();
      }
      if (b.dataset.slresultsave !== undefined) host.change("edit_story_block", { n: Number(b.dataset.slresultsave), text: b.closest(".slform").querySelector("[data-slresult]").value });
      if (b.dataset.slkeep !== undefined) keepForm(b);
      if (b.dataset.slkeepgo !== undefined) host.change("keep_choices", { title: b.parentElement.querySelector("input").value });
      if (b.dataset.slsave !== undefined) {
        const p = Object.fromEntries([...form.querySelectorAll("[data-slf]")].map((x) => [x.dataset.slf, x.value])), t = p.target !== undefined ? Sl.targets(S.model, host.stepLabel)[Number(p.target)] : null;
        delete p.target;
        if (id) host.change("edit_slider", { slider: id, ...p }); else host.change("add_slider", { ...p, ...(t?.cell ? { cell: t.cell } : { param: t?.param }) });
      }
      if (b.dataset.slmove !== undefined) host.change("edit_slider", { slider: id, to: Number(b.dataset.slmove) });
      if (b.dataset.sldelete !== undefined) host.change("delete_slider", { slider: id });
    });
  }
  function keepForm(b) {
    const box = document.createElement("span");
    box.className = "slkeep";
    box.innerHTML = `<label>Name of the scenario <input maxlength="80"></label> <button data-slkeepgo>Keep</button>`;
    b.replaceWith(box); box.querySelector("input").focus();
  }

  // ------------------------------------------------------------ tools (AI-first)
  const one = (s) => ({ slider: s.id, label: s.label, value: valueOf(s), start: s.start, from: s.min, to: s.max, step: s.step, ...(s.unit ? { unit: s.unit } : {}), ...(s.note || s.note_moved ? { effect: fillText(Sl.noteAt(s, valueOf(s)), host.figures()) } : {}) });
  const state = () => ({ choices: active() ? "moved from the start; temporary, the model is unchanged" : "all at the start", ...(error ? { error } : {}), ...(host.outcome() ? { outcome: host.outcome() } : {}) });
  const handlers = {
    read_sliders: () => (sliders().length ? { ...state(), sliders: sliders().map(one) } : { sliders: [], text: "This notebook has no sliders; add_slider makes one for a number in a stored table or in a step." }),
    set_slider: async ({ slider = null, value = null } = {}) => {
      if (value === null || value === "") { if (slider && !sliders().some((s) => s.id === slider)) throw new Error(`no slider '${slider}'`); await reset(slider || null); } else await set(slider, value);
      host.refresh(true);
      return { ...state(), ...(slider ? one(sliders().find((s) => s.id === slider)) : {}) };
    },
    keep_choices: ({ title } = {}) => { const r = Sl.keepChoices(S.model, values, title); return host.changed({ ...r, next: "run_model compares it with the base and the other scenarios" }); },
    add_slider: (p = {}) => { const r = Sl.addSlider(S.model, p); host.placed(); return host.changed(r); },
    edit_slider: ({ slider, ...p } = {}) => host.changed(Sl.editSlider(S.model, slider, p)),
    delete_slider: ({ slider } = {}) => { const r = Sl.deleteSlider(S.model, slider), { [slider]: _, ...rest } = values; values = rest; return host.changed(r); },
  };
  // For a file: the choices as they are now, as a list.
  const lines = () => sliders().map((s) => ({ label: s.label, value: Sl.shown(s, valueOf(s)), note: Sl.noteAt(s, valueOf(s)) }));
  return { sliders, valueOf, active, tables, cell, set, reset, forget, follow, html, place, refresh, wire, handlers, lines, busy: () => busy, error: () => error };
}
