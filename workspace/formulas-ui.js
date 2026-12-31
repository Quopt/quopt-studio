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
// How a model is calculated, on the page (/formula, ROADMAP A79): the document of formulas.js
// in a pop-up, its choices (which pair or term, which variable, which moment), the download
// and the tools of the assistant. ws.js gives the host.

import { tableId, rowsHTML, explainAny, stepHTML, docHTML, docMD, factsOf, partLine, SIMULATIONS, introText } from "./formulas.js";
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
    const x = { id: s.id, title: host.label(s), module: s.module, does: host.does(s).replace(/[`*]/g, ""), params: s.params ?? {}, def, text, calc: c.calc ?? logged?.calc, rows: logged, tables };
    if (SIMULATIONS.includes(s.module)) {
      const k = host.tableOf(s.inputs?.constants);
      if (k) { const n = k.columns.indexOf("name"), d = ["doc", "description", "title"].map((q) => k.columns.indexOf(q)).find((i) => i >= 0); if (n >= 0 && d !== undefined) x.constantDocs = Object.fromEntries(k.rows.map((r) => [lc(r[n]), r[d]])); }
      x.main = steps().filter((q) => q.module === "viz.chart" && Object.values(q.inputs ?? {}).includes(`${s.id}.data`)).flatMap((q) => [q.params?.y].flat()).find((y) => typeof y === "string");
    }
    const list = steps(), nth = (q) => list.findIndex((y) => y.id === q) + 1;
    x.makes = host.outputsOf(s).map((output, i) => tableOf(s, output, i));
    x.reads = Object.values(s.inputs ?? {}).flat().filter((r) => typeof r === "string").map((r) => { const [step, output = "data"] = r.split("."), from = list.find((y) => y.id === step), t = from && tableOf(from, output, host.outputsOf(from).indexOf(output)); return from && { step, output, title: host.label(from), n: nth(step), num_rows: t.num_rows, columns: t.columns }; }).filter(Boolean);
    return { ...explainAny(x, { part: c.part ?? 0, focus: c.focus, at: c.calc ? 0 : c.at }), n: nth(s.id) };
  }
  // A table a step made: whole or its first rows from the last run, or more rows when the reader asked for them.
  function tableOf(s, output, i) {
    const res = S.results.model, t = choice(s.id).rows?.[output] ?? res?.tables?.[`${s.id}.${output}`], few = i === 0 && host.outputsOf(s).length === 1 ? res?.samples?.[s.id] : null, m = t ?? few;
    return m ? { output, columns: m.columns ?? m.schema.map((f) => f.name), rows: m.rows, num_rows: m.num_rows } : { output };
  }
  const MORE = 1000;
  // More rows than the run kept: the steps up to this one run again and give the first n rows.
  async function moreRows(s, output, n) {
    const m = tableOf(s, output, host.outputsOf(s).indexOf(output));
    if (m.rows && (m.rows.length >= n || m.rows.length >= m.num_rows)) return m;
    const reply = await host.runMore(s, n), t = reply.tables?.[`${s.id}.${output}`] ?? reply.previews?.[`${s.id}.${output}`];
    if (!t) throw new Error(reply.errors?.[0] ?? "These rows could not be calculated");
    (choice(s.id).rows ??= {})[output] = t;
    return tableOf(s, output, 0);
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
  const tableTools = (d, m) => `<div class="ftools">${m.num_rows > 5 ? `<button type="button" data-fmore="${esc(d.id)}" data-output="${esc(m.output)}">Show ${m.num_rows <= MORE ? `all ${m.num_rows.toLocaleString("en-US")}` : `the first ${MORE.toLocaleString("en-US")}`} rows</button>` : ""}<button type="button" data-fstepopen="${esc(d.id)}">Open this step in the pipeline</button>${host.dataOf(d.id) ? `<button type="button" data-fdata="${esc(host.dataOf(d.id))}">Open on the Data page</button>` : ""}</div>`;
  const section = (d, i) => `<section class="fstep${d.kind === "words" ? " plain" : ""}" id="${id(d.id)}" data-fstep="${esc(d.id)}"><h3 tabindex="-1">${i + 1}. ${esc(d.title)}</h3>${d.more_parts ? `<p class="fnote">${esc(partLine(d))}</p>` : ""}${stepHTML(d, { tools: toolsOf(d), more: tableTools })}</section>`;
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
    d.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); }); // closes this pop-up and leaves the page where it is
    d.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.ftime) { e.preventDefault(); go({ time: e.target.value }, { step: e.target.dataset.ftime, at: "data-ftime" }); } });
    d.addEventListener("click", async (e) => {
      if (e.target === d || e.target.closest(".czx")) { d.close(); return; }
      const a = e.target.closest("[data-ftable]");
      if (a) { e.preventDefault(); const t = d.querySelector(`#${CSS.escape(a.dataset.ftable)}`); if (t) { t.open = true; t.scrollIntoView({ block: "start" }); t.querySelector("summary").focus({ preventScroll: true }); } return; }
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.fstepopen) { d.from = null; d.close(); host.openStep(b.dataset.fstepopen); }
      if (b.dataset.fdata) { d.from = null; d.close(); host.change("open_data_rows", { name: b.dataset.fdata }); }
      if (b.dataset.fmore) {
        const s = steps().find((x) => x.id === b.dataset.fmore), box = b.closest(".ftable").querySelector("[data-frows]"), n = Number(b.dataset.next ?? MORE), was = b.textContent;
        b.disabled = true; b.textContent = "Calculating…";
        try {
          const m = await moreRows(s, b.dataset.output, n), shown = Math.min(n, m.rows.length), left = m.num_rows - shown;
          box.innerHTML = `<div class="frows" tabindex="0" role="group" aria-label="Rows">${rowsHTML(m, n)}</div><p class="fnote">${left ? `The first ${shown.toLocaleString("en-US")} of ${m.num_rows.toLocaleString("en-US")} rows.` : `All ${shown.toLocaleString("en-US")} rows.`}</p>`;
          if (left) { b.dataset.next = String(n + MORE); b.disabled = false; b.textContent = `Show ${Math.min(MORE, left).toLocaleString("en-US")} more rows`; } else b.remove();
          box.querySelector(".frows").focus({ preventScroll: true });
        } catch (x) { box.insertAdjacentHTML("beforeend", `<p class="fwrong" role="status">${esc(x.message)}</p>`); b.disabled = false; b.textContent = was; }
      }
      if (b.dataset.fgo) go({ time: d.querySelector(`[data-ftime="${CSS.escape(b.dataset.fgo)}"]`).value }, { step: b.dataset.fgo, at: "data-ftime" });
      if (b.dataset.fjump) { const x = d.querySelector(`[data-fstep="${CSS.escape(b.dataset.fjump)}"]`); x.scrollIntoView({ block: "start" }); x.querySelector("h3").focus({ preventScroll: true }); }
      if (b.dataset.fdown) host.change("download_formula", { format: b.dataset.fdown });
      if ("frun" in b.dataset) { b.disabled = true; b.textContent = "Calculating…"; await host.run(); if (d.open) show({ from: d.from }); }
    });
    // The browser gives the focus back by itself, but the cursor can stay behind in the closed pop-up:
    // what you type in the command bar is then lost. Leaving the field and going back repairs that.
    d.addEventListener("close", () => { if (d.from?.isConnected) { getSelection()?.removeAllRanges(); d.from.blur(); d.from.focus(); } });
    return d;
  }
  async function show({ step = null, part, variable, time, from = document.activeElement } = {}) {
    if (!steps().length) throw new Error("This model has no steps yet: there is nothing to calculate.");
    const s = step ? find(step) : null;
    if (s) await choose(s, { part, variable, time });
    const docs = await Promise.all(steps().map(build)), d = dialog(), withFormulas = docs.filter((x) => x.kind !== "words"), ran = !!S.results.model?.report;
    d.from = from;
    d.innerHTML = `<div class="czh"><h2 id="formula-title">How it is calculated, with the formulas</h2><button class="czx" aria-label="Close (Esc)" title="Close (Esc)">✕</button></div>
      <div class="czb"><p>${esc(introText(docs))}</p>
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
    const docs = await Promise.all(steps().map(build)), meta = { title: S.model.title ?? S.model.id, at: host.ranAt(), made: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), app: host.version, sources: host.sources() };
    const name = `${(S.model.id ?? "model").replace(/[^\w-]+/g, "-")}-formulas.${format}`;
    host.download(name, format === "md" ? docMD(docs, meta) : docHTML(docs, meta), format === "md" ? "text/markdown" : "text/html");
    return { downloaded: name, steps: docs.length };
  }
  async function read({ step, table, part, variable, time, from = 1, rows = false } = {}) {
    if (!step) {
      const list = steps(), ran = !!S.results.model?.report, own = list.filter((s) => host.explained.includes(s.module));
      return { steps_with_formulas: own.map((s) => `${s.id}: ${host.label(s)}`), ...(ran ? {} : { figures: "none yet: run the model" }), other_steps: list.length - own.length, next: own.length ? "step gives the formulas and figures of one step" : "read_calculation tells what each step does" };
    }
    const s = find(step);
    if (table) {
      const outs = host.outputsOf(s), output = outs.find((o) => lc(o) === lc(table)) ?? (outs.length === 1 ? outs[0] : null), first = Math.max(1, Math.round(Number(from)) || 1);
      if (!output) throw new Error(`No table “${table}” in ${s.id}; there are: ${outs.join(", ")}`);
      if (!S.results.model?.report) return { step: s.id, table: output, figures: "none yet: run the model" };
      const m = await moreRows(s, output, first + 4);
      return { step: s.id, table: output, rows: m.num_rows, columns: m.columns.slice(0, 12), ...(m.columns.length > 12 ? { more_columns: m.columns.length - 12 } : {}), from: first, values: m.rows.slice(first - 1, first + 4).map((r) => r.slice(0, 12)), ...(first + 4 < m.num_rows ? { more_from: first + 5 } : {}) };
    }
    await choose(s, { part, variable, time });
    const d = await build(s);
    return d.kind === "words" ? { step: s.id, does: d.what, text: "This step type has no formulas written out." } : factsOf(d, { from: Number(from) || 1, rows });
  }
  return { handlers: { show_formula: (p = {}) => show(p), download_formula: file, read_calculation_log: read }, num };
}
