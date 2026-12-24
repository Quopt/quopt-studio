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

export function createStoryUI(host) {
  const { esc, S, $ } = host;
  const fullKey = () => `qs.fullview.${S.model?.id}`;

  // ------------------------------------------------------------ the reader view
  // The reader view is presentation, not protection: everyone can switch to the full view.
  const special = () => !!S.model && (St.hasStory(S.model) || St.viewOf(S.model).hide.length > 0);
  const reader = () => { if (!special()) return false; try { return localStorage.getItem(fullKey()) !== "1"; } catch { return true; } };
  function applyView() {
    const on = reader(), hide = S.model ? St.viewOf(S.model).hide : [];
    document.body.classList.toggle("reader", on);
    for (const h of St.HIDEABLE) document.body.classList.toggle(`hide-${h}`, on && hide.includes(h));
    const b = $("btn-view");
    b.hidden = !special();
    b.textContent = on ? "Full view" : "Reader view";
    b.title = on ? "Show everything, also to change the model" : "Show the model as a reader sees it";
  }
  function showView(view) {
    if (!["reader", "full"].includes(view)) throw new Error("view is reader or full");
    if (!special()) return { view: "full", text: "This model has no reader view: it has no story and hides nothing." };
    try { if (view === "full") localStorage.setItem(fullKey(), "1"); else localStorage.removeItem(fullKey()); } catch { /* private mode */ }
    applyView();
    host.render();
    host.announce(view === "full" ? "Full view: everything shows, and you can change the story." : "Reader view.");
    return { view };
  }
  $("btn-view").onclick = () => showView(reader() ? "full" : "reader");
  // A model file that is opened again starts in the reader view.
  const opened = () => { try { localStorage.removeItem(fullKey()); } catch { /* */ } };
  const startPage = () => (S.model && St.viewOf(S.model).open ? "#output" : "#home");

  // ------------------------------------------------------------ the figures
  // The run on show: the last result of the model pipeline and its notebook cell, which holds
  // the charts and the scenarios. After a change of the model there is none, until the next run.
  function shownRun() {
    const res = S.results.model;
    if (!res?.tables) return null;
    const print = res.fingerprint ?? res.report?.fingerprint ?? "";
    return { res, cell: S.cells.find((c) => c.kind === "run" && c.pipeline === "model" && !c.errors && !c.question && c.fingerprint === print) ?? null };
  }
  function figures() {
    const run = shownRun();
    return { tables: (scenario) => (!run ? null : !scenario || scenario === "base" ? run.res.tables : run.cell?.scenarios?.find((s) => s.name === scenario && !s.errors)?.figures ?? null) };
  }
  const fill = (text) => St.fillText(text, figures());

  // ------------------------------------------------------------ the page
  const stepName = (id) => { const s = S.model.pipeline.steps.find((x) => x.id === id); return s ? host.stepLabel(s) : id; };
  function blockHTML(b, ctx, run) {
    if (b.type === "text") return St.fillHTML(b.text, ctx, host.md);
    if (b.type === "chart") return (run?.cell && host.chartHTML(run.cell, b)) || `<div class="stempty small muted">${esc(stepName(b.step))}: the chart appears after a run.</div>`;
    return "";
  }
  const toolsHTML = (b, count) => `<div class="sttools" role="group" aria-label="Block ${b.n}">${b.type === "text" ? `<button data-st="edit" title="Change this text">✎ Edit</button>` : `<label class="small"><input type="checkbox" data-st="scenarios"${b.scenarios ? " checked" : ""}> next to the scenarios</label>`}<button data-st="up" title="Move up" aria-label="Move block ${b.n} up"${b.n === 1 ? " disabled" : ""}>↑</button><button data-st="down" title="Move down" aria-label="Move block ${b.n} down"${b.n === count ? " disabled" : ""}>↓</button><button data-st="delete" title="Remove this block from the story" aria-label="Remove block ${b.n}">🗑</button></div>`;
  function html() {
    const full = !reader(), run = shownRun(), ctx = figures(), blocks = St.storyBlocks(S.model), count = S.model.notebook.story.length;
    const pictures = S.model.pipeline.steps.filter((s) => St.PICTURES.includes(s.module));
    const ready = !!run?.cell;
    return `${ready ? "" : `<div class="strun" role="note"><span>${S.running ? "Calculating…" : "The figures and charts appear when the model has run."}</span><button class="primary" data-strun${S.running ? " disabled" : ""}>▶ Show the figures</button></div>`}
      ${blocks.map((b) => `<section class="stblock st-${b.type}" data-block="${b.n}">${full ? toolsHTML(b, count) : ""}${b.type === "text" ? `<div class="sttext${full ? " ed multi" : ""}"${full ? ` data-edit="story.${b.n}.text" data-multi="1" data-label="this text" tabindex="0" role="group" aria-label="Text ${b.n}; press Enter to change it"` : ""}>${blockHTML(b, ctx, run)}</div>` : blockHTML(b, ctx, run)}</section>`).join("")}
      ${full ? `<div class="stadd"><button data-stadd="text">＋ Text</button>${pictures.length ? `<label class="small">Chart <select data-stpick>${pictures.map((s) => `<option value="${esc(s.id)}">${esc(host.stepLabel(s))}</option>`).join("")}</select></label><button data-stadd="chart">＋ Chart</button>` : ""}<span class="small muted">A figure in a text: <span class="mono">{{step.column | year = 2050 | decimals 1 | unit %}}</span></span></div>` : ""}`;
  }
  function wire(root) {
    root.onclick = (e) => {
      if (e.target.closest("[data-strun]")) { host.run(); draw(root); return; }
      const add = e.target.closest("[data-stadd]");
      if (add) { host.change("add_story_block", add.dataset.stadd === "chart" ? { step: root.querySelector("[data-stpick]").value } : { text: "New text" }); return; }
      const b = e.target.closest("button[data-st]"), n = Number(e.target.closest("[data-block]")?.dataset.block);
      if (!b) return;
      if (b.dataset.st === "edit") host.startEdit(root.querySelector(`[data-edit="story.${n}.text"]`));
      if (b.dataset.st === "delete") host.change("delete_story_block", { n });
      if (b.dataset.st === "up") host.change("edit_story_block", { n, to: n - 1 });
      if (b.dataset.st === "down") host.change("edit_story_block", { n, to: n + 1 });
    };
    root.onchange = (e) => { if (e.target.dataset.st === "scenarios") host.change("edit_story_block", { n: Number(e.target.closest("[data-block]").dataset.block), scenarios: e.target.checked }); };
  }
  function draw(root = $("story")) { if (!root) return; root.innerHTML = html(); wire(root); }

  // ------------------------------------------------------------ the card on the Model page
  function cardHTML() {
    const v = St.viewOf(S.model), n = St.storyBlocks(S.model).length;
    return `<div class="card" id="viewcard"><h4>For the reader</h4><p class="small">${n ? `The notebook is a story of ${n} block(s). <a href="#output">Open it</a>` : `The notebook can read as a story: texts with the figures of the run, and charts between them. <button id="m-story">Start a story</button>`}</p>
      <p class="small"><label><input type="checkbox" data-view="open"${v.open ? " checked" : ""}> Open this model in the notebook</label></p>
      <fieldset class="small viewhide"><legend>Leave out for a reader</legend>${St.HIDEABLE.map((h) => `<label><input type="checkbox" data-view="${h}"${v.hide.includes(h) ? " checked" : ""}> ${esc({ pipeline: "The pipeline", assistant: "The assistant", run: "Running" }[h])}</label>`).join(" ")}</fieldset>
      <p class="small muted">This is how the model looks, not protection: anyone can choose Full view at the top.</p></div>`;
  }
  function wireCard(root) {
    const box = root.querySelector("#viewcard");
    if (!box) return;
    box.onchange = () => host.change("set_notebook_view", { open: box.querySelector("[data-view=open]").checked, hide: St.HIDEABLE.filter((h) => box.querySelector(`[data-view=${h}]`).checked) });
    box.querySelector("#m-story")?.addEventListener("click", async () => { await host.change("add_story_block", { text: `# ${S.model.title}\n\n${S.model.description ?? "Write your story here."}` }); showView("full"); location.hash = "#output"; });
  }

  // ------------------------------------------------------------ exports
  // The story for a file: [{md, html}] in order; pictures as the page draws them.
  async function forExport() {
    if (!St.hasStory(S.model)) return null;
    const ctx = figures(), run = shownRun(), out = [];
    for (const b of St.storyBlocks(S.model)) {
      if (b.type === "text") out.push({ md: St.fillText(b.text, ctx), html: St.fillHTML(b.text, ctx, host.md) });
      if (b.type === "chart") out.push(run?.cell ? { chart: b.step, cell: run.cell, scenarios: !!b.scenarios, pictures: await host.pictures(run.cell, b) } : { md: `*${stepName(b.step)}: no result yet.*`, html: `<p class="m">${esc(stepName(b.step))}: no result yet.</p>` });
    }
    return out;
  }

  // ------------------------------------------------------------ tools (AI-first)
  function read({ n, offset = 0, limit = 8 } = {}) {
    const ctx = figures(), blocks = St.storyBlocks(S.model), v = St.viewOf(S.model);
    const one = (b, max) => (b.type === "text" ? { n: b.n, type: "text", text: ((t) => (t.length > max ? `${t.slice(0, max - 1)}…` : t))(St.fillText(b.text, ctx)), ...(St.missingIn(b.text, ctx).length ? { missing: St.missingIn(b.text, ctx).map((x) => `${x.raw}: ${x.why}`) } : {}) } : { ...b, title: stepName(b.step) });
    const view = { opens_in_notebook: v.open, hidden_for_a_reader: v.hide, now: reader() ? "reader view" : "full view" };
    if (n != null) { const b = blocks.find((x) => x.n === Number(n)); if (!b) throw new Error(`no story block ${n}`); return { ...one(b, 4000), ...(b.type === "text" ? { as_written: b.text } : {}) }; }
    if (!blocks.length) return { ...view, text: "This notebook has no story; add_story_block starts one." };
    return { ...view, blocks: blocks.length, story: blocks.slice(offset, offset + limit).map((b) => one(b, 160)), ...(offset + limit < blocks.length ? { more_from_offset: offset + limit } : {}) };
  }
  const handlers = {
    read_story: read,
    add_story_block: (p = {}) => host.changed(St.addStoryBlock(S.model, p)),
    edit_story_block: ({ n, ...p } = {}) => host.changed(St.editStoryBlock(S.model, n, p)),
    delete_story_block: ({ n } = {}) => host.changed(St.deleteStoryBlock(S.model, n)),
    set_notebook_view: (p = {}) => host.changed({ ...St.setView(S.model, p) }),
    show_view: ({ view = "reader" } = {}) => showView(view),
  };
  return { applyView, reader, opened, startPage, has: () => !!S.model && St.hasStory(S.model), draw, fill, figures, shownRun, cardHTML, wireCard, forExport, handlers, scenarioFigures: (name, tables) => St.scenarioFigures(S.model, name, tables) };
}
