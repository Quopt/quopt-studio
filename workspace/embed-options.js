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
// The options of a model shown on another website (<q-studio>, ADR-0043; owner, 2026-12-26):
// what each attribute means, which values it takes, and the HTML a site owner pastes.
// Pure functions, tested in tests/embed-options.test.mjs. Used by embed-page.js (the page in
// the frame) and by the tool make_embed_code.

import { asMinutes, MAX_MINUTES, MIN_MINUTES } from "./auto-refresh.js";

// The icons of the side bar by the name a site owner writes, and the page each opens (MODES in ws.js).
export const PAGES = { home: "home", model: "model", all: "overview", data: "data", scenarios: "scenarios", pipeline: "pipeline", notebook: "output", log: "log", run: "run" };
export const ICONS = Object.keys(PAGES);
const CHOICES = { start: ["default", ...ICONS], sidebar: ["on", "off"], topbar: ["on", "off"], view: ["reader", "full", "both"], run: ["on", "off", "auto"], dashboard: ["default", "on", "off"], ai: ["on", "off"], theme: ["auto", "light", "dark"] };
export const DEFAULTS = { start: "default", sidebar: "on", topbar: "on", view: "reader", run: "on", refresh: "default", dashboard: "default", ai: "off", theme: "auto" };
export const DEFAULT_HEIGHT = 700;
export const VERSION = /^(latest|v?\d+(\.\d+){0,3}([-.][0-9a-z]+)*)$/i; // the same as in q-studio.js
// Attributes that q-studio.js itself reads, and those any HTML element may have.
const ELSEWHERE = /^(qs|version|height|title|id|class|style|hidden|lang|dir|slot|part|role|tabindex|data-.*|aria-.*)$/;

/** Attributes as written -> { options, problems }. A wrong value keeps the default and is named. */
export function readOptions(raw = {}) {
  const options = { ...DEFAULTS, hide: [] }, problems = [];
  for (const [key, value] of Object.entries(raw ?? {})) {
    const k = key.toLowerCase(), v = String(value ?? "").trim().toLowerCase();
    if (ELSEWHERE.test(k)) continue;
    const icon = /^icon-(.+)$/.exec(k)?.[1];
    if (icon === "assistant") { if (v !== "off") problems.push(`${k}: the page of the assistant is not on another website; ai="on" shows its question field`); continue; }
    if (icon !== undefined) {
      if (!ICONS.includes(icon)) problems.push(`${k} is not known; the icons are ${ICONS.join(", ")}`);
      else if (v === "off") options.hide.push(icon);
      else if (v !== "on") problems.push(`${k}="${v}" is not on or off`);
    } else if (k === "refresh") {
      if (["default", "off"].includes(v)) options.refresh = v;
      else try { options.refresh = String(asMinutes(v) || "off"); } catch { problems.push(`refresh="${v}" is not default, off or a whole number of minutes from ${MIN_MINUTES} to ${MAX_MINUTES}`); }
    } else if (!Object.hasOwn(CHOICES, k)) problems.push(`${k} is not known`);
    else if (!CHOICES[k].includes(v)) problems.push(`${k}="${v}" is not one of ${CHOICES[k].join(", ")}`);
    else options[k] = v;
  }
  if (options.run === "off" && options.start === "run") { options.start = "default"; problems.push(`start="run" does not go with run="off"`); }
  if (options.dashboard === "on" && options.view === "full") { options.dashboard = "default"; problems.push(`dashboard="on" does not go with view="full"`); }
  if (options.run === "off" && Number(options.refresh) > 0) { options.refresh = "off"; problems.push(`refresh does not go with run="off"`); }
  return { options, problems };
}

/** The pages a visitor cannot open: those without an icon, the page of the assistant, and Run when running is off. */
export function closedPages({ hide = [], run = "on" } = {}) {
  const out = new Set(["prompt", ...hide.map((i) => PAGES[i])]);
  if (run === "off") out.add("run");
  if (out.has("pipeline")) out.add("analysis"); // an answer's pipeline is part of Pipeline
  return out;
}

/** Whether this installation refuses to show models on a host: the host itself or a part of it (a.example.org). */
export function isBlocked(host, blocked = []) {
  const h = String(host ?? "").toLowerCase().replace(/\.$/, "");
  return (Array.isArray(blocked) ? blocked : []).some((b) => { const x = String(b).trim().toLowerCase().replace(/^\*\./, "").replace(/\.$/, ""); return !!x && (h === x || h.endsWith(`.${x}`)); });
}

const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/** The HTML to paste: only what differs from the default is written. */
export function embedCode({ qs, version, height, hide = [], ...rest } = {}, script) {
  if (!String(qs ?? "").trim()) throw new Error("qs is needed: the address of the .qs file on the website");
  const raw = { ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== null)), ...Object.fromEntries(hide.map((i) => [`icon-${i}`, "off"])) };
  const { options, problems } = readOptions(raw);
  if (problems.length) throw new Error(problems.join("; "));
  const h = height === undefined || height === null ? DEFAULT_HEIGHT : Number(height);
  if (!(h >= 200 && h <= 5000)) throw new Error("height is a number of pixels from 200 to 5000");
  if (version && !VERSION.test(version)) throw new Error("version is a release, such as 1.0.0, or latest");
  const out = [["qs", String(qs).trim()], ...(version && version !== "latest" ? [["version", version]] : []), ...Object.keys(DEFAULTS).filter((k) => options[k] !== DEFAULTS[k]).map((k) => [k, options[k]]), ...options.hide.map((i) => [`icon-${i}`, "off"]), ...(h !== DEFAULT_HEIGHT ? [["height", h]] : [])];
  return `<q-studio ${out.map(([k, v]) => `${k}="${attr(v)}"`).join(" ")}></q-studio>\n<script async src="${attr(script)}"></script>`;
}
