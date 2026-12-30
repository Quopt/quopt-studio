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
// The window "Open an example" (owner, 2026-12-26): every example model as a
// row with its title, one sentence and its kind, the subjects on the left and
// a search. models/index.json gives the rows; the assistant's tool
// list_examples reads the same list and can open the window.

/** What an example works with, by the word in models/index.json. */
export const KINDS = { live: "Live data", simulation: "Simulation", analysis: "Data analysis" };

/** The examples with every word, of one subject and one kind; empty means all. */
export function filterExamples(index, { words = "", field = "", kind = "" } = {}) {
  const titles = Object.fromEntries((index.fields ?? []).map((f) => [f.id, f.title]));
  const q = String(words).toLowerCase().split(/\s+/).filter(Boolean);
  return index.models.filter((x) => (!field || x.field === field) && (!kind || x.kind === kind)
    && q.every((w) => `${x.title} ${x.about ?? ""} ${x.file} ${x.field} ${titles[x.field] ?? ""} ${KINDS[x.kind] ?? ""}`.toLowerCase().includes(w)));
}

/** The id of a subject from its id or title; throws on an unknown one. */
export function fieldId(index, field = "") {
  if (!field) return "";
  const f = index.fields.find((x) => x.id === field || x.title.toLowerCase() === String(field).toLowerCase());
  if (!f) throw new Error(`no subject “${field}”; subjects: ${index.fields.map((x) => x.id).join(", ")}`);
  return f.id;
}

export function createExamplesUI(host) {
  const { esc } = host;
  const st = { words: "", field: "", kind: "" };
  let dlg = null, index = null;

  function paint() {
    const inKind = filterExamples(index, { ...st, field: "" });
    const fields = [...index.fields, { id: "", title: "Other models" }].map((f) => ({ ...f, list: inKind.filter((x) => (x.field || "") === f.id) }));
    const shown = fields.filter((f) => f.list.length && (!st.field || f.id === st.field));
    const n = shown.reduce((a, f) => a + f.list.length, 0);
    const kinds = Object.keys(KINDS).filter((k) => index.models.some((x) => x.kind === k));
    const subject = (id, title, count) => `<button type="button" data-field="${esc(id)}" aria-pressed="${st.field === id}"${count ? "" : ` class="none"`}><span>${esc(title)}</span><span class="muted">${count}</span></button>`;
    dlg.querySelector(".ex-fields").innerHTML = subject("", "All subjects", inKind.length) + fields.filter((f) => f.id).map((f) => subject(f.id, f.title, f.list.length)).join("");
    dlg.querySelector(".ex-kinds").innerHTML = kinds.length ? [["", "Everything"], ...kinds.map((k) => [k, KINDS[k]])].map(([k, t]) => `<button type="button" data-kind="${k}" aria-pressed="${st.kind === k}">${t}</button>`).join("") : "";
    dlg.querySelector(".ex-count").textContent = n ? `${n} of ${index.models.length} examples` : "No example fits. Try another word, subject or kind.";
    dlg.querySelector(".ex-list").innerHTML = shown.map((f) => `<h3>${esc(f.title)} <span class="muted">${f.list.length}</span></h3>${f.about ? `<p class="small muted ex-about">${esc(f.about)}</p>` : ""}<div class="rowlist">${f.list.map((x) => `<article class="rowitem exrow"><button type="button" class="rowname" data-example="${esc(x.file)}" title="${esc(x.file)}">${esc(x.title)}</button><p>${esc(x.about ?? "")}</p>${KINDS[x.kind] ? `<span class="exkind ${x.kind}">${KINDS[x.kind]}</span>` : ""}</article>`).join("")}</div>`).join("");
  }

  async function open(want = {}) {
    index = await host.index();
    Object.assign(st, { words: String(want.words ?? ""), field: fieldId(index, want.field), kind: want.kind ?? "" });
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "examples"; dlg.className = "explain exdlg";
      dlg.setAttribute("aria-labelledby", "examples-title");
      dlg.innerHTML = `<div class="explain-head"><span id="examples-title">Open an example</span><span class="grow"></span><button type="button" data-close aria-label="Close">✕</button></div>
        <div class="ex-wrap"><nav class="ex-fields" aria-label="Subjects"></nav><div class="ex-main" tabindex="0" aria-label="Examples">
        <input id="m-exq" type="search" aria-label="Search the examples" placeholder="Search: a subject, a method, a word" autocomplete="off">
        <div class="ex-kinds" role="group" aria-label="Kind of example"></div><p class="small muted ex-count" role="status"></p><div class="ex-list"></div></div></div>`;
      document.body.append(dlg);
      dlg.querySelector("#m-exq").addEventListener("input", (e) => { st.words = e.target.value; paint(); });
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg || e.target.closest("[data-close]")) return dlg.close();
        const f = e.target.closest("[data-field]"), k = e.target.closest("[data-kind]"), x = e.target.closest("[data-example]");
        if (x) { dlg.close(); host.openModel(x.dataset.example); return; }
        if (!f && !k) return;
        if (f) st.field = f.dataset.field; else st.kind = k.dataset.kind;
        paint();
        dlg.querySelector(f ? ".ex-fields [aria-pressed=true]" : ".ex-kinds [aria-pressed=true]")?.focus();
        if (f) dlg.querySelector(".ex-main").scrollTop = 0;
      });
    }
    dlg.querySelector("#m-exq").value = st.words;
    paint();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector("#m-exq").focus();
  }

  return { open };
}
