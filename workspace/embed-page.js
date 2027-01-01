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
// The page inside the frame of <q-studio> (embed.html, ADR-0043; owner, 2026-12-26). It
// 1. keeps nothing and reads nothing of the visitor's own work in Quopt Studio: storage is
//    replaced before the app starts (on a site of the same domain the browser would share it).
//    Only a language model that the visitor agreed to download stays (ai="on");
// 2. takes the model and its options from the website around it, once;
// 3. refuses a website that this installation blocks (site.json, embedBlocked);
// 4. starts the ordinary workspace with the page of workspace.html.
import { embed } from "./embed-mode.js";
import { readOptions, closedPages, isBlocked } from "./embed-options.js";

const tell = (type, more = {}, origin = "*") => window.parent.postMessage({ type: `q-studio:${type}`, ...more }, origin);
function stop(text) {
  const p = document.createElement("p");
  p.id = "embed-stop"; p.setAttribute("role", "alert"); p.textContent = text;
  document.body.replaceChildren(p);
}

// 1. Storage that lives as long as this page.
function memoryStorage(start = {}) {
  const m = new Map(Object.entries(start));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(String(k)) ?? null, setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear() };
}
function keepNothing() {
  const put = (on, name, value) => Object.defineProperty(on, name, { value, configurable: true });
  put(window, "localStorage", memoryStorage({ "qs.nbside": "off", "qs.dataCache": "off", "qs.autoload": "0" }));
  put(window, "sessionStorage", memoryStorage());
  put(navigator, "storage", { getDirectory: async () => { throw new Error("nothing is kept on another website"); }, estimate: async () => ({}), persisted: async () => false, persist: async () => false });
  put(navigator, "locks", undefined); // every frame edits its own copy
}

// 2. The model, from the page around this one: only its first message counts.
const modelFromSite = () => new Promise((done) => {
  addEventListener("message", function take(e) {
    if (e.source !== window.parent || e.data?.type !== "q-studio:model") return;
    removeEventListener("message", take);
    done({ ...e.data, origin: e.origin });
  });
  tell("ready");
});

async function begin() {
  if (window.parent === window) return stop("This page shows a model on another website. Open Quopt Studio itself at workspace.html.");
  if (!window.isSecureContext) return stop("Quopt Studio works only on a website with https.");
  keepNothing();
  const [msg, site, page] = await Promise.all([modelFromSite(),
    fetch("site.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch("workspace.html", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })]);
  let host = "";
  try { host = new URL(msg.origin).hostname; } catch { /* "null": a page without an address */ }
  // 3.
  if (!host || isBlocked(host, site?.embedBlocked)) {
    tell("failed", { why: "This website may not show models of Quopt Studio." });
    return stop("This website may not show models of Quopt Studio.");
  }
  const { options, problems } = readOptions(msg.options);
  if (problems.length) tell("problems", { problems }, msg.origin);
  Object.assign(embed, { on: true, text: String(msg.qs ?? ""), name: String(msg.name ?? ""), site: host, options, closed: closedPages(options),
    opened: (title, why = "") => tell(title === null ? "failed" : "opened", title === null ? { why } : { title }, msg.origin) });
  // 4. The page of the workspace. Its scripts do not run from here: ws.js starts below.
  document.body.replaceChildren(...new DOMParser().parseFromString(page, "text/html").body.childNodes);
  document.body.classList.add("embed", ...[...embed.closed].map((m) => `closed-${m}`));
  document.body.classList.toggle("no-rail", options.sidebar === "off");
  document.body.classList.toggle("no-topbar", options.topbar === "off");
  document.body.classList.toggle("asks", options.ai === "on");
  const foot = document.createElement("footer");
  foot.id = "embed-foot";
  foot.append(`This model is from ${host}, not from Quopt. Made with `, link("Quopt Studio", new URL("../", location.href).href), " · ", link("source code", String(site?.source || "https://github.com/Quopt/quopt-studio")));
  document.body.append(foot);
  await import("./ws.js");
}
function link(text, href) {
  const a = document.createElement("a");
  a.textContent = text; a.target = "_blank"; a.rel = "noopener";
  if (/^https?:/.test(href)) a.href = href;
  return a;
}
begin().catch((e) => { tell("failed", { why: String(e?.message ?? e) }); stop("Quopt Studio could not be loaded. Check your connection and reload the page."); });
