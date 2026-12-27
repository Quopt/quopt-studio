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
// What the empty page shows while Quopt Studio starts (owner, 2026-12-24): the stage, how far
// it is, and what to do when the app itself does not load. The panel is in workspace.html, so it
// is there before any script. This file imports nothing: it runs while ws.js and the modules it
// imports are still on their way. ws.js reports the later stages and ends it.
// The pure functions are tested in tests/start-progress.test.mjs.

export const STAGES = [
  { id: "app", label: "Loading the app", share: 50 },
  { id: "browser", label: "Checking this browser", share: 5 },
  { id: "steps", label: "Loading the step types", share: 25 },
  { id: "sources", label: "Loading the data sources", share: 10 },
  { id: "model", label: "Opening the model", share: 10 },
];

/** The width of the bar: the stages before this one, and the counted part of this one. Without a
 *  total (the app files) every file still moves it, by less and less, and never past the stage. */
export function percentOf(id, done = 0, total = 0) {
  const i = STAGES.findIndex((s) => s.id === id);
  if (i < 0) return 0;
  const before = STAGES.slice(0, i).reduce((n, s) => n + s.share, 0);
  return Math.round(before + STAGES[i].share * (total > 0 ? Math.min(1, done / total) : 1 - Math.exp(-done / 40)));
}

/** The line under the title. The number of app files is not known ahead, so it has no "of". */
export function lineOf(id, done = 0, total = 0) {
  const label = STAGES.find((s) => s.id === id)?.label ?? "";
  if (total > 0) return `${label}: ${done} of ${total}`;
  return done > 1 ? `${label}: ${done} files` : `${label}…`;
}

/** Follows one start. now() gives milliseconds since the page was asked for; show(state) paints. */
export function createStart(now, show = () => {}) {
  const begun = []; // { id, at } in the order they started
  let ended = null;
  return {
    stage(id, done = 0, total = 0) {
      if (ended !== null) return;
      if (begun.at(-1)?.id !== id) begun.push({ id, at: now() });
      show({ id, line: lineOf(id, done, total), percent: percentOf(id, done, total), counted: done > 0 });
    },
    end() { ended ??= now(); },
    /** For the assistant (tool read_support): how long the start took, and each stage. */
    report() {
      return {
        finished: ended !== null,
        total_ms: Math.round(ended ?? now()),
        stages_ms: Object.fromEntries(begun.map((s, i) => [STAGES.find((x) => x.id === s.id)?.label ?? s.id, Math.round((begun[i + 1]?.at ?? ended ?? now()) - s.at)])), // short: toolText cuts a nested value off
      };
    },
  };
}

const el = (id) => globalThis.document?.getElementById(id);
export const start = createStart(() => performance.now(), ({ line, percent, counted }) => {
  const bar = el("start-bar");
  if (!bar) return;
  el("start-line").textContent = line;
  bar.firstElementChild.style.width = `${percent}%`;
  bar.classList.toggle("busy", !counted);
  bar.setAttribute("aria-valuenow", percent);
});

/** The start is over: the page has its content, or its own message about what is wrong. */
export function endStart() {
  start.end();
  watcher?.disconnect();
  el("start")?.remove();
}

let watcher = null, appLoaded = false;
if (globalThis.document) {
  let files = 0;
  start.stage("app");
  try {
    watcher = new PerformanceObserver((list) => {
      files += list.getEntries().filter((e) => /\.m?js(\?|$)/.test(e.name)).length;
      if (!appLoaded) start.stage("app", files);
    });
    watcher.observe({ type: "resource", buffered: true });
  } catch { /* no count in this browser: the stage alone */ }
  // ws.js or a file it imports did not arrive, or the files do not fit together (an old one that the
  // browser kept, after an update): say so, or the bar would run for ever.
  const failed = (why) => {
    if (appLoaded || !el("start-bar")) return;
    watcher?.disconnect();
    clearInterval(slow);
    el("start-title").textContent = "Quopt Studio could not be loaded";
    el("start-line").textContent = globalThis.isSecureContext ? why : "This page was opened without https, and the app needs it. Change http:// into https:// in the address bar.";
    el("start-bar").remove();
    el("start").setAttribute("role", "alert");
  };
  el("ws-script")?.addEventListener("error", () => failed("A file of the app did not arrive. Check your connection and reload the page."));
  addEventListener("error", () => failed("The files of the app do not fit together. That can happen just after an update. Reload the page with Ctrl+F5 (Cmd+Shift+R on a Mac), or try again in ten minutes."));
  // A file that never arrives gives no error at all.
  let seen = -1;
  const slow = setInterval(() => {
    if (appLoaded || !el("start-line")) { clearInterval(slow); return; }
    if (files === seen) el("start-line").textContent = `Still loading the app (${files} files). This takes longer than usual: check your connection, or reload the page.`;
    seen = files;
  }, 15000);
}
/** ws.js runs: the count of app files stops, the stages of boot() follow. */
export function appIsLoaded() { appLoaded = true; watcher?.disconnect(); }
