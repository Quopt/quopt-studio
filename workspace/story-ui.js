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
// The notebook as a story, on the page (ADR-0039; owner, 2026-12-24): texts with
// the figures of the last run and charts between them, in the order of the maker,
// and the reader view, which leaves out what the maker chose to hide. What a
// story is and how figures are read: story.js. ws.js gives the host.

import * as St from "./story.js";
import { createChoices } from "./choices-ui.js";
import { createTime } from "./time-ui.js";
import { createMap } from "./map-ui.js";
import { createWater } from "./water-ui.js";
import { emptyChart } from "./map-block.js";
import { createDashboard } from "./dashboard-ui.js";

export function createStoryUI(host) {
  const { esc, S, $ } = host;
  const fullKey = () => `qs.fullview.${S.model?.id}`;

  // ------------------------------------------------------------ the reader view
  // The reader view is presentation, not protection: everyone can switch to the full view.
  const special = () => !!S.model && (St.hasStory(S.model) || St.viewOf(S.model).hide.length > 0);
  // On another website its owner chooses the view (ADR-0043); "both" gives the visitor the button.
  const fixed = () => (host.embed.on && host.embed.options.view !== "both" ? host.embed.options.view : null);
  const hidesAssistant = () => !!S.model && reader() && St.viewOf(S.model).hide.includes("assistant"); // no language model is downloaded ahead then (ws.js)
  const reader = () => { if (!special()) return false; if (fixed()) return fixed() === "reader"; try { return localStorage.getItem(fullKey()) !== "1"; } catch { return true; } };
  function applyView() {
    const on = reader(), hide = S.model ? St.viewOf(S.model).hide : [];
    document.body.classList.toggle("reader", on);
    const gone = host.embed.on ? [...(host.embed.options.ai === "on" ? [] : ["assistant"]), ...(host.embed.options.run === "off" ? ["run"] : [])] : []; // on another website
    for (const h of St.HIDEABLE) document.body.classList.toggle(`hide-${h}`, (on && hide.includes(h) && !(h === "assistant" && host.embed.on)) || gone.includes(h));
    const b = $("btn-view");
    b.hidden = !special() || !!fixed();
    document.body.classList.toggle("view-both", host.embed.on && !b.hidden);
    dash.applyView();
    b.textContent = on ? "Full view" : "Reader view";
    b.title = on ? "Show everything, also to change the model" : "Show the model as a reader sees it";
  }
  function showView(view) {
    if (!["reader", "full", "dashboard"].includes(view)) throw new Error("view is reader, full or dashboard");
    if (view === "dashboard") {
      if (!St.hasStory(S.model)) throw new Error("this model has no story, so there is nothing to show on a dashboard; set_notebook_view with dashboard true makes one of its charts");
      if (fixed() === "full") return { view: "full", text: "The website chose this view." };
      try { localStorage.removeItem(fullKey()); } catch { /* private mode */ }
      if (host.page() !== "output") location.hash = "#output";
      dash.show(true);
      return { view };
    }
    if (fixed()) return { view: reader() ? "reader" : "full", text: "The website chose this view." };
    if (!special()) return { view: "full", text: "This model has no reader view: it has no story and hides nothing." };
    try { if (view === "full") localStorage.setItem(fullKey(), "1"); else localStorage.removeItem(fullKey()); } catch { /* private mode */ }
    applyView();
    dash.choose(view === "reader" && dash.on() ? false : null);
    host.render();
    host.announce(view === "full" ? "Full view: everything shows, and you can change the story." : "Reader view.");
    return { view };
  }
  $("btn-view").onclick = () => showView(reader() ? "full" : "reader");
  // A model file that is opened again starts in the reader view.
  const opened = () => { offered = false; dash.forget(); choices.forget(); time.forget(); map.forget(); water.forget(); try { localStorage.removeItem(fullKey()); } catch { /* */ } };
  // Calculate when the story opens (the maker's setting, only for a model that calcRefusal lets
  // through): once per opening, never when there is a result, and never again after a change.
  let offered = false;
  function calcAlone() {
    if (offered || host.embed.options?.run === "off" || !S.started || S.booting || S.running || S.auto || host.page() !== "output") return;
    offered = true;
    if (!St.viewOf(S.model).calculate || ranHere() || failed() || dash.refusal()) return;
    host.log("INFO", "run", "The story calculates when it opens (set by the maker; every step is a type that may, and all data are in the model or from hosts allowed in this browser).");
    S.auto = host.run({ auto: true }).finally(() => { S.auto = null; });
    draw();
  }
  // The last run of the model, when it stopped with an error and there is no result. Only a run since the model was
  // opened: an error that the notebook kept from before says nothing about now, and may not stop calcAlone (owner, 2027-01-01).
  const failed = () => { const c = S.cells.find((x) => x.kind === "run" && x.pipeline === "model"); return !shownRun() && c?.errors && !S.cellsBefore?.has(c) ? [c.errors].flat()[0] : null; };
  const startPage = () => (S.model && (St.viewOf(S.model).open || (dash.wanted() && St.hasStory(S.model))) ? "#output" : "#home");

  // ------------------------------------------------------------ the figures
  // The run on show: the last result of the model pipeline and its notebook cell, which holds
  // the charts and the scenarios. After a change of the model there is none, until the next run.
  // Before the first run here: the run that was saved with the model (savedRun in story.js).
  let kept = { model: null };
  function keptRun() {
    const cell = S.cells.find((c) => c.kind === "run"), edits = S.edits ?? 0;
    if (kept.model !== S.model || kept.cell !== cell || kept.edits !== edits) kept = { model: S.model, cell, edits, run: S.model ? St.savedRun(S.model, S.cells, host.plainSteps()) : null };
    return kept.run;
  }
  const baseRun = () => ranHere() ?? keptRun();
  // A story with a map shows the figures of what is in view (map-ui.js), next to the last run, which stays as it is.
  const map = createMap({ ...host, blocks: () => St.storyBlocks(S.model), shownRun: baseRun, reader, storySteps: () => [...new Set([...St.storyTexts(S.model).flatMap((x) => St.refsIn(x.text).map((r) => r.ref?.step)), ...St.storyBlocks(S.model).map((b) => b.step)].filter(Boolean))], refresh: (now) => refresh(now), allowed: () => { offered = false; calcAlone(); } });
  const shownRun = () => map.over(baseRun());
  function ranHere() {
    const res = S.results.model;
    if (!res?.tables) return null;
    const print = res.fingerprint ?? res.report?.fingerprint ?? "";
    return { res, cell: S.cells.find((c) => c.kind === "run" && c.pipeline === "model" && !c.errors && !c.question && c.fingerprint === print) ?? null };
  }
  function figures() {
    const run = shownRun();
    return { lang: S.model ? St.storyLanguage(S.model) : "en", chosen: time.chosen, tables: (scenario, mine) => (mine ? choices.tables() : !run ? null : !scenario || scenario === "base" ? run.res.tables : run.cell?.scenarios?.find((s) => s.name === scenario && !s.errors)?.figures ?? null) };
  }
  const fill = (text) => St.fillText(text, figures());
  // ------------------------------------------------------------ the choices of the reader (sliders)
  const mineIn = (text) => St.refsIn(text).some((x) => x.ref?.choices);
  const choices = createChoices({ ...host, shownRun: () => map.over(ranHere()), figures, refresh: (now) => refresh(now),
    // The first text that tells the outcome of the choices, for a screen reader and the tools.
    outcome: () => { const b = St.storyBlocks(S.model).find((x) => ["text", "sliders"].includes(x.type) && typeof x.text === "string" && mineIn(x.text)); return b && shownRun() ? fill(b.text.split(/\n\s*\n/).filter(mineIn).join(" ")).replace(/[*#_]/g, "").slice(0, 400) : ""; },
    placed: () => { if (St.hasStory(S.model) && !St.storyBlocks(S.model).some((b) => b.type === "sliders")) St.addStoryBlock(S.model, { type: "sliders" }); } });
  // ------------------------------------------------------------ the time bar
  const timed = (text) => St.refsIn(text).some((x) => x.ref?.rows.some(([, v]) => v === "chosen"));
  const time = createTime({ ...host, shownRun, refresh: (now) => refresh(now),
    follows: (column) => ({ texts: St.storyTexts(S.model).filter((x) => timed(x.text)).map((x) => x.where), charts: S.model.pipeline.steps.filter((s) => s.module === "viz.chart" && [s.params?.x, s.params?.moment].some((c) => St.timedBy({ column }, c))).map((s) => s.id),
      pictures: S.model.pipeline.steps.filter((s) => ["viz.map", "viz.kanban"].includes(s.module) && St.timedBy({ column }, s.params?.moment)).map((s) => s.id) }),
    told: () => { const b = St.storyBlocks(S.model).find((x) => x.type === "text" && timed(x.text)); return b ? fill(b.text.split(/\n\s*\n/).filter(timed).join(" ")).replace(/[*#_]/g, "").slice(0, 400) : ""; } });
  // ------------------------------------------------------------ the water film
  const water = createWater({ ...host, blocks: () => St.storyBlocks(S.model), tables: () => (choices.active() ? choices.tables() : shownRun()?.res.tables ?? null), choose: (id, v) => choices.set(id, v),
    choiceValues: () => Object.fromEntries(choices.sliders().map((s) => [s.id, choices.valueOf(s)])) });
  const moves = (text) => map.on() || mineIn(text) || timed(text);
  // Only what the choices or the moment change is drawn again, at most once per frame; the rest of the page stays as it is.
  let frame = 0;
  function refresh(now = false) {
    if (now) { cancelAnimationFrame(frame); frame = 0; paint(); return; }
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(); });
  }
  function paint() {
    const root = $("story"), run = shownRun();
    if (!root || !S.model) return;
    const ctx = figures();
    for (const b of St.storyBlocks(S.model)) {
      const el = root.querySelector(`[data-block="${b.n}"]`);
      if (!el || el.querySelector(".edfield")) continue;
      const put = (box, h) => { if (box && box.dataset.was !== h) { box.innerHTML = h; box.dataset.was = h; } };
      if (b.type === "text" && moves(b.text)) put(el.querySelector(".sttext"), St.fillHTML(textOf(b), ctx, host.md));
      if (b.type === "questions") for (const q of St.questionsOf(S.model)) if (moves(q.answer)) put(el.querySelector(`[data-q="${q.n}"] .sta`), St.fillHTML(q.answer, ctx, host.md));
      if (b.type === "chart" && run?.cell) { const box = el.querySelector(".stbody"); box.classList.toggle("mine", !!mineOf(b, run)); put(box, chartOf(b, run)); }
      if (b.type === "sliders") choices.refresh(el, b);
    }
    hideEmpty(root, run);
    if (water.on()) water.follow();
    time.refresh(root);
    root.dataset.painted = String(Number(root.dataset.painted ?? 0) + 1);
  }
  // A chart that may hide (hide_when_empty) is left out when it has nothing to show, and one line says so.
  function hideEmpty(root, run) {
    const gone = [];
    for (const b of St.storyBlocks(S.model)) {
      if (b.type !== "chart" || !b.hide_when_empty) continue;
      const ch = run?.cell?.charts?.find((x) => x.step === b.step), el = root.querySelector(`[data-block="${b.n}"]`), none = !!ch && emptyChart(ch);
      if (el) el.classList.toggle("stnone", none);
      if (none) gone.push(stepName(b.step));
    }
    const line = root.querySelector("[data-stgone]"), text = gone.length ? `No figures ${map.on() ? "for this area" : "for"}: ${gone.join("; ")}.` : "";
    if (line && line.textContent !== text) line.textContent = text;
  }
  // A chart of the run; when the choices change it, those next to it.
  const mineOf = (b, run) => { const c = run?.cell && choices.cell(run.cell), mine = c?.scenarios[0].charts.find((x) => x.step === b.step), was = c?.charts?.find((x) => x.step === b.step); return mine && was && JSON.stringify(mine.rows) !== JSON.stringify(was.rows) ? c : null; };
  const chartOf = (b, run) => { const c = mineOf(b, run); return c ? host.chartHTML(c, { ...b, scenarios: true }) : host.chartHTML(run.cell, b); };

  // ------------------------------------------------------------ refreshing by itself, and the dashboard
  const dash = createDashboard({ ...host, reader, ranHere, saved: keptRun });
  const textOf = (b) => (dash.on() ? St.dashText(b.text) : b.text);
  // What a block is on the dashboard: out of it, a tile with a figure, or as wide as its chart asks for.
  const dashClass = (b) => (!dash.on() ? "" : ["questions", "calculation"].includes(b.type) || (b.type === "text" && !textOf(b)) ? " dashout" : b.type === "text" ? (St.isTile(b.text) ? " dashtile" : " dashtext") : b.type === "chart" && S.model.pipeline.steps.find((s) => s.id === b.step)?.params?.chart_size !== "full" ? " dashchart" : " dashwide");

  // ------------------------------------------------------------ the page
  const stepName = (id) => { const s = S.model.pipeline.steps.find((x) => x.id === id); return s ? host.stepLabel(s) : id; };
  function blockHTML(b, ctx, run) {
    if (b.type === "text") return St.fillHTML(textOf(b), ctx, host.md);
    if (b.type === "chart") return `<div class="stbody${mineOf(b, run) ? " mine" : ""}">${(run?.cell && chartOf(b, run)) || `<div class="stempty small muted">${esc(stepName(b.step))}: the chart appears after a run.</div>`}</div>`;
    if (b.type === "questions") return questionsHTML(ctx);
    if (b.type === "sliders") return choices.html(!reader(), b);
    if (b.type === "map") return b.n === St.storyBlocks(S.model).find((x) => x.type === "map").n ? map.hold() : "";
    if (b.type === "water") return b.n === St.storyBlocks(S.model).find((x) => x.type === "water").n ? water.hold() : "";
    if (b.type === "calculation") return `<p class="stcalc"><button data-stcalc aria-haspopup="dialog">How is this calculated?</button></p>`;
    return "";
  }
  // The questions of the maker: the answer opens below its question and works without the assistant.
  const openQ = new Set();
  function questionsHTML(ctx) {
    const full = !reader(), list = St.questionsOf(S.model);
    if (!list.length) return full ? `<p class="small muted">No questions yet.</p><button data-stq="add">＋ Question</button>` : "";
    return `<div class="stqs">${list.map((q) => `<details class="stq" data-q="${q.n}"${openQ.has(q.n) ? " open" : ""}><summary>${esc(q.question)}</summary>
      <div class="sta${full ? " ed multi" : ""}"${full ? ` data-edit="question.${q.n}.answer" data-multi="1" data-label="this answer"` : ""}>${St.fillHTML(q.answer, ctx, host.md)}</div>
      ${full ? `<p class="small muted">Question: <span class="ed" data-edit="question.${q.n}.question" data-label="this question">${esc(q.question)}</span></p><div class="sttools" role="group" aria-label="Question ${q.n}"><button data-stq="question" data-stqn="${q.n}">✎ Question</button><button data-stq="answer" data-stqn="${q.n}">✎ Answer</button><button data-stq="up" data-stqn="${q.n}" aria-label="Move question ${q.n} up"${q.n === 1 ? " disabled" : ""}>↑</button><button data-stq="down" data-stqn="${q.n}" aria-label="Move question ${q.n} down"${q.n === S.model.notebook.questions.length ? " disabled" : ""}>↓</button><button data-stq="delete" data-stqn="${q.n}" aria-label="Delete question ${q.n}">🗑</button></div>` : ""}</details>`).join("")}</div>${full ? `<button data-stq="add">＋ Question</button>` : ""}`;
  }
  async function questionAction(root, act, n) {
    if (act === "add") { const r = await host.change("add_question", { question: `New question ${St.questionsOf(S.model).length + 1}`, answer: "Write the answer here." }); if (r?.n) { openQ.add(r.n); draw(root); } return; }
    if (act === "delete") { openQ.delete(n); host.change("delete_question", { n }); return; }
    if (act === "up" || act === "down") { host.change("edit_question", { n, to: act === "up" ? n - 1 : n + 1 }); return; }
    host.startEdit(root.querySelector(`[data-edit="question.${n}.${act}"]`));
  }

  // ------------------------------------------------------------ how it is calculated
  // Per step of the pipeline: what the maker says about it, what it does, and its figures in the last run.
  function calcSteps() {
    const notes = St.notesOf(S.model), tables = figures().tables();
    return S.model.pipeline.steps.map((s) => {
      const t = tables ? Object.entries(tables).find(([k]) => k.startsWith(`${s.id}.`)) : null, p = Object.entries(s.params ?? {}).filter(([k, v]) => k !== "title" && k !== "table" && v !== null && v !== "" && !(Array.isArray(v) && !v.length));
      return { step: s.id, title: host.stepLabel(s), note: notes[s.id] ?? null, does: host.does(s), reads: [...new Set(Object.values(s.inputs ?? {}).map((r) => String(r).split(".")[0]))],
        settings: Object.fromEntries(p), result: t ? { columns: t[1].schema.map((f) => f.name), rows: t[1].rows, num_rows: t[1].num_rows } : null };
    });
  }
  const said = (v) => (typeof v === "object" ? JSON.stringify(v) : String(v));
  function openCalc(step = null, from = document.activeElement) {
    const steps = calcSteps(), by = Object.fromEntries(steps.map((x) => [x.step, x])), full = !reader();
    if (step && !by[step]) throw new Error(`no step “${step}” in the pipeline`);
    let d = $("calcdlg");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "calcdlg"; d.className = "chartzoom calcdlg"; d.setAttribute("aria-labelledby", "calc-title");
      document.body.appendChild(d);
      d.addEventListener("click", async (e) => {
        const b = e.target.closest("[data-calcsave]"), id = b?.dataset.calcsave;
        if (b) { await host.change("set_calculation_note", { step: id, text: d.querySelector(`[data-calcnote="${CSS.escape(id)}"]`).value }); openCalc(id, d.from); }
      });
      d.addEventListener("click", (e) => { const f = e.target.closest("[data-calcformula]"); if (f) { d.close(); host.change("show_formula", { step: f.dataset.calcformula }); } });
      d.addEventListener("click", (e) => { if (e.target === d || e.target.closest(".czx")) d.close(); const g = e.target.closest("[data-calcgo]"); if (g) { const x = d.querySelector(`[data-calc="${CSS.escape(g.dataset.calcgo)}"]`); if (x) { x.open = true; x.querySelector("summary").focus(); x.scrollIntoView({ block: "nearest" }); } } });
      d.addEventListener("close", () => d.from?.isConnected && d.from.focus());
    }
    d.from = from;
    const card = (x) => `<details class="calcstep${x.note ? " noted" : ""}" data-calc="${esc(x.step)}"${x.step === step ? " open" : ""}><summary><b>${esc(x.title)}</b>${x.note ? `<span class="calcnote">${St.fillHTML(x.note, figures(), host.md)}</span>` : `<span class="small muted">${esc(x.does)}</span>`}</summary>
      <div class="calcbody small">${x.note ? `<p class="muted">${esc(x.does)}</p>` : ""}<p>${x.reads.length ? `Reads: ${x.reads.map((r) => `<button class="lnk" data-calcgo="${esc(r)}">${esc(by[r]?.title ?? r)}</button>`).join(", ")}` : "A source: it reads no other step."}</p>
      ${Object.keys(x.settings).length ? `<dl>${Object.entries(x.settings).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(said(v).slice(0, 400))}</dd>`).join("")}</dl>` : ""}
      ${host.formulas(x.step) ? `<p><button class="lnk" data-calcformula="${esc(x.step)}">See the formulas, with the figures filled in</button></p>` : ""}
      ${x.result ? `${host.table({ columns: x.result.columns, rows: x.result.rows }, 8)}<p class="muted">${x.result.num_rows > 8 ? `The first 8 of ${x.result.num_rows} rows of the last run.` : "The outcome of the last run."}</p>` : `<p class="muted">No figures yet: they appear when the model has run.</p>`}
      ${full ? `<label>Explanation for the reader<textarea rows="2" data-calcnote="${esc(x.step)}">${esc(x.note ?? "")}</textarea></label><button data-calcsave="${esc(x.step)}">Save explanation</button>` : ""}</div></details>`;
    d.innerHTML = `<div class="czh"><h2 id="calc-title">How is this calculated?</h2><button class="czx" aria-label="Close (Esc)" title="Close (Esc)">✕</button></div>
      <div class="czb"><p>${steps.length} steps, from the data to the outcome. Open a step to see what it reads and the figures of the last run.${full ? " You can explain a step in your own words; that is all that can be changed here." : ""}</p>
      <div class="calcflow">${host.rows(S.model.pipeline.steps).map((row) => `<div class="calcrow">${row.map((id) => card(by[id])).join("")}</div>`).join(`<div class="calcarrow" aria-hidden="true">↓</div>`)}</div></div>`;
    if (!d.open) d.showModal();
    (step ? d.querySelector(`[data-calc="${CSS.escape(step)}"] summary`) : d.querySelector(".czx")).focus();
    return { opened: true, steps: steps.length, ...(step ? { step } : {}) };
  }
  function readCalc({ step, offset = 0, limit = 8 } = {}) {
    const steps = calcSteps(), one = (x, n) => ({ step: x.step, title: x.title, ...(x.note ? { explanation: St.fillText(x.note, figures()) } : {}), does: x.does, reads: x.reads, settings: x.settings, ...(x.result ? { columns: x.result.columns, num_rows: x.result.num_rows, first_rows: x.result.rows.slice(0, n) } : { result: "none: the model has not run yet" }) });
    if (step) { const x = steps.find((y) => y.step === step); if (!x) throw new Error(`no step “${step}” in the pipeline`); return one(x, 20); }
    return { steps: steps.length, calculation: steps.slice(offset, offset + limit).map((x) => { const { settings, first_rows, columns, ...r } = one(x, 0); return r; }), ...(offset + limit < steps.length ? { more_from_offset: offset + limit } : {}) };
  }
  const toolsHTML = (b, count) => `<div class="sttools" role="group" aria-label="Block ${b.n}">${b.type === "text" ? `<button data-st="edit" title="Change this text">✎ Edit</button>` : b.type !== "chart" ? `<span class="muted">${{ questions: "Questions", sliders: "Sliders", map: "Map", water: "Water film" }[b.type] ?? "How is this calculated?"}</span>${b.type === "map" ? map.form(b) : b.type === "water" ? water.form(b) : ""}` : `<label class="small"><input type="checkbox" data-st="scenarios"${b.scenarios ? " checked" : ""}> next to the scenarios</label><label class="small"><input type="checkbox" data-st="hide_when_empty"${b.hide_when_empty ? " checked" : ""}> hide without figures</label>`}<button data-st="up" title="Move up" aria-label="Move block ${b.n} up"${b.n === 1 ? " disabled" : ""}>↑</button><button data-st="down" title="Move down" aria-label="Move block ${b.n} down"${b.n === count ? " disabled" : ""}>↓</button><button data-st="delete" title="Remove this block from the story" aria-label="Remove block ${b.n}">🗑</button></div>`;
  function html() {
    const full = !reader(), run = shownRun(), ctx = figures(), blocks = St.storyBlocks(S.model), count = S.model.notebook.story.length;
    const pictures = S.model.pipeline.steps.filter((s) => St.PICTURES.includes(s.module));
    const busy = S.running || (S.auto && !failed()); // S.auto: about to start, as it opened
    const ready = !!run?.cell && !(run.saved && busy);
    const still = host.embed.options?.run === "off"; // on a website that shows it without calculating
    const said = !run?.saved || busy ? "" : `<div class="strun" role="note"><span>These figures come from the run of ${esc(run.cell.at)} that is saved with this model.</span>${still ? "" : `<button data-strun>▶ Run again</button>`}</div>`;
    const chartsHere = blocks.some((b) => b.hide_when_empty), mapAt = blocks.find((b) => b.type === "map")?.n ?? blocks.at(-1)?.n;
    return `${dash.barHTML()}${said || ready || still ? said : `<div class="strun" role="note"><span>${busy ? "Calculating… You can read on; the figures appear by themselves." : failed() ? `The calculation did not finish: ${esc(failed())}` : "The figures and charts appear when the model has run."}</span><button class="primary" data-strun${busy ? " disabled" : ""}>▶ Show the figures</button></div>`}
      ${time.html(full)}
      ${blocks.map((b) => `<section class="stblock st-${b.type}${dashClass(b)}" data-block="${b.n}">${full ? toolsHTML(b, count) : ""}${b.type === "text" ? `<div class="sttext${full ? " ed multi" : ""}"${full ? ` data-edit="story.${b.n}.text" data-multi="1" data-label="this text" tabindex="0" role="group" aria-label="Text ${b.n}; press Enter to change it"` : ""}>${blockHTML(b, ctx, run)}</div>` : blockHTML(b, ctx, run)}</section>${chartsHere && b.n === mapAt ? `<p class="stgone small muted" data-stgone aria-live="polite"></p>` : ""}`).join("")}
      ${full ? `<div class="stadd"><button data-stadd="text">＋ Text</button>${["sliders", "questions", "calculation", ...(map.possible() ? ["map"] : []), ...(water.possible() ? ["water"] : [])].filter((t) => !blocks.some((b) => b.type === t)).map((t) => `<button data-stadd="${t}">＋ ${{ questions: "Questions", sliders: "Sliders", map: "Map", water: "Water film" }[t] ?? "How is this calculated?"}</button>`).join("")}${pictures.length ? `<label class="small">Chart <select data-stpick>${pictures.map((s) => `<option value="${esc(s.id)}">${esc(host.stepLabel(s))}</option>`).join("")}</select></label><button data-stadd="chart">＋ Chart</button>` : ""}${time.bar() ? "" : time.form()}<span class="small muted">A figure in a text: <span class="mono">{{step.column | year = 2050 | decimals 1 | unit %}}</span></span></div>` : ""}`;
  }
  function wire(root) {
    if (!root.dataset.wired) { root.dataset.wired = "1"; choices.wire(root); time.wire(root); }
    root.onclick = (e) => {
      if (e.target.closest("[data-strun]")) { host.run(); draw(root); return; }
      if (e.target.closest("[data-stcalc]")) { openCalc(null, e.target.closest("[data-stcalc]")); return; }
      const q = e.target.closest("[data-stq]");
      if (q) { questionAction(root, q.dataset.stq, Number(q.dataset.stqn)); return; }
      const add = e.target.closest("[data-stadd]");
      if (add) { host.change("add_story_block", add.dataset.stadd === "chart" ? { step: root.querySelector("[data-stpick]").value } : add.dataset.stadd === "text" ? { text: "New text" } : { type: add.dataset.stadd }); return; }
      const b = e.target.closest("button[data-st]"), n = Number(e.target.closest("[data-block]")?.dataset.block);
      if (!b) return;
      if (b.dataset.st === "edit") host.startEdit(root.querySelector(`[data-edit="story.${n}.text"]`));
      if (b.dataset.st === "delete") host.change("delete_story_block", { n });
      if (b.dataset.st === "up") host.change("edit_story_block", { n, to: n - 1 });
      if (b.dataset.st === "down") host.change("edit_story_block", { n, to: n + 1 });
    };
    root.onchange = (e) => { const k = e.target.dataset.st; if (["scenarios", "hide_when_empty"].includes(k)) host.change("edit_story_block", { n: Number(e.target.closest("[data-block]").dataset.block), [k]: e.target.checked }); };
  }
  function draw(root = $("story")) {
    if (!root) return;
    root.innerHTML = html(); wire(root); choices.place(root); time.refresh(root);
    root.classList.toggle("withmap", map.on()); map.place(root); root.classList.toggle("withwater", water.on()); water.place(root); hideEmpty(root, shownRun());
    root.querySelectorAll(".stq").forEach((d) => { d.ontoggle = () => { if (d.open) openQ.add(Number(d.dataset.q)); else openQ.delete(Number(d.dataset.q)); }; });
    queueMicrotask(calcAlone);
    choices.follow();
  }

  // ------------------------------------------------------------ the card on the Model page
  function cardHTML() {
    const v = St.viewOf(S.model), n = St.storyBlocks(S.model).length, no = St.calcRefusal(S.model, () => true);
    return `<div class="card" id="viewcard"><h4>For the reader</h4><p class="small">${n ? `The notebook is a story of ${n} block(s). <a href="#output">Open it</a>` : `The notebook can read as a story: texts with the figures of the run, and charts between them. <button id="m-story">Start a story</button>`}</p>
      <p class="small"><label><input type="checkbox" data-view="open"${v.open ? " checked" : ""}> Open this model in the notebook</label></p>
      <p class="small"><label><input type="checkbox" data-view="calculate"${v.calculate && !no ? " checked" : ""}${no ? ` disabled aria-describedby="view-calc-why"` : ""}> Calculate when the story opens</label>${no ? `<br><span class="muted" id="view-calc-why">Not for this model: ${esc(no)}.</span>` : ""}</p>
      ${dash.cardHTML()}
      <fieldset class="small viewhide"><legend>Leave out for a reader</legend>${St.HIDEABLE.map((h) => `<label><input type="checkbox" data-view="${h}"${v.hide.includes(h) ? " checked" : ""}> ${esc({ pipeline: "The pipeline", assistant: "The assistant", run: "Running" }[h])}</label>`).join(" ")}</fieldset>
      <p class="small muted">This is how the model looks, not protection: anyone can choose Full view at the top.</p></div>`;
  }
  function wireCard(root) {
    const box = root.querySelector("#viewcard");
    if (!box) return;
    box.onchange = () => host.change("set_notebook_view", { open: box.querySelector("[data-view=open]").checked, ...(St.calcRefusal(S.model, () => true) ? {} : { calculate: box.querySelector("[data-view=calculate]").checked }), refresh: box.querySelector("[data-view=refresh]").value, dashboard: box.querySelector("[data-view=dashboard]").checked, ask: box.querySelector("[data-view=ask]").checked, hide: St.HIDEABLE.filter((h) => box.querySelector(`[data-view=${h}]`).checked) });
    box.querySelector("#m-story")?.addEventListener("click", async () => { await host.change("add_story_block", { text: `# ${S.model.title}\n\n${S.model.description ?? "Write your story here."}` }); showView("full"); location.hash = "#output"; });
  }

  // ------------------------------------------------------------ exports
  // The story for a file: [{md, html}] in order; pictures as the page draws them.
  async function forExport() {
    if (!St.hasStory(S.model)) return null;
    const ctx = figures(), run = shownRun(), out = [];
    for (const b of St.storyBlocks(S.model)) {
      if (b.type === "text") out.push({ md: St.fillText(b.text, ctx), html: St.fillHTML(b.text, ctx, host.md) });
      if (b.type === "questions") for (const q of St.questionsOf(S.model)) out.push({ md: `### ${q.question}\n\n${St.fillText(q.answer, ctx)}`, html: `<h3>${esc(q.question)}</h3>${St.fillHTML(q.answer, ctx, host.md)}` });
      if (b.type === "sliders") {
        const list = choices.lines().map((s) => ({ ...s, md: St.fillText(s.note, ctx), html: St.fillHTML(s.note, ctx, host.md) })), res = typeof b.text === "string" ? b.text : "";
        if (list.length) out.push({ md: `${list.map((s) => `- **${s.label}**: ${s.value}${s.md ? `. ${s.md}` : ""}`).join("\n")}${res ? `\n\n${St.fillText(res, ctx)}` : ""}`, html: `<ul>${list.map((s) => `<li><b>${esc(s.label)}</b>: ${esc(s.value)} ${s.html}</li>`).join("")}</ul>${res ? St.fillHTML(res, ctx, host.md) : ""}` });
      }
      if (b.type === "calculation") {
        const steps = calcSteps();
        out.push({ md: `## How is this calculated?\n\n${steps.map((x) => `- **${x.title}**: ${x.note ? St.fillText(x.note, ctx).replace(/\n+/g, " ") : x.does}`).join("\n")}`,
          html: `<h2>How is this calculated?</h2><ol>${steps.map((x) => `<li><b>${esc(x.title)}</b> ${x.note ? St.fillHTML(x.note, ctx, host.md) : esc(x.does)}</li>`).join("")}</ol>` });
      }
      if (b.type === "map") { const m = await map.forFile(); if (m) out.push(m); }
      if (b.type === "water") { const w = water.forFile(); if (w) out.push(w); }
      if (b.type === "chart" && b.hide_when_empty && run?.cell?.charts?.some((x) => x.step === b.step && emptyChart(x))) continue;
      if (b.type === "chart") out.push(run?.cell ? { chart: b.step, cell: run.cell, scenarios: !!b.scenarios, pictures: await host.pictures(run.cell, b) } : { md: `*${stepName(b.step)}: no result yet.*`, html: `<p class="m">${esc(stepName(b.step))}: no result yet.</p>` });
    }
    return out;
  }

  // ------------------------------------------------------------ tools (AI-first)
  function read({ n, offset = 0, limit = 8 } = {}) {
    const ctx = figures(), blocks = St.storyBlocks(S.model), v = St.viewOf(S.model);
    const one = (b, max) => (b.type === "text" ? { n: b.n, type: "text", text: ((t) => (t.length > max ? `${t.slice(0, max - 1)}…` : t))(St.fillText(b.text, ctx)), ...(St.missingIn(b.text, ctx).length ? { missing: St.missingIn(b.text, ctx).map((x) => `${x.raw}: ${x.why}`) } : {}) } : b.type === "map" ? { ...b, layers: b.layers?.map((l) => l.data), markers: b.markers?.map((m) => m.kind), more: "read_map" } : b.type === "water" ? { ...b, more: "read_water" } : { ...b, title: stepName(b.step) });
    const view = { opens_in_notebook: v.open, ...(v.refresh ? { refreshes_every_minutes: v.refresh } : {}), ...(v.dashboard ? { opens_as_dashboard: true } : {}), calculates_when_it_opens: v.calculate && !St.calcRefusal(S.model, host.allows), ...(St.calcRefusal(S.model, host.allows) ? { cannot_calculate_by_itself: St.calcRefusal(S.model, host.allows) } : {}), hidden_for_a_reader: v.hide, now: dash.on() ? "dashboard" : reader() ? "reader view" : "full view" };
    if (n != null) { const b = blocks.find((x) => x.n === Number(n)); if (!b) throw new Error(`no story block ${n}`); return { ...one(b, 4000), ...(b.type === "text" ? { as_written: b.text } : {}) }; }
    if (!blocks.length) return { ...view, text: "This notebook has no story; add_story_block starts one." };
    return { ...view, blocks: blocks.length, story: blocks.slice(offset, offset + limit).map((b) => one(b, 160)), ...(offset + limit < blocks.length ? { more_from_offset: offset + limit } : {}) };
  }
  const handlers = {
    ...choices.handlers, ...time.handlers, ...map.handlers, ...water.handlers, ...dash.handlers,
    read_story: read,
    add_story_block: (p = {}) => host.changed(St.addStoryBlock(S.model, p)),
    edit_story_block: ({ n, ...p } = {}) => host.changed(St.editStoryBlock(S.model, n, p)),
    delete_story_block: ({ n } = {}) => host.changed(St.deleteStoryBlock(S.model, n)),
    set_notebook_view: (p = {}) => {
      const made = p.dashboard && p.dashboard !== "false" ? St.startDashboard(S.model) : 0;
      return host.changed({ ...St.setView(S.model, { ...p, ...(p.dashboard !== undefined ? { dashboard: p.dashboard !== "false" && !!p.dashboard } : {}) }), ...(made ? { text: `The model had no story; it now has one with ${made} chart(s).` } : {}) });
    },
    read_questions: ({ n } = {}) => {
      const list = St.questionsOf(S.model), ctx = figures(), one = (q) => ({ n: q.n, question: q.question, answer: St.fillText(q.answer, ctx) });
      if (n == null) return list.length ? { questions: list.map(one) } : { questions: [], text: "The maker wrote no questions; add_question adds one." };
      const q = list.find((x) => x.n === Number(n)); if (!q) throw new Error(`no question ${n}`); return { ...one(q), as_written: q.answer };
    },
    add_question: (p = {}) => { const r = St.addQuestion(S.model, p); if (!St.storyBlocks(S.model).some((b) => b.type === "questions") && St.hasStory(S.model)) St.addStoryBlock(S.model, { type: "questions" }); return host.changed(r); },
    edit_question: ({ n, ...p } = {}) => host.changed(St.editQuestion(S.model, n, p)),
    delete_question: ({ n } = {}) => host.changed(St.deleteQuestion(S.model, n)),
    read_calculation: readCalc,
    show_calculation: ({ step = null } = {}) => openCalc(step),
    set_calculation_note: ({ step, text } = {}) => host.changed(St.setNote(S.model, step, text)),
    show_view: ({ view = "reader" } = {}) => showView(view),
  };
  // A question the maker answered, typed or clicked: its answer with the figures of now, or null.
  const answer = (q) => { const f = S.model && St.findQuestion(S.model, q); return f && { text: St.fillText(f.answer, figures()), notes: [`Written by the maker of this model.${St.missingIn(f.answer, figures()).length ? " … stands for a figure that appears when the model has run." : ""}`] }; };
  // The tables with the choices of the reader (sliders), for a map or a board next to them; null when there are none.
  const choiceTables = () => (S.model && choices.active() ? choices.tables() : null);
  return { refusal: dash.refusal, startDashboard: () => St.startDashboard(S.model), ran: dash.ran, calculated: dash.calculated, refreshBar: dash.barHTML, refreshMinutes: dash.minutes, answer, chosen: time.chosen, choiceTables, followMap: () => map.follow(), mapArea: () => (map.on() ? map.areaOfFigures() : null), calcAlone, showView, dashOn: dash.on, opensAsDashboard: dash.wanted, hidesAssistant, ranHere, questions: () => (S.model ? St.questionsOf(S.model) : []), applyView, reader, opened, startPage, has: () => !!S.model && St.hasStory(S.model), draw, fill, figures, shownRun, cardHTML, wireCard, forExport, handlers, scenarioFigures: (name, tables) => St.scenarioFigures(S.model, name, tables) };
}
