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
// How a model is calculated, on the page (/formula, ROADMAP A58): the document of formulas.js
// in a pop-up, its choices (which pair or term, which variable, which moment), the download
// and the tools of the assistant. ws.js gives the host.

import { explainAny, stepHTML, docHTML, docMD, factsOf, partLine, SIMULATIONS } from "./formulas.js";
import { esc, num } from "./formula.js";

export function createFormulasUI(host) {
  const { S, $ } = host, texts = {}, lc = (x) => String(x ?? "").trim().toLowerCase();
  let chosen = { of: null };
  // What the reader chose belongs to one run: a new run or another model starts afresh.
  const choice = (id) => { const of = S.results.model ?? S.model; if (chosen.of !== of) chosen = { of }; return (chosen[id] ??= {}); };
  const steps = () => host.steps();

  async function textOf(module) {
    if (!host.explained.includes(module)) return null;
    return (texts[module] ??= host.fetchJSON(host.fileOf(module)).catch((e) => { delete texts[module]; throw new Error(`The explanation of ${module} did not load: ${e.message}`); }));
  }
  async function build(s) {
    const res = S.results.model, def = host.defOf(s), c = choice(s.id), text = await textOf(s.module), logged = res?.report?.steps?.find((x) => x.id === s.id);
    const tables = Object.fromEntries(Object.entries(res?.tables ?? {}).map(([k, t]) => [k, { columns: t.columns ?? t.schema.map((f) => f.name), rows: t.rows, num_rows: t.num_rows }]));
    const x = { id: s.id, title: host.label(s), module: s.module, does: host.does(s).replace(/[`*]/g, ""), params: s.params ?? {}, def, text, calc: c.calc ?? logged?.calc, tables };
    if (SIMULATIONS.includes(s.module)) {
      const k = host.tableOf(s.inputs?.constants);
      if (k) { const n = k.columns.indexOf("name"), d = ["doc", "description", "title"].map((q) => k.columns.indexOf(q)).find((i) => i >= 0); if (n >= 0 && d !== undefined) x.constantDocs = Object.fromEntries(k.rows.map((r) => [lc(r[n]), r[d]])); }
      x.main = steps().filter((q) => q.module === "viz.chart" && Object.values(q.inputs ?? {}).includes(`${s.id}.data`)).flatMap((q) => [q.params?.y].flat()).find((y) => typeof y === "string");
    }
    return explainAny(x, { part: c.part ?? 0, focus: c.focus, at: c.calc ? 0 : c.at });
  }
  // The step a person means: its id, else words of its name or its type, those with formulas first.
  function find(words) {
    const w = lc(words); if (!w) return null;
    const list = steps(), has = (s) => host.explained.includes(s.module), names = (s) => lc(`${s.id} ${host.label(s)} ${s.module} ${host.defOf(s)?.title ?? ""}`).replace(/[_.-]/g, " ");
    const exact = list.find((s) => lc(s.id) === w || lc(host.label(s)) === w);
    const hit = exact ?? list.filter((s) => names(s).includes(w.replace(/[_.-]/g, " "))).sort((a, b) => has(b) - has(a))[0];
    if (!hit) throw new Error(`No step “${words}”. Steps with formulas: ${list.filter(has).map((s) => s.id).join(", ") || "none in this model"}`);
    return hit;
  }
  // Another part, variable or moment. A moment that is not in the log is calculated: the steps up to this one run again.
  async function choose(s, { part, variable, time } = {}) {
    const c = choice(s.id);
    if (part !== undefined && part !== null && part !== "") {
      const names = (S.results.model?.report?.steps?.find((x) => x.id === s.id)?.calc?.parts ?? []).map((p) => p.name), i = /^\d+$/.test(String(part)) ? Number(part) - 1 : names.findIndex((n) => lc(n).includes(lc(part)));
      if (names.length && !names[i]) throw new Error(`No part “${part}”; there are: ${names.map((n, j) => `${j + 1} ${n}`).join("; ")}`);
      c.part = Math.max(0, i);
    }
    if (variable) {
      const d = await build(s); if (!d.variables) throw new Error(`${s.id} is not a simulation; it has no variables`);
      if (!d.variables.some((v) => lc(v) === lc(variable))) throw new Error(`No variable “${variable}” in ${s.id}; there are: ${d.variables.slice(0, 40).join(", ")}`);
      c.focus = variable;
    }
    if (time !== undefined && time !== null && time !== "") {
      const t = Number(time), was = S.results.model?.report?.steps?.find((x) => x.id === s.id)?.calc;
      if (!SIMULATIONS.includes(s.module)) throw new Error(`${s.id} has no moments in time`);
      if (!was?.moments) throw new Error("Run the model first");
      if (!(t >= was.start && t <= was.stop)) throw new Error(`Choose a time from ${was.start} to ${was.stop}`);
      const i = was.moments.findIndex((m) => Math.abs(m.time - t) < was.dt / 2);
      if (i >= 0) { c.calc = null; c.at = i; } else {
        const reply = await host.runAt(s, t), calc = reply.report?.steps?.find((x) => x.id === s.id)?.calc;
        if (!calc?.moments) throw new Error(reply.errors?.[0] ?? "This moment could not be calculated");
        c.calc = calc;
      }
    }
  }

  // ------------------------------------------------------------ the pop-up
  const id = (s) => `f-${s.replace(/[^\w-]/g, "_")}`;
  function toolsOf(d) {
    const out = [], pick = (what, label, options, at) => `<label>${label} <select data-f${what}="${esc(d.id)}">${options.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(at) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
    if (d.parts?.length > 1) out.push(pick("part", `Show the ${d.one}`, d.parts.map((p, i) => [i + 1, p]), d.part + 1));
    if (d.kind === "simulation" && !d.small) out.push(pick("focus", "Follow the variable", d.variables.map((v) => [v, v]), d.focus));
    if (d.moment) out.push(`<label>Work out the step at time <input type="number" data-ftime="${esc(d.id)}" value="${d.moment.time}" min="${d.start}" max="${d.stop}" step="any"></label><button type="button" data-fgo="${esc(d.id)}">Show</button>`);
    return out.length ? `<div class="ftools">${out.join("")}</div>` : "";
  }
  const section = (d, i) => `<section class="fstep${d.kind === "words" ? " plain" : ""}" id="${id(d.id)}" data-fstep="${esc(d.id)}"><h3 tabindex="-1">${i + 1}. ${esc(d.title)}</h3>${d.more_parts ? `<p class="fnote">${esc(partLine(d))}</p>` : ""}${stepHTML(d, { tools: toolsOf(d) })}</section>`;
  function dialog() {
    let d = $("formuladlg");
    if (d) return d;
    d = document.createElement("dialog");
    d.id = "formuladlg"; d.className = "chartzoom calcdlg formuladlg"; d.setAttribute("aria-labelledby", "formula-title");
    document.body.appendChild(d);
    const go = async (what, back) => {
      const box = d.querySelector(`[data-fstep="${CSS.escape(back.step)}"]`), s = steps().find((x) => x.id === back.step), err = box.querySelector(".ferr") ?? box.querySelector(".ftools").appendChild(Object.assign(document.createElement("span"), { className: "ferr fwrong" }));
      err.setAttribute("role", "status"); err.textContent = what.time !== undefined ? "Calculating…" : "";
      try {
        await choose(s, what);
        const n = steps().indexOf(s); box.outerHTML = section(await build(s), n);
        d.querySelector(`[data-fstep="${CSS.escape(back.step)}"] [${back.at}]`)?.focus({ preventScroll: true });
        host.announce("The formulas are updated.");
      } catch (e) { err.textContent = e.message; }
    };
    d.addEventListener("change", (e) => {
      const t = e.target.dataset;
      if (t.fpart) go({ part: e.target.value }, { step: t.fpart, at: "data-fpart" });
      if (t.ffocus) go({ variable: e.target.value }, { step: t.ffocus, at: "data-ffocus" });
    });
    d.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.ftime) { e.preventDefault(); go({ time: e.target.value }, { step: e.target.dataset.ftime, at: "data-ftime" }); } });
    d.addEventListener("click", async (e) => {
      if (e.target === d || e.target.closest(".czx")) { d.close(); return; }
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.fgo) go({ time: d.querySelector(`[data-ftime="${CSS.escape(b.dataset.fgo)}"]`).value }, { step: b.dataset.fgo, at: "data-ftime" });
      if (b.dataset.fjump) { const x = d.querySelector(`[data-fstep="${CSS.escape(b.dataset.fjump)}"]`); x.scrollIntoView({ block: "start" }); x.querySelector("h3").focus({ preventScroll: true }); }
      if (b.dataset.fdown) host.change("download_formula", { format: b.dataset.fdown });
      if ("frun" in b.dataset) { b.disabled = true; b.textContent = "Calculating…"; await host.run(); if (d.open) show({ from: d.from }); }
    });
    d.addEventListener("close", () => d.from?.isConnected && d.from.focus());
    return d;
  }
  async function show({ step = null, part, variable, time, from = document.activeElement } = {}) {
    if (!steps().length) throw new Error("This model has no steps yet: there is nothing to calculate.");
    const s = step ? find(step) : null;
    if (s) await choose(s, { part, variable, time });
    const docs = await Promise.all(steps().map(build)), d = dialog(), withFormulas = docs.filter((x) => x.kind !== "words"), ran = !!S.results.model?.report;
    d.from = from;
    d.innerHTML = `<div class="czh"><h2 id="formula-title">How it is calculated, with the formulas</h2><button class="czx" aria-label="Close (Esc)" title="Close (Esc)">✕</button></div>
      <div class="czb"><p>From the data to the outcome, in ${docs.length} step${docs.length === 1 ? "" : "s"}. ${withFormulas.length ? `Each formula stands there with symbols first, and below it with the figures of the last run.` : "No step in this model has its formulas written out yet; you see what each step does."}</p>
      ${ran ? "" : `<div class="strun" role="note"><span>The model has not run since it was opened or changed, so there are no figures yet.</span><button class="primary" data-frun>▶ Run and show the figures</button></div>`}
      ${withFormulas.length ? `<nav class="fnav" aria-label="Steps with formulas">${withFormulas.map((x) => `<button type="button" data-fjump="${esc(x.id)}">${esc(x.title)}</button>`).join("")}</nav>` : ""}
      ${docs.map(section).join("")}
      <div class="fdown"><button type="button" data-fdown="html">Download as a web page</button><button type="button" data-fdown="md">Download as text (Markdown)</button></div></div>`;
    if (!d.open) d.showModal();
    if (s) { const x = d.querySelector(`[data-fstep="${CSS.escape(s.id)}"]`); x.scrollIntoView({ block: "start" }); x.querySelector("h3").focus({ preventScroll: true }); } else d.querySelector(".czx").focus();
    return { opened: true, steps: docs.length, with_formulas: withFormulas.map((x) => x.id), ...(s ? { step: s.id } : {}), ...(ran ? {} : { figures: "none yet: run the model" }) };
  }
  async function file({ format = "html" } = {}) {
    if (!["html", "md"].includes(format)) throw new Error("format is html or md");
    if (!steps().length) throw new Error("This model has no steps yet.");
    const docs = await Promise.all(steps().map(build)), meta = { title: S.model.title ?? S.model.id, at: host.ranAt(), app: host.version, sources: host.sources() };
    const name = `${(S.model.id ?? "model").replace(/[^\w-]+/g, "-")}-formulas.${format}`;
    host.download(name, format === "md" ? docMD(docs, meta) : docHTML(docs, meta), format === "md" ? "text/markdown" : "text/html");
    return { downloaded: name, steps: docs.length };
  }
  async function read({ step, part, variable, time, from = 1, rows = false } = {}) {
    if (!step) {
      const list = steps(), ran = !!S.results.model?.report, own = list.filter((s) => host.explained.includes(s.module));
      return { steps_with_formulas: own.map((s) => `${s.id}: ${host.label(s)}`), ...(ran ? {} : { figures: "none yet: run the model" }), other_steps: list.length - own.length, next: own.length ? "step gives the formulas and figures of one step" : "read_calculation tells what each step does" };
    }
    const s = find(step);
    await choose(s, { part, variable, time });
    const d = await build(s);
    return d.kind === "words" ? { step: s.id, does: d.what, text: "This step type has no formulas written out." } : factsOf(d, { from: Number(from) || 1, rows });
  }
  return { handlers: { show_formula: (p = {}) => show(p), download_formula: file, read_calculation_log: read }, num };
}
