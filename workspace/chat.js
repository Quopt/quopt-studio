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

// The conversation with the assistant (owner, 2026-12-29): a list under the command bar with every question and
// its answer, next to the notebook. When the assistant asks something back, that stands only here, as a card with
// a button per choice; the notebook gets the real answer, with the question as it was first asked.
// Kept per model in this browser, not in the .qs file. The tools read_conversation and clear_conversation read
// and empty it (ADR-0027).
import { chosen } from "./calc-order.js";

export const KEEP = 200; // questions kept per model; the browser's storage is shared with the notebooks
const LONG = 1500, PAGE = 30;

// What the assistant asks back in a finished cell, or null. kind: "calc" and "name" have choices that the app
// understands itself; "agent" is a question of the language model; "own": the person asks something new.
export function backOf(c) {
  if (c?.nameAsk) return { kind: "name", choices: c.nameAsk.choices ?? [] };
  if (c?.calcAsk) return { kind: "calc", choices: c.calcAsk.choices ?? [] };
  if (c?.answer?.asked) return { kind: "agent", choices: c.answer.asked.options ?? [] };
  return c?.asksBack ? { kind: "own", choices: [] } : null;
}
// The words of an answer: no charts and tables, those stand in the notebook. With choices, their numbered lines go: they are buttons.
export function wordsOf(c, choices = []) {
  let t = [c.lead, c.answer?.before, c.answer?.after, c.answer?.before ? "" : c.text, ...(c.errors ?? [])].filter(Boolean).join("\n\n");
  if (choices.length) t = t.split("\n").filter((l) => !choices.some((x, i) => l.trim() === `${i + 1}. ${x}`)).join("\n");
  t = t.replace(/\n{3,}/g, "\n\n").trim();
  return t.length > LONG ? `${t.slice(0, LONG).replace(/\s+\S*$/, "")} …` : t;
}
// The question back that still waits for its answer: only the last one of the list.
export function waiting(list) {
  const t = list.at(-1)?.turns?.at(-1);
  return t && !t.said && t.kind !== "own" ? t : null;
}
// Is this text the answer to the question back? {i, said}: which choice (-1: in own words); null: a question of its own.
export function replyTo(turn, text) {
  if (!turn) return null;
  const i = turn.choices.length ? chosen(text, turn.choices) : -1;
  if (i >= 0) return { i, said: turn.choices[i] };
  return turn.kind === "agent" && !/\?\s*$/.test(text) && text.trim().split(/\s+/).length <= 8 ? { i: -1, said: text.trim() } : null;
}
// What the app asks when the person answers a question back in own words: the first question with these words in it.
export function inOwnWords(turn, cell, text) {
  if (turn.kind === "name" && cell?.nameAsk) return cell.nameAsk.q.replace(cell.nameAsk.said, () => text);
  if (turn.kind === "calc" && cell?.calcAsk) return `${cell.calcAsk.q} (${text})`;
  return text;
}

export function createChat({ S, esc, ask, goCell, log }) {
  const el = (id) => document.getElementById(id), key = () => `qs.chat.${S.model?.id}`;
  let live = new Map(), shown = PAGE, html = "", trash = null; // live: entry -> its cell, while the assistant works on it
  S.chat = []; S.backs = []; // backs: the cells of questions back, which are not in the notebook
  const save = () => { try { localStorage.setItem(key(), JSON.stringify({ list: S.chat.slice(-KEEP), backs: S.backs.slice(-5) })); } catch { /* private mode, or no room */ } };

  // fresh: the notebook starts again, so its cell numbers no longer belong to these answers.
  function load(fresh) {
    let x = null;
    try { x = JSON.parse(localStorage.getItem(key()) ?? "null"); } catch { /* */ }
    S.chat = Array.isArray(x?.list) ? x.list : []; S.backs = !fresh && Array.isArray(x?.backs) ? x.backs : [];
    if (fresh) for (const e of S.chat) { delete e.cell; const t = e.turns?.at(-1); if (t && !t.said) t.gone = true; }
    live = new Map(); shown = PAGE; trash = null;
    render();
  }
  // A question starts: a new entry, or the next turn of the entry whose question back it answers.
  function begin(c, reply) {
    const last = S.chat.at(-1), turn = reply ? waiting(S.chat) : null;
    trash = null;
    if (turn) {
      turn.said = reply.said; c.question = last.q; c.said = reply.said;
      if (reply.i >= 0) c.pick = reply.i; // which choice, for the route that asked
      live.set(last, c);
    } else {
      const e = { at: c.at, q: c.question, ...(c.object?.label ? { about: c.object.label } : {}), turns: [] };
      S.chat.push(e); live.set(e, c);
      if (S.chat.length > KEEP) S.chat = S.chat.slice(-KEEP);
    }
    render();
  }
  // Every question that is done: its answer goes in the list; a question back leaves the notebook.
  function settle() {
    let asks = false, done = false;
    for (const [e, c] of live) {
      if (c.status) continue;
      live.delete(e); done = true; delete c.pick;
      const back = backOf(c), stays = !back || c.answer?.changed; // something was changed as well: that belongs in the notebook
      if (back) { e.turns.push({ kind: back.kind, choices: back.choices, text: wordsOf(c, back.choices) }); asks ||= back.kind !== "own"; }
      else { e.a = wordsOf(c) || "The answer is in the notebook."; if (c.answer?.bad?.length) e.warn = `Not in the result or the pipeline: ${c.answer.bad.join(", ")}. Treat these numbers as unreliable.`; }
      if (stays) { e.cell = c.n; if (back) S.backs = [...S.backs, c].slice(-5); }
      else { S.cells = S.cells.filter((x) => x !== c); S.backs = [...S.backs, c].slice(-5); }
    }
    if (!done) return;
    save(); render();
    if (asks) show();
  }
  const status = (c) => { for (const [e, x] of live) if (x === c) { const s = el("qa-panel")?.querySelector(`[data-qa="${S.chat.indexOf(e)}"] .qastatus`); if (s) s.textContent = c.status; } };

  const row = (k, name, body, cls = "") => `<div class="qarow ${cls}"><span class="qak" aria-hidden="true">${k}</span><div><span class="sr-only">${name}: </span>${body}</div></div>`;
  const paras = (t) => esc(t).split(/\n\n/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
  function card(t, open) {
    if (!open) return row("A", "The assistant asked", `<div class="qaback old">${paras(t.text)}</div>`) + (t.said ? row("Q", "Your answer", esc(t.said)) : "");
    const off = S.asking ? " disabled" : "";
    return row("A", "The assistant asks", `<div class="qaback" role="group" aria-label="The assistant asks">${paras(t.text)}
      ${t.choices.length ? `<div class="qachoices">${t.choices.map((x, i) => `<button data-qa-pick="${i}"${off}>${esc(x)}</button>`).join("")}</div>` : ""}
      <form class="qaown"><input aria-label="Your answer in your own words" placeholder="${t.choices.length ? "Or type your own answer" : "Type your answer"}" autocomplete="off"><button${off}>Answer</button></form></div>`);
  }
  function entry(e, i) {
    const c = live.get(e), open = waiting(S.chat);
    const inNotebook = e.cell && S.cells.some((x) => x.n === e.cell && x.kind === "ask");
    return `<li data-qa="${i}">${row("Q", "Question", `${e.about ? `<span class="muted small">${esc(e.about)}</span> ` : ""}${esc(e.q)} <span class="muted small">${esc(e.at)}</span>`, "qaq")}
      ${e.turns.map((t) => card(t, t === open && !t.gone && !c)).join("")}
      ${c ? row("A", "Answer", `<span class="spin"></span><span class="qastatus muted small">${esc(c.status)}</span>`) : e.a ? row("A", "Answer", `${paras(e.a)}${e.warn ? `<p class="small warn">⚠ ${esc(e.warn)}</p>` : ""}${inNotebook ? `<button class="qago small" data-qa-go="${e.cell}">▣ Show in the notebook</button>` : ""}`)
        : !e.turns.length ? row("A", "Answer", `<span class="muted small">Stopped before there was an answer.</span>`) : inNotebook ? `<button class="qago small" data-qa-go="${e.cell}">▣ Show in the notebook</button>` : ""}</li>`;
  }
  function render() {
    const p = el("qa-panel"), b = el("qa-btn");
    if (!p) return;
    const wait = waiting(S.chat), asks = !!wait && !wait.gone;
    b.classList.toggle("asks", asks && p.hidden);
    b.setAttribute("aria-label", asks && p.hidden ? "Questions and answers: the assistant asks you something" : "Questions and answers");
    if (p.hidden) return;
    const from = Math.max(0, S.chat.length - shown), list = S.chat.slice(from).map((e, k) => entry(e, from + k)).reverse();
    const now = `<div class="qahead"><b>Questions and answers</b><span class="small muted">of this model, kept in this browser</span>${trash ? `<button data-qa-undo>↶ Restore</button>` : S.chat.length && !live.size ? `<button data-qa-clear title="Empty this list; the notebook stays as it is">Clear</button>` : ""}<button data-qa-close aria-label="Close" title="Close (Esc)">×</button></div>
      ${list.length ? `<ol class="qalist" reversed>${list.join("")}</ol>` : `<p class="muted small qanone">No questions yet. Type one in the bar above.</p>`}${from ? `<button class="small" data-qa-more>Show older questions (${from})</button>` : ""}`;
    if (now === html) return; // what a person types in a card stays
    p.innerHTML = html = now;
  }
  function show() { const p = el("qa-panel"); if (!p) return; if (p.hidden) { p.hidden = false; html = ""; el("qa-btn").setAttribute("aria-expanded", "true"); } render(); p.scrollTop = 0; }
  function hide(focus = false) { const p = el("qa-panel"); if (!p || p.hidden) return; p.hidden = true; el("qa-btn").setAttribute("aria-expanded", "false"); render(); if (focus) el("qa-btn").focus(); }
  function clear() { const n = S.chat.length; if (!n || live.size) return 0; trash = { list: S.chat, backs: S.backs }; S.chat = []; S.backs = []; save(); render(); log("INFO", "assistant", `conversation emptied: ${n} question(s)`); return n; }
  function restore() { if (!trash) return 0; S.chat = trash.list; S.backs = trash.backs; trash = null; save(); render(); return S.chat.length; }
  function answer(i, text) {
    const t = waiting(S.chat);
    if (!t || t.gone || S.asking) return;
    if (i >= 0) return void ask(t.kind === "agent" ? t.choices[i] : String(i + 1), null, { i, said: t.choices[i] });
    if (text.trim()) { const r = replyTo(t, text) ?? { i: -1, said: text.trim() }; ask(r.i >= 0 && t.kind !== "agent" ? String(r.i + 1) : inOwnWords(t, S.backs.at(-1), text.trim()), null, r); }
  }
  function wire() {
    const p = el("qa-panel"), b = el("qa-btn");
    b.addEventListener("click", () => (p.hidden ? show() : hide()));
    p.addEventListener("click", (ev) => {
      const x = ev.target.closest("button");
      if (!x) return;
      const d = x.dataset;
      if (d.qaPick !== undefined) answer(Number(d.qaPick)), el("cmd").focus();
      else if (d.qaGo) { hide(); goCell(Number(d.qaGo)); }
      else if (d.qaClose !== undefined) hide(true);
      else if (d.qaClear !== undefined) clear();
      else if (d.qaUndo !== undefined) restore();
      else if (d.qaMore !== undefined) { shown += PAGE; render(); }
    });
    p.addEventListener("submit", (ev) => { ev.preventDefault(); const v = ev.target.querySelector("input").value; if (v.trim()) { answer(-1, v); el("cmd").focus(); } });
    p.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); hide(true); } });
    document.addEventListener("click", (ev) => { if (!p.hidden && ev.target.isConnected && !ev.target.closest("#cmdbar, #toast")) hide(); }, true);
  }
  wire();
  // The questions asked, newest first, with those the assistant asked back about.
  const cells = () => [...S.backs.filter((c) => !S.cells.includes(c)), ...S.cells.filter((c) => c.kind === "ask")].sort((a, b) => b.n - a.n);
  const nextN = () => Math.max(0, ...S.cells.map((c) => c.n ?? 0), ...S.backs.map((c) => c.n ?? 0), ...S.chat.map((e) => e.cell ?? 0)) + 1;
  // For the tool: newest first, in words.
  function read(offset = 0, limit = 10) {
    const all = [...S.chat].reverse(), some = all.slice(offset, offset + Math.min(30, limit));
    return { total: all.length, questions: some.map((e) => ({ at: e.at, question: e.q, ...(e.about ? { about: e.about } : {}),
      ...(e.turns.length ? { asked_back: e.turns.map((t) => `${t.text}${t.choices.length ? ` (${t.choices.join("; ")})` : ""} → ${t.said ?? "not answered"}`) } : {}),
      answer: e.warn ? "Not repeated: it has numbers that are in no result." : e.a ? e.a.slice(0, 300) : live.has(e) ? "being answered now" : null, ...(e.cell && S.cells.some((c) => c.n === e.cell) ? { cell: e.cell } : {}) })) };
  }
  return { load, begin, settle, status, render, show, hide, clear, restore, cells, nextN, read, reply: (q) => replyTo(waiting(S.chat), q) };
}
