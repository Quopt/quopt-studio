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
//
// "What next?" on the page (ROADMAP A47): three filled-in steps on the page of a step that reads
// data, and on the Data page for a dataset that no step reads yet. One click adds the step (and the
// step that reads the data, when there is none). The proposals: next-steps.js. ws.js gives the host.
import { candidates, nextSteps, nextMessages, nextSchema, readIds, HOW_MANY } from "./next-steps.js";

export function createNextUI(host) {
  const { S, esc } = host;
  const kept = new Map(); // key -> {model, sig, columns, rows, chosen, state: "ready" | "busy" | error}
  // What the proposals are for: {step, kind} or {data}.
  const keyOf = (at) => (at.step ? `step:${at.kind}:${at.step}` : `data:${at.data}`);
  function entry(at) {
    const sig = host.signature(at), k = keyOf(at); let x = kept.get(k);
    if (!x || x.model !== S.model || x.sig !== sig) kept.set(k, x = { model: S.model, sig, columns: null, rows: null, chosen: [], state: "" });
    if (!x.columns) { const t = host.known(at); if (t) take(x, t); }
    return x;
  }
  // The columns with their values: groups that come back, dates, empty cells.
  function take(x, t) {
    const all = t.rows?.length && t.num_rows !== null && t.rows.length >= t.num_rows;
    x.columns = t.columns.map((c, i) => { const v = t.rows?.length ? t.rows.map((r) => r[i] ?? null) : null; return { name: c.name, type: c.type, ...(t.names?.[c.name] ? { label: t.names[c.name] } : {}), ...(v ? { values: v.filter((y) => y !== null && y !== ""), missing: v.filter((y) => y === null || y === "").length } : {}) }; });
    x.rows = t.num_rows ?? null; x.all = !!all; x.state = "";
  }
  async function look(at) {
    const x = entry(at);
    if (x.columns) return x;
    const t = await host.read(at);
    if (x.model !== S.model) throw new Error("another model was opened in the meantime");
    take(x, t);
    return x;
  }
  const listOf = (x) => nextSteps(x.columns ?? [], { rows: x.rows }, x.chosen);
  async function choose(at) { // the language model picks from the same list
    const x = await look(at), all = candidates(x.columns, { rows: x.rows });
    const out = await host.aiJson(nextMessages(all, x.columns, { title: host.title(at) }), nextSchema(all));
    const ids = readIds(all, out);
    if (!ids.length) throw new Error("the language model chose nothing from the list");
    x.chosen = ids;
    host.log("INFO", "assistant", `What next: the language model chose ${ids.join(", ")}`);
    return x;
  }
  function add(at, id) {
    const x = entry(at), p = candidates(x.columns ?? [], { rows: x.rows }).find((y) => y.id === id);
    if (!p) throw new Error(`no proposal '${id}'; suggest_next_steps lists them`);
    const r = host.addStep(at, p);
    host.log("INFO", "editor", `What next: “${p.title}” added as step “${r.step}”.`, r.step);
    return { ...r, title: p.title };
  }

  // ------------------------------------------------------------ on the page
  function inside(at) {
    const x = entry(at), list = listOf(x);
    if (x.state === "busy") return `<p class="small" role="status">Looking at the data…</p>`;
    if (!x.columns) return `<p class="small">${x.state ? `${esc(x.state)} ` : "The columns are not known yet. "}<button type="button" data-nxlook>Look at the data</button></p>`;
    if (!list.length) return `<p class="small muted">There are no columns to work with.</p>`;
    return `<div class="nxlist">${list.map((p) => `<button type="button" data-nxadd="${esc(p.id)}" title="Add this step"><b>${esc(p.title)}</b><small>${esc(p.why)}</small></button>`).join("")}</div>
      ${x.state ? `<p class="small" role="status">${esc(x.state)}</p>` : ""}${host.canAsk() ? `<p class="small"><button type="button" data-nxai>✦ Let the language model choose</button></p>` : ""}`;
  }
  // open: nothing reads the data yet; else it is one line to open.
  const html = (at, open) => `<details class="fgroup nxbox" data-next="${esc(keyOf(at))}"${entry(at).open ?? open ? " open" : ""}><summary><b>What next?</b><span class="small muted">a click adds the step, filled in</span></summary><div class="fgbody" data-nxin>${inside(at)}</div></details>`;
  function wire(at, root) {
    const find = () => [...document.querySelectorAll("[data-next]")].filter((e) => e.dataset.next === keyOf(at));
    const box = [...root.querySelectorAll("[data-next]")].find((e) => e.dataset.next === keyOf(at)); if (!box) return;
    const paint = () => find().forEach((e) => { e.querySelector("[data-nxin]").innerHTML = inside(at); });
    const run = async (job) => {
      const x = entry(at); if (x.state === "busy") return;
      x.state = "busy"; paint();
      try { await job(); if (x.state === "busy") x.state = ""; } catch (e) { x.state = `${String(e.message).replace(/^./, (c) => c.toUpperCase()).replace(/\.?$/, ".")}`; }
      paint();
    };
    box.addEventListener("toggle", () => { if (!box.isConnected) return; if (box.open && !entry(at).columns && !entry(at).state && host.ready()) run(() => look(at)); });
    box.addEventListener("click", (e) => {
      if (e.target.closest("summary")) { entry(at).open = !box.open; return; } // only what the person chose stays
      const go = e.target.closest("[data-nxadd]");
      if (go) {
        if (S.readOnly) { host.refuse(); return; }
        try { const r = add(at, go.dataset.nxadd); host.toast(`“${r.title}” added`, r.undo); } catch (e2) { entry(at).state = e2.message; paint(); }
      } else if (e.target.closest("[data-nxlook]")) run(() => look(at));
      else if (e.target.closest("[data-nxai]")) run(() => choose(at));
    });
    if (box.open && !entry(at).columns && !entry(at).state && host.ready()) run(() => look(at));
  }

  // ------------------------------------------------------------ the assistant's tools
  const handlers = {
    suggest_next_steps: async (p = {}) => {
      const at = host.find(p), x = await look(at), list = listOf(x), rest = candidates(x.columns, { rows: x.rows }).filter((y) => !list.includes(y) && !list.some((z) => z.id === y.id));
      return { for: at.step ?? at.data, proposals: list.map((y) => ({ id: y.id, title: y.title, module: y.module, params: y.params })), others: rest.map((y) => y.id),
        text: `What could come next after ${at.step ? `step ${at.step}` : `dataset ${at.data}`}: ${list.map((y, i) => `${i + 1}. ${y.title} (${y.id}): ${y.why}`).join(" ")}${rest.length ? ` Also possible: ${rest.map((y) => y.id).join(", ")}.` : ""} add_next_step adds one.` };
    },
    add_next_step: async ({ id, ...p } = {}) => {
      const at = host.find(p), x = await look(at), n = Number(id), list = listOf(x);
      const { undo, ...r } = add(at, Number.isInteger(n) && n >= 1 && n <= HOW_MANY ? list[n - 1]?.id : id);
      return r;
    },
  };
  return { html, wire, handlers };
}
