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
// <q-studio qs="model.qs"></q-studio>: shows a model of Quopt Studio on any website
// (ADR-0043; owner, 2026-12-26). The website loads this one file with a script tag; the
// element fetches the .qs file of the website itself and hands it, with its attributes, to a
// frame of the Quopt Studio this file came from. The frame keeps the two sites apart.
// An ordinary script without imports, so <script async src> works everywhere. No inline
// styles in HTML: they are set from here, which a strict Content-Security-Policy allows.
(() => {
  if (customElements.get("q-studio")) return; // the script tag stands on the page twice
  const page = new URL("embed.html", document.currentScript?.src ?? "https://studio.quopt.com/app/q-studio.js");
  const VERSION = /^(latest|v?\d+(\.\d+){0,3}([-.][0-9a-z]+)*)$/i;
  const HEIGHT = 700;
  const CSS = ":host{display:block;height:700px}:host([hidden]){display:none}iframe{display:block;width:100%;height:100%;border:0}p{font:14px/1.5 system-ui,sans-serif;margin:0;padding:12px}";

  class QStudio extends HTMLElement {
    static observedAttributes = ["qs", "version", "start", "sidebar", "topbar", "view", "run", "refresh", "dashboard", "ai", "theme", "height", "icon-home", "icon-model", "icon-all", "icon-data", "icon-scenarios", "icon-pipeline", "icon-notebook", "icon-log", "icon-run"];
    #frame = null;
    #look = null;
    #planned = false;
    #turn = 0;
    #hear = (e) => this.#message(e);

    constructor() {
      super();
      const root = this.attachShadow({ mode: "open" });
      try { const s = new CSSStyleSheet(); s.replaceSync(CSS); root.adoptedStyleSheets = [s]; } catch { /* an older browser: the styles below */ }
    }
    connectedCallback() { addEventListener("message", this.#hear); this.#plan(); }
    disconnectedCallback() { removeEventListener("message", this.#hear); this.#look?.disconnect(); this.#frame = null; this.shadowRoot.replaceChildren(); }
    attributeChangedCallback(name, was, now) { if (was !== now && this.isConnected) this.#plan(); }

    // Several attributes changed at once start the model again once.
    #plan() {
      if (this.#planned) return;
      this.#planned = true;
      queueMicrotask(() => { this.#planned = false; if (this.isConnected) this.#wait(); });
    }
    // Quopt Studio is loaded when the element comes near the screen: a page may hold many.
    #wait() {
      this.#turn++;
      const h = Number(this.getAttribute("height"));
      if (h >= 200 && h <= 5000) this.style.height = `${h}px`;
      else if (!this.shadowRoot.adoptedStyleSheets?.length) Object.assign(this.style, { display: "block", height: `${HEIGHT}px` });
      this.#frame = null;
      this.shadowRoot.replaceChildren();
      this.#look?.disconnect();
      this.#look = new IntersectionObserver((seen) => { if (seen.some((x) => x.isIntersecting)) { this.#look.disconnect(); this.#show(); } }, { rootMargin: "300px" });
      this.#look.observe(this);
    }
    // version="1.0.0": that release, when this site keeps more than one (tools/build_pages.py writes
    // versions.json next to app/). Without it, or with "latest": the one this file belongs to.
    async #page() {
      const v = (this.getAttribute("version") ?? "").trim().toLowerCase();
      if (!v || v === "latest") return page;
      if (!VERSION.test(v)) throw new Error(`version="${v}" is not a version, such as 1.0.0`);
      const at = new URL("../versions.json", page);
      const known = (await fetch(at).then((r) => (r.ok ? r.json() : null)).catch(() => null))?.versions;
      if (!known) throw new Error(`version="${v}": ${page.host} has one version only; leave version out`);
      const path = known[v.replace(/^v/, "")];
      if (!path) throw new Error(`version ${v} is not there; ${page.host} has ${Object.keys(known).join(", ") || "none"}`);
      const to = new URL(`${path}app/embed.html`, at);
      if (to.origin !== page.origin) throw new Error("versions.json names another website");
      return to;
    }
    async #show() {
      if (!this.getAttribute("qs")) { this.#fail("no qs attribute: give the address of a .qs file"); return; }
      const turn = this.#turn;
      let from;
      try { from = await this.#page(); } catch (err) { if (turn === this.#turn) this.#fail(err.message); return; }
      if (turn !== this.#turn || !this.isConnected) return; // started again in the meantime
      const f = document.createElement("iframe");
      f.title = this.getAttribute("title") || "Model in Quopt Studio";
      f.setAttribute("sandbox", "allow-scripts allow-same-origin allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"); // it cannot send the visitor to another page
      f.allow = "fullscreen; clipboard-write";
      Object.assign(f.style, { display: "block", width: "100%", height: "100%", border: "0" });
      f.src = from.href;
      this.#frame = f;
      this.shadowRoot.replaceChildren(f);
    }
    async #message(e) {
      const f = this.#frame;
      if (!f || e.source !== f.contentWindow || e.origin !== page.origin) return;
      const { type, title, why, problems } = e.data ?? {};
      if (type === "q-studio:ready") {
        const url = new URL(this.getAttribute("qs"), document.baseURI);
        let qs;
        try {
          const r = await fetch(url);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          qs = await r.text();
        } catch (err) { if (f === this.#frame) this.#fail(`${url.href} could not be read (${err.message})`); return; }
        if (f !== this.#frame) return; // started again in the meantime
        const options = Object.fromEntries([...this.attributes].map((a) => [a.name, a.value]));
        f.contentWindow.postMessage({ type: "q-studio:model", qs, name: url.href, options }, page.origin);
      } else if (type === "q-studio:opened") {
        if (!this.getAttribute("title") && title) f.title = String(title);
        this.dispatchEvent(new CustomEvent("q-studio-open", { detail: { title: String(title ?? "") } }));
      } else if (type === "q-studio:problems") for (const p of [problems ?? []].flat()) console.warn(`q-studio: ${p}`);
      else if (type === "q-studio:failed") { console.error(`q-studio: ${why}`); this.dispatchEvent(new CustomEvent("q-studio-error", { detail: { why: String(why ?? "") } })); }
    }
    #fail(why) {
      console.error(`q-studio: ${why}`);
      const p = document.createElement("p");
      p.setAttribute("role", "alert"); p.textContent = "This model could not be shown.";
      this.#frame = null;
      this.shadowRoot.replaceChildren(p);
      this.dispatchEvent(new CustomEvent("q-studio-error", { detail: { why } }));
    }
  }
  customElements.define("q-studio", QStudio);
})();
