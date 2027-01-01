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
// A model that refreshes itself and the dashboard view, on the page (ADR-0050; owner, 2027-01-01):
// the clock that starts a run when it is time, the bar above the story that says how old the figures
// are, and the dashboard: the charts and the figures of the story, without the rest of the app. The
// rules of the clock: auto-refresh.js. What a dashboard shows of a text: dashText in story.js.

import * as A from "./auto-refresh.js";
import { viewOf, hasStory, calcRefusal, withRefresh } from "./story.js";

export function createDashboard(host) {
  const { S, $, esc } = host;
  let paused = false, mode = null, touched = -Infinity; // mode: what the person chose; null is what the maker set
  let run = {}; // of the runs here: {model, edits, tried, at, same, print, stale, failed}
  // On another website its owner can set both, over what the model says (ADR-0043).
  const site = () => (host.embed.on ? host.embed.options : null);
  const minutes = (o = site()) => (!S.model ? 0 : o && (o.refresh ?? "default") !== "default" ? (o.refresh === "off" ? 0 : Number(o.refresh) || 0) : viewOf(S.model).refresh);
  const wanted = () => (site() && site().dashboard !== "default" ? site().dashboard === "on" : viewOf(S.model).dashboard);
  // The question field of the assistant on the dashboard: the maker ticks it; on another website its owner says so (ai="on").
  const asks = () => (site() ? site().ai === "on" : viewOf(S.model).ask && !viewOf(S.model).hide.includes("assistant"));
  // Why the model may not start without a click, or null. On another website a live source may be read only when
  // its owner asked for run="auto" and the model refreshes; the hosts are then those that Quopt Studio trusts.
  const refusal = ({ site: o = site() } = {}) => calcRefusal(withRefresh(S.model, minutes(o)), !o || (o.run === "auto" && minutes(o)) ? host.allows : null);
  const on = () => !!S.model && host.page() === "output" && hasStory(S.model) && host.reader() && (mode ?? wanted());
  const noRun = () => host.embed.options?.run === "off";
  // Steps, data and scenarios as they are now: a change of the model stops the clock until a person ran it.
  const mine = () => !!host.ranHere();
  // The maker lets it calculate when it opens: then a first try that failed is tried again too, until someone changes the model.
  const alone = () => viewOf(S.model).calculate && !S.edited && !refusal();
  const mayStart = () => mine() || (!!host.saved() && !refusal()) || alone();
  let opened = { model: null, at: null };
  function state(now = Date.now()) {
    if (opened.model !== S.model) opened = { model: S.model, at: now };
    return A.refreshState({ minutes: minutes(), off: noRun() || !S.started || S.booting, running: !!(S.running || S.auto), paused, now, shown: !!(host.ranHere() || host.saved()) || (!!S.model && alone()), mayStart: !!S.model && mayStart(),
      last: run.model === S.model ? run.tried : opened.at, hidden: document.hidden, page: host.page() === "output", touched, editing: !!document.querySelector("dialog[open], .edfield") || /^(TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "") || (document.activeElement?.tagName === "INPUT" && document.activeElement.type !== "range" && !!document.activeElement.value) || !!S.asking });
  }
  const info = () => (run.model === S.model ? { at: run.at, same: run.same, failed: run.failed, stale: run.stale } : { saved: (host.ranHere() ?? host.saved())?.cell?.at });
  const line = () => A.refreshLine(minutes(), state(), info());

  // ------------------------------------------------------------ the clock
  function tick() {
    if (!S.model || (!minutes() && !on())) return;
    const st = state();
    if (st.state === "due" && !st.held) host.run({ refresh: true });
    paint();
  }
  setInterval(tick, 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  for (const e of ["pointerdown", "keydown", "wheel", "touchmove"]) document.addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });
  // ws.js: a run of the model pipeline ended. res: {fingerprint, error, stopped, stale}
  function ran({ fingerprint = "", error = null, stopped = false, stale = [] }) {
    const now = Date.now(), before = run.model === S.model ? run : {};
    if (stopped) { run = { ...before, model: S.model, tried: now }; if (minutes()) paused = true; return; } // who stops a run does not want it back a minute later
    run = error ? { ...before, model: S.model, tried: now, failed: { at: now, why: error } }
      : { model: S.model, tried: now, at: now, print: fingerprint, same: !!before.print && before.print === fingerprint, stale, failed: null };
  }
  // The time counts from the end of everything, the scenarios too (owner, 2027-01-01).
  const calculated = () => { if (run.model === S.model) run.tried = Date.now(); };
  const forget = () => { paused = false; mode = null; run = {}; opened = { model: null, at: null }; };

  // ------------------------------------------------------------ the bar
  // Above a story, a notebook without one, and a dashboard. Only for a model that refreshes, or a dashboard.
  function barHTML() {
    const dash = on(), m = minutes();
    if (!m && !dash) return "";
    const l = line(), b = (act, text, title, more = "") => `<button data-dash="${act}" title="${esc(title)}"${more}>${text}</button>`;
    return `<div class="dashbar${l.warn ? " late" : ""}" role="group" aria-label="${dash ? "Dashboard" : "Refresh"}">${dash ? `<h1>${esc(S.model.title)}</h1>` : ""}<span class="dashline" data-dashline>${esc(l.text)}</span><span class="dashbtns">${noRun() ? "" : b("now", "↻ Refresh now", "Read the sources again and calculate", S.running ? " disabled" : "")}${m && !noRun() ? b("pause", paused ? "▶ Go on" : "❚❚ Pause", paused ? "Refresh by itself again" : "Stop refreshing until you go on", ` aria-pressed="${paused}"`) : ""}${dash && document.fullscreenEnabled ? b("screen", "⛶ Full screen", "Full screen (Esc to leave)") : ""}${dash ? `${b("story", "Story", "The whole story, with its explanation")}${host.embed.on ? "" : b("model", "📂 Open another model", "To the Model page: the examples and your own files")}` : hasStory(S.model) && host.page() === "output" ? b("open", "▦ Dashboard", "Only the charts and the figures") : ""}</span></div>`;
  }
  // Only what changed: the line every second, the buttons when a run starts or ends.
  function paint() {
    const el = document.querySelector("#v-output .dashbar");
    if (!el) return;
    const l = line(), t = el.querySelector("[data-dashline]"), now = el.querySelector("[data-dash=now]");
    if (t.textContent !== l.text) t.textContent = l.text;
    el.classList.toggle("late", l.warn);
    if (now) now.disabled = !!S.running;
  }
  document.addEventListener("click", (e) => {
    const act = e.target.closest?.("[data-dash]")?.dataset.dash;
    if (!act) return;
    if (act === "now") now();
    if (act === "pause") { pause(!paused); document.querySelector("[data-dash=pause]")?.focus(); }
    if (act === "open" || act === "story") show(act === "open");
    if (act === "model") { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); location.hash = "#model"; }
    if (act === "screen") (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch((x) => host.toast(x.message));
  });
  function now() {
    if (noRun()) throw new Error("This website shows the model without calculating.");
    if (S.running) return { text: "The model is running already." };
    touched = -Infinity;
    const job = host.run({ refresh: true });
    paint();
    return job;
  }
  function pause(stop) {
    paused = !!stop;
    const el = document.querySelector("#v-output .dashbar");
    if (el) el.outerHTML = barHTML();
    host.announce(paused ? "Refreshing is paused." : "The model refreshes by itself again.");
  }
  function show(yes) {
    mode = yes;
    if (!yes && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    host.render();
    (document.querySelector(`[data-dash=${yes ? "story" : "open"}]`) ?? document.querySelector(".storycol"))?.focus();
    host.announce(yes ? "Dashboard." : "The whole story.");
  }
  const applyView = () => { const yes = on(); document.body.classList.toggle("dash", yes); document.body.classList.toggle("dash-ask", yes && asks()); };

  // ------------------------------------------------------------ the card on the Model page
  function cardHTML() {
    const v = viewOf(S.model), { live, stored, files } = A.sourcesOf(S.model), no = S.model.pipeline?.steps?.length ? "" : "the model has no steps";
    return `<p class="small"><label>Refresh every <input type="number" min="0" max="${A.MAX_MINUTES}" step="1" value="${v.refresh || ""}" placeholder="never" data-view="refresh" aria-describedby="view-refresh-why"${no ? " disabled" : ""}> minutes</label><br><span class="muted" id="view-refresh-why">${live.length ? `Reads ${esc(live.join(", "))} again and calculates, as long as the notebook is open.` : "Every table of this model is in the file itself, so a refresh gives the same figures."}${live.length && (stored.length || files.length) ? ` Not read again: ${esc([...stored, ...files].join(", "))}.` : ""}</span></p>
      <p class="small"><label><input type="checkbox" data-view="dashboard"${v.dashboard ? " checked" : ""}> Open as a dashboard: only the charts and the figures</label></p>
      <p class="small"><label><input type="checkbox" data-view="ask"${v.ask ? " checked" : ""}> Show the question field of the assistant on the dashboard</label>${v.ask && v.hide.includes("assistant") ? `<br><span class="muted">It does not show now, because the assistant is left out below.</span>` : ""}</p>`;
  }

  // ------------------------------------------------------------ tools (AI-first)
  const handlers = {
    read_refresh: () => {
      const m = minutes(), st = state(), i = info(), { live, stored, files } = A.sourcesOf(S.model);
      return { refresh_every_minutes: m || "never", state: { off: "does not refresh by itself", first: "waits for a first run by a person", due: st.held ? `waits: ${st.held}` : "about to refresh" }[st.state] ?? st.state, ...(st.state === "waiting" ? { next_at: A.clock(st.due), next_in_seconds: Math.ceil(st.wait / 1000) } : {}),
        figures_updated_at: i.at ? A.clock(i.at) : i.saved ? `${i.saved}, the run saved with the model` : "not yet", ...(i.same ? { new_figures: "none: the same as the time before" } : {}), ...(i.failed ? { last_refresh_failed: `${A.clock(i.failed.at)}: ${i.failed.why}` } : {}), ...(i.stale?.length ? { not_renewed: i.stale } : {}),
        read_again: live, ...(stored.length ? { stored_in_the_model: stored } : {}), ...(files.length ? { files_of_this_computer: files } : {}), dashboard_on_show: on(), opens_as_dashboard: wanted(), question_field_on_dashboard: asks(), text: line().text };
    },
    refresh_now: async () => { const r = await now(); return r?.text ? r : { ...(run.failed ? { error: `the refresh failed: ${run.failed.why}` } : {}), ...handlers.read_refresh() }; },
    pause_refresh: ({ paused: p = true } = {}) => { if (!minutes()) throw new Error("this model does not refresh by itself; set_notebook_view with refresh (minutes) sets that"); pause(p !== false && p !== "false"); return { paused, text: line().text }; },
  };
  return { on, wanted, refusal, choose: (yes) => { mode = yes; }, barHTML, cardHTML, applyView, ran, calculated, forget, show, handlers, minutes };
}
