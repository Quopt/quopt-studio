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
// Refresh a stored table, on the Data page (ADR-0042; owner, 2026-12-24): get the new figures, show what
// changes, and replace the table only after a yes. What may be refreshed: refresh.js. ws.js gives the host.

import * as R from "./refresh.js";

export function createRefresh(host) {
  const { S, esc, $ } = host;
  let found = null, turn = 0; // the comparison on show: {model, name, base, compared, date}
  const maker = () => { if (host.reader()) throw new Error("only in the full view: a reader does not change the data of a model"); };
  const plain = (v) => (typeof v === "bigint" ? Number(v) : v === undefined ? null : v);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  async function check(name) {
    maker();
    const at = R.refreshOf(S.model, name), model = S.model, base = model.data[name].embedded, mine = ++turn;
    found = null;
    if (!at.can) throw new Error(`'${name}' cannot be refreshed: ${at.why}`);
    const t = await host.fetchTable(name);
    if (mine !== turn || model !== S.model || model.data[name]?.embedded !== base) throw new Error("the model changed in the meantime; check again");
    const compared = R.compareTables(base, { columns: t.schema.map((f) => f.name), rows: t.rows.map((r) => r.map(plain)) }, { variants: model.variants, name });
    found = { model, name, base, compared, date: today() };
    host.log("INFO", "data", `'${name}' compared with its source: ${line(compared)}. Nothing is replaced yet.`);
    return found;
  }
  const line = (c) => (!c.fits ? c.why : R.isSame(c) ? "no figure changed" : `${c.changed} row(s) changed, ${c.added} added, ${c.removed} removed`);
  function report({ name, compared: { embedded: _, ...c }, date }) {
    const at = R.refreshOf(S.model, name);
    return { name, from: at.from, retrieved_now_in_the_model: at.retrieved, retrieved_new: date, ...c, text: `${line(c)}. Nothing is replaced yet.`, ...(c.fits && !c.variants_lost ? { next: "a person confirms with Replace on the Data page (replace_data)" } : {}) };
  }

  // ------------------------------------------------------------ the page
  function barHTML(d) {
    if (!d.embedded || host.reader()) return "";
    const at = R.refreshOf(S.model, d.name);
    return at.can ? `<span class="sep"></span><button id="ref-go" data-ref="${esc(d.name)}" title="Get the figures from their source again and see what changes">Refresh data…</button>` : "";
  }
  function infoHTML(d) {
    const e = S.model.data?.[d.name];
    if (!e?.embedded) return "";
    const at = R.refreshOf(S.model, d.name);
    return `${at.retrieved ? `<tr><th scope="row">Retrieved</th><td>${esc(at.retrieved)}</td></tr>` : ""}<tr><th scope="row">Refresh</th><td>${at.can ? `Possible, from ${esc(at.from.join("; "))}${at.recipe ? `, with a recipe of ${e.refresh.steps.length} steps` : ""}` : `Not possible: ${esc(at.why)}`}</td></tr>`;
  }
  const show = (v) => (v === null || v === undefined || v === "" ? "–" : typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 6, useGrouping: false }) : String(v));
  const rowName = (r) => Object.values(r).map(show).join(", ");
  function body(f) {
    const c = f.compared, at = R.refreshOf(S.model, f.name);
    if (!c.fits) return `<p class="status-bad">This cannot be replaced: ${esc(c.why)}.</p>`;
    return `<p><b>${esc(line(c).replace(/^./, (x) => x.toUpperCase()))}.</b> ${c.same} row(s) stay the same.</p>
      <table class="grid"><tr><th></th><th>In the model</th><th>New</th></tr><tr><th scope="row">Retrieved</th><td>${esc(at.retrieved ?? "not recorded")}</td><td>${esc(f.date)}</td></tr><tr><th scope="row">Rows</th><td class="n">${c.rows_now}</td><td class="n">${c.rows_new}</td></tr></table>
      ${c.largest.length ? `<h3>Largest differences</h3><div class="tblwrap"><table class="grid"><tr><th>${esc(c.key.join(", "))}</th><th>Column</th><th>Was</th><th>Becomes</th><th>Difference</th></tr>${c.largest.map((x) => `<tr><td>${esc(rowName(x.row))}</td><td>${esc(x.column)}</td><td class="n">${esc(show(x.was))}</td><td class="n">${esc(show(x.becomes))}</td><td class="n">${x.difference === undefined ? "" : esc(`${x.difference > 0 ? "+" : ""}${show(x.difference)}`)}</td></tr>`).join("")}</table></div>` : ""}
      ${c.added ? `<p>Added, for example: ${esc(c.examples_added.map(rowName).join("; "))}.</p>` : ""}${c.removed ? `<p>Removed, for example: ${esc(c.examples_removed.map(rowName).join("; "))}.</p>` : ""}
      ${c.variants_lost ? `<p class="status-bad">The variant ${esc(c.variants_lost.join(", "))} changes a row that is no longer there. Change or delete it first.</p>` : ""}
      <p class="small muted">Nothing is replaced yet. After Replace, run the model again; Undo brings the old figures back.</p>`;
  }
  function open(name, from = document.activeElement) {
    let d = $("refdlg");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "refdlg"; d.className = "chartzoom refdlg"; d.setAttribute("aria-labelledby", "ref-title");
      document.body.appendChild(d);
      d.addEventListener("click", (e) => {
        if (e.target === d || e.target.closest("[data-refcancel]")) { d.close(); return; }
        if (e.target.closest("[data-refyes]") && found !== d.shown) { open(d.dataset.name, d.from); return; } // compared again by the assistant in the meantime: show that first
        if (e.target.closest("[data-refyes]")) host.change("replace_data", { name: d.dataset.name }).then((r) => { if (r && !r.error) { d.close(); host.toast(`'${r.name}' has the figures of ${r.retrieved}.`); } });
      });
      d.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); }); // Esc closes this window, not the page behind it
      d.addEventListener("close", () => { if (d.turn === turn) { turn++; found = null; } if (d.from?.isConnected) d.from.focus(); else $("ref-go")?.focus(); });
    }
    d.from = from; d.dataset.name = name;
    const draw = (html, yes = "") => { d.innerHTML = `<div class="czh"><h2 id="ref-title">Refresh ${esc(S.model.data[name].title || name)}</h2><button class="czx" data-refcancel aria-label="Close (Esc)" title="Close (Esc)">✕</button></div><div class="czb" role="status">${html}</div><div class="reffoot">${yes ? `<button class="primary" data-refyes>${yes}</button>` : ""}<button data-refcancel>${yes ? "Cancel" : "Close"}</button></div>`; };
    draw("<p>Getting the figures from their source…</p>");
    if (!d.open) d.showModal();
    const job = check(name);
    d.turn = turn;
    return job.then((f) => { if (!d.open) return; d.shown = f; draw(body(f), f.compared.fits && !f.compared.variants_lost ? (R.isSame(f.compared) ? "Record the new date" : "Replace") : ""); d.querySelector(".reffoot [data-refcancel]")?.focus(); },
      (e) => { if (d.open) draw(`<p class="status-bad">${esc(e.message)}</p><p>Nothing changed in the model.</p>`); });
  }
  const wire = () => $("ref-go")?.addEventListener("click", (e) => open(e.target.dataset.ref, e.target));

  // ------------------------------------------------------------ tools (AI-first)
  const handlers = {
    read_stored_data: ({ name = null } = {}) => {
      const list = (name ? [name] : Object.keys(S.model.data ?? {}).filter((n) => S.model.data[n].embedded)).map((n) => R.refreshOf(S.model, n));
      return list.length ? { stored: list.map((x) => ({ name: x.name, title: x.title, retrieved: x.retrieved ?? "not recorded", can_refresh: x.can, ...(x.can ? { from: x.from, how: x.recipe ? `a recipe of ${S.model.data[x.name].refresh.steps.length} steps` : "read again as it was" } : { why_not: x.why }) })) } : { stored: [], text: "This model stores no tables; its data are read from their sources." };
    },
    check_new_data: async ({ name } = {}) => report(await check(name)),
    replace_data: ({ name } = {}) => {
      maker();
      if (!found || found.name !== name || found.model !== S.model || S.model.data[name]?.embedded !== found.base) throw new Error(`first see what changes in '${name}': Refresh data on the Data page, or check_new_data`);
      const r = R.replaceTable(S.model, name, found.compared, found.date), same = R.isSame(found.compared);
      found = null;
      host.replaced(name, same);
      return { ...r, text: same ? "No figure changed; the new date is recorded." : "The new figures are in the model. Run the model again to use them; undo brings the old ones back." };
    },
  };
  return { barHTML, infoHTML, wire, open, handlers };
}
