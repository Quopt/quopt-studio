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
// The time bar of the notebook, on the page (ADR-0041; owner, 2026-12-24): one bar at the top of the
// story, for every text and chart that follows it. It shows results that are there already; nothing
// is calculated. What it is bound to: time.js. story-ui.js gives the host.

import * as T from "./time.js";
import { timedBy } from "./story.js";

export function createTime(host) {
  const { S, esc, $ } = host;
  let value = null, timer = 0, memo = {};
  const bar = () => (S.model ? T.timeOf(S.model) : null);
  function list() {
    const t = bar(), res = host.shownRun()?.res ?? null, key = JSON.stringify(t);
    if (memo.res !== res || memo.key !== key) memo = { res, key, list: t && res ? T.moments(res.tables, t) : [] };
    return memo.list;
  }
  const at = () => { const l = list(), i = value === null ? -1 : T.findMoment(l, value); if (i >= 0) return i; const s = T.findMoment(l, bar()?.start); return s >= 0 ? s : l.length - 1; };
  const now = () => list()[at()] ?? null;
  // The chosen moment for a column, or null when the bar is not about that column.
  const chosen = (column) => (timedBy(bar(), column) ? now() : null);
  const pace = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? 2000 : 900);
  function go(i) {
    const l = list();
    if (!l.length) return;
    value = l[Math.max(0, Math.min(l.length - 1, i))];
    host.refresh();
  }
  function pause() { clearInterval(timer); timer = 0; host.refresh(); }
  function play() {
    if (!list().length || timer) return;
    if (at() === list().length - 1) go(0);
    timer = setInterval(() => { if (!$("story") || at() >= list().length - 1) { pause(); return; } go(at() + 1); if (at() === list().length - 1) pause(); }, pace());
    host.refresh();
  }
  function forget() { clearInterval(timer); timer = 0; value = null; }

  // ------------------------------------------------------------ the bar
  function html(full) {
    const t = bar(), l = list();
    if (!t) return "";
    if (!l.length) return full && host.shownRun() ? `<p class="small muted">The time bar finds no moments in ${esc(t.step)}.${esc(t.column)}.</p>${form(t)}` : "";
    const i = at();
    return `<div class="timebar" role="group" aria-label="${esc(`Choose the ${t.label.toLowerCase()} for the whole page`)}"><button data-tm="play" aria-label="Play" title="Play">▶</button><button data-tm="back" aria-label="One back" title="One back">‹</button>
      <input type="range" data-tmr min="0" max="${l.length - 1}" step="1" value="${i}" aria-label="${esc(t.label)}" aria-valuetext="${esc(T.momentText(l[i]))}"><button data-tm="on" aria-label="One further" title="One further">›</button><output>${esc(T.momentText(l[i]))}</output></div>${full ? form(t) : ""}`;
  }
  // The maker: what the bar goes over, its name and where it starts.
  function form(t = null) {
    const list = T.timeTargets(S.model, host.shownRun()?.res.tables);
    if (!t && !list.length) return "";
    return `<details class="slform small"><summary>${t ? "Change the time bar" : "＋ Time bar"}</summary><div class="slfields" data-tmform>
      <label>Over<select data-tmf="target">${t && !list.some((x) => x.step === t.step && x.column === t.column) ? `<option value="">${esc(`${t.step}.${t.column}`)}</option>` : ""}${list.map((x, k) => `<option value="${k}"${t && x.step === t.step && x.column === t.column ? " selected" : ""}>${esc(`${x.column} of ${x.title}`)}</option>`).join("")}</select></label>
      <label>Name<input data-tmf="label" value="${esc(t?.label ?? "")}" placeholder="Year"></label><label>Opens at<input data-tmf="start" value="${esc(t?.start ?? "")}" placeholder="the last one"></label>
      <div><button data-tmsave>${t ? "Save" : "Add"}</button>${t ? ` <button data-tmdelete>Delete</button>` : ""}</div></div></details>`;
  }
  function refresh(root) {
    const box = root.querySelector(".timebar"), l = list();
    if (!box || !l.length) return;
    const i = at(), r = box.querySelector("[data-tmr]"), b = box.querySelector("[data-tm=play]"), text = T.momentText(l[i]);
    if (Number(r.value) !== i) r.value = i;
    r.setAttribute("aria-valuetext", text);
    box.querySelector("output").textContent = text;
    b.textContent = timer ? "❚❚" : "▶"; b.title = timer ? "Pause" : "Play"; b.setAttribute("aria-label", b.title);
    box.querySelector("[data-tm=back]").disabled = i === 0;
    box.querySelector("[data-tm=on]").disabled = i === l.length - 1;
  }
  function wire(root) {
    root.addEventListener("input", (e) => { if (e.target.dataset?.tmr !== undefined) { if (timer) pause(); go(Number(e.target.value)); } });
    root.addEventListener("click", (e) => {
      const b = e.target.closest?.("button"), act = b?.dataset.tm;
      if (!b) return;
      if (act === "play") { if (timer) pause(); else play(); }
      if (act === "back" || act === "on") { if (timer) pause(); go(at() + (act === "on" ? 1 : -1)); }
      if (b.dataset.tmdelete !== undefined) host.change("delete_time_bar", {});
      if (b.dataset.tmsave !== undefined) {
        const v = Object.fromEntries([...b.closest("[data-tmform]").querySelectorAll("[data-tmf]")].map((x) => [x.dataset.tmf, x.value]));
        const t = v.target === "" ? null : T.timeTargets(S.model, host.shownRun()?.res.tables)[Number(v.target)];
        host.change("set_time_bar", { ...(t ? { step: t.step, column: t.column } : {}), label: v.label, start: v.start });
      }
    });
  }

  // ------------------------------------------------------------ tools (AI-first)
  function state() {
    const t = bar(), l = list();
    if (!t) return { text: "This notebook has no time bar; set_time_bar gives it one." };
    if (!l.length) return { label: t.label, over: `${t.step}.${t.column}`, text: host.shownRun() ? "There are no moments in that column." : "The moments appear when the model has run." };
    return { label: t.label, now: l[at()], from: l[0], to: l.at(-1), moments: l.length, playing: !!timer, over: `${t.step}.${t.column}`, follows: host.follows(t.column) };
  }
  const handlers = {
    read_time: state,
    show_time: ({ at: v = null, play: on = null } = {}) => {
      const l = list(), given = v !== null && v !== "";
      if (!l.length) throw new Error(bar() ? "the model has not run yet" : "this notebook has no time bar");
      if (given) { const i = T.findMoment(l, v); if (i < 0) throw new Error(`no moment ${v}; the bar goes from ${l[0]} to ${l.at(-1)}`); if (timer) pause(); go(i); }
      if (on === true) play(); else if (on === false && timer) pause();
      host.refresh(true);
      return { ...state(), ...(host.told() ? { text_now: host.told() } : {}) };
    },
    set_time_bar: (p = {}) => { const r = T.setTime(S.model, p); value = null; return host.changed(r); },
    delete_time_bar: () => { forget(); return host.changed(T.deleteTime(S.model)); },
  };
  return { html, form, refresh, wire, chosen, now, forget, handlers, bar };
}
