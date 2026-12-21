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
// The assistant benchmark per size (ROADMAP A6b), run by a person in their own
// browser: workspace.html?bench=assistant (optionally &size=S). It loads the
// language model of one size once, then plays every scenario turn of
// test/assistant/*.json that applies to that size through the page's
// automation interface (window.QuoptStudio), with the same checks as the CI
// run (test/assistant/check.mjs), and scores them per category. The result is
// a JSON file to download; test/assistant/compare.mjs compares such files
// (per size, and an old router against a new one, ADR-0035). Only loaded when
// the page is opened with ?bench=assistant; nothing runs until Start is pressed.
import { check, turnApplies, summarize, CATEGORIES, SIZES } from "../../test/assistant/check.mjs";

const WORKSPACE = new URL("../../", import.meta.url);
const QS = () => window.QuoptStudio;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

async function scenarioFiles() {
  const idx = await (await fetch(new URL("test/assistant/index.json", WORKSPACE), { cache: "no-cache" })).json();
  return Promise.all(idx.files.map(async (f) => ({ file: f, spec: await (await fetch(new URL(`test/assistant/${f}`, WORKSPACE), { cache: "no-cache" })).json() })));
}

async function waitReady() {
  for (let i = 0; i < 300 && !QS()?.ready(); i++) await sleep(100);
  if (!QS()?.ready()) throw new Error("the page did not get ready");
}

export function start() {
  const q = new URLSearchParams(location.search);
  const box = el("section", "bench");
  box.setAttribute("aria-label", "Assistant benchmark");
  box.append(el("h2", null, "Assistant benchmark"));
  box.append(el("p", "small muted", "Plays the scenario turns of test/assistant for one assistant size with the real language model in this browser, and scores them per category. The model loads once (the first time it downloads); a full run takes a while. Keep this tab in front."));
  const row = el("div", "benchrow");
  const sel = el("select");
  sel.setAttribute("aria-label", "Size");
  for (const s of SIZES) sel.append(Object.assign(el("option", null, s), { value: s }));
  sel.value = SIZES.includes(q.get("size")) ? q.get("size") : "XS";
  const llmOnly = Object.assign(el("input"), { type: "checkbox", id: "bench-llm-only" });
  const offline = Object.assign(el("input"), { type: "checkbox", id: "bench-offline" });
  const lab = (input, text) => { const l = el("label", "small"); l.append(input, ` ${text}`); return l; };
  const go = el("button", "primary", "Start");
  const stop = el("button", null, "Stop");
  stop.disabled = true;
  const close = el("button", null, "Close");
  row.append(lab(sel, "size"), lab(llmOnly, "only turns that need the language model"), lab(offline, "skip turns that need the statistical offices"), go, stop, close);
  const status = el("p", "small benchstatus", "");
  status.setAttribute("role", "status");
  const table = el("table", "benchtable");
  const dl = el("div", "benchrow");
  box.append(row, status, table, dl);
  document.body.append(box);
  close.onclick = () => box.remove();
  let halt = false;
  stop.onclick = () => { halt = true; status.textContent = "Stopping after this turn…"; };

  go.onclick = async () => {
    halt = false; go.disabled = true; stop.disabled = false; dl.replaceChildren(); table.replaceChildren();
    const size = sel.value;
    const turns = [];
    const t0 = performance.now();
    let info = null, loadSeconds = null;
    try {
      await waitReady();
      info = await QS().info();
      if (!info.gpu?.ok) throw new Error(`No language model in this browser: ${info.gpu?.reason ?? "no WebGPU"}`);
      const files = await scenarioFiles();
      const todo = [];
      for (const { file, spec } of files) for (const turn of spec.scenarios) {
        const skip = turnApplies(turn, { llm: true, network: !offline.checked, size }) ?? (llmOnly.checked && !turn.needs_llm ? "not an LLM turn" : null);
        if (skip) turns.push({ file, model: spec.model, id: turn.id, category: turn.category, min_size: turn.min_size ?? "XS", needs_llm: !!turn.needs_llm, skipped: skip, why: [] });
        else todo.push({ file, spec, turn });
      }
      // Load the size once, before the first turn, so turn times are answer times.
      await QS().open(todo[0]?.spec.model ?? files[0].spec.model);
      await waitReady();
      QS().setSize(size);
      status.textContent = `Loading ${size}…`;
      const l0 = performance.now();
      info.model = await QS().load();
      loadSeconds = (performance.now() - l0) / 1000;
      let n = 0;
      for (const { file, spec, turn } of todo) {
        if (halt) break;
        n++;
        status.textContent = `${size} · turn ${n} of ${todo.length}: ${file} ${turn.id}`;
        const rec = { file, model: spec.model, id: turn.id, category: turn.category, min_size: turn.min_size ?? "XS", needs_llm: !!turn.needs_llm, ask: turn.ask ?? "", why: [] };
        try {
          await QS().open(spec.model);
          await waitReady();
          QS().setSize(size);
          if ((turn.before ?? []).includes("run")) {
            await QS().run();
            if (!QS().ran()) { rec.why.push("the model did not run"); turns.push(rec); continue; }
          }
          const obj = QS().object(turn.object);
          if (turn.object && !obj) { rec.why.push(`no object ${JSON.stringify(turn.object)}`); turns.push(rec); continue; }
          const a0 = performance.now();
          const r = await QS().ask(turn.ask ?? "", obj);
          rec.seconds = +((performance.now() - a0) / 1000).toFixed(2);
          rec.text = (r.text ?? "").slice(0, 1200);
          rec.llm = r.llm;
          rec.why = check(turn, r, QS().model(), QS().objects());
        } catch (e) {
          rec.why.push(`error: ${e.message}`);
        }
        turns.push(rec);
        paint(table, summarize(turns));
      }
    } catch (e) {
      status.textContent = e.message;
    }
    const result = {
      kind: "quopt-assistant-benchmark", version: 1, date: new Date().toISOString(), size,
      model: info?.model ?? null, gpu: info?.gpu?.gpu ?? null, f16: info?.gpu?.f16 ?? null, load_seconds: loadSeconds,
      seconds: +((performance.now() - t0) / 1000).toFixed(1), stopped: halt,
      options: { llm_only: llmOnly.checked, offline: offline.checked },
      summary: summarize(turns), turns,
    };
    paint(table, result.summary);
    const done = turns.filter((t) => !t.skipped);
    if (done.length) status.textContent = `${size}: ${done.filter((t) => !t.why.length).length} of ${done.length} turns passed in ${Math.round(result.seconds)} s${halt ? " (stopped)" : ""}.`;
    try { localStorage.setItem(`qs.bench.${size}`, JSON.stringify(result)); } catch { /* full */ }
    const b = el("button", "primary", "Download the result (.json)");
    b.onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(result, null, 1)], { type: "application/json" }));
      a.download = `assistant-bench-${size}-${result.date.slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    dl.append(b, el("span", "small muted", " Save it in test/assistant/results/; compare with node test/assistant/compare.mjs."));
    const fails = turns.filter((t) => !t.skipped && t.why.length);
    if (fails.length) {
      const ul = el("ul", "small benchfails");
      for (const t of fails) ul.append(el("li", null, `${t.file} ${t.id} (${t.category}): ${t.why.join("; ")}`));
      dl.append(ul);
    }
    go.disabled = false; stop.disabled = true;
  };
}

function paint(table, summary) {
  table.replaceChildren();
  const head = el("tr");
  for (const h of ["Category", "Passed", "Failed", "Skipped", "Score"]) head.append(el("th", null, h));
  table.append(head);
  for (const c of [...CATEGORIES, ...Object.keys(summary).filter((k) => !CATEGORIES.includes(k))]) {
    const s = summary[c];
    if (!s) continue;
    const tr = el("tr");
    const tot = s.pass + s.fail;
    for (const v of [c, s.pass, s.fail, s.skipped, tot ? `${Math.round((100 * s.pass) / tot)}%` : "–"]) tr.append(el("td", null, String(v)));
    table.append(tr);
  }
}
