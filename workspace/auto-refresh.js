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
// A model that refreshes itself (ADR-0050; owner, 2027-01-01): every so many minutes its sources are
// asked for newer figures and it calculates again. The maker sets notebook.view.refresh (minutes).
// This module is pure (no DOM, no clock of its own): when the next refresh is due, what stands in
// its way, and the line that says so. The page: dashboard-ui.js.

export const MIN_MINUTES = 1, MAX_MINUTES = 1440;
export const QUIET_MS = 20000; // a person who just clicked or typed is not interrupted
// The minutes of a setting, 0 for none or for a wrong one.
export const minutesOf = (v) => (Number.isInteger(v) && v >= MIN_MINUTES && v <= MAX_MINUTES ? v : 0);
// What a person or a tool typed: minutes, or 0 (also empty, off or false) for never. Throws on anything else.
export function asMinutes(v) {
  if (v === false || v === null || /^\s*(0|off|never|none)?\s*$/i.test(String(v))) return 0;
  const n = minutesOf(Number(v));
  if (!n) throw new Error(`refresh is a whole number of minutes from ${MIN_MINUTES} to ${MAX_MINUTES}, or 0 for never`);
  return n;
}
// How old a local copy may be before its source is asked again: a little less than the interval, so that a copy of the last round always counts as old.
export const maxAge = (minutes) => (minutes ? minutes * 60000 * 0.9 : undefined);

// What the sources of a model give a refresh: {live: names that are read again, stored: in the model file, files: from a computer}.
export function sourcesOf(model) {
  const used = new Set((model?.pipeline?.steps ?? []).map((s) => s?.params?.data).filter((d) => typeof d === "string")), out = { live: [], stored: [], files: [] };
  for (const [name, d] of Object.entries(model?.data ?? {})) if (used.has(name)) out[d?.embedded !== undefined ? "stored" : /^upload:/.test(String(d?.source ?? "")) ? "files" : "live"].push(name);
  return out;
}

// s: {minutes, now, last, shown, paused, off, running, mayStart, hidden, page, touched, editing}
//   last      when the last try ended (ms), or when the saved figures came on show
//   shown     there are figures, of a run here or of the run saved with the model, or the model calculates when it opens
//   mayStart  it ran here with these steps and data, or the model may calculate without a click (calcRefusal)
// Gives {state, due, wait}: state is off, paused, running, first (a person has to run it once), waiting or due.
export function refreshState(s) {
  if (!s.minutes || s.off) return { state: "off" };
  if (s.running) return { state: "running" };
  if (s.paused) return { state: "paused" };
  if (!s.shown || !s.mayStart || s.last == null) return { state: "first" };
  const due = s.last + s.minutes * 60000;
  if (s.now < due) return { state: "waiting", due, wait: due - s.now };
  return { state: "due", due, wait: 0, held: s.hidden ? "the page is not in view" : !s.page ? "another page is open" : s.editing || s.now - (s.touched ?? -Infinity) < QUIET_MS ? "someone is using the page" : null };
}
const two = (n) => String(n).padStart(2, "0");
export const clock = (ms) => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
export const countdown = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`; };
const every = (n) => (n === 1 ? "every minute" : `every ${n} minutes`);
// The line for a person. info: {at: when the figures on show were made, same, failed: {at, why}, stale: [{name, why}], saved: the time text of the saved run}
export function refreshLine(minutes, st, info = {}) {
  const made = info.at ? `Updated ${clock(info.at)}${info.same ? ", nothing new" : ""}` : info.saved ? `Saved figures of ${info.saved}` : "No figures yet";
  const bad = info.failed && !info.at && !info.saved ? `The calculation failed at ${clock(info.failed.at)}: ${String(info.failed.why).replace(/\.$/, "")}` : info.failed ? `Refresh failed at ${clock(info.failed.at)}: ${String(info.failed.why).replace(/\.$/, "")}. These are the figures ${info.at ? `of ${clock(info.at)}` : "from before"}`
    : info.stale?.length ? `${made}, but not renewed: ${info.stale.map((x) => x.name).join(", ")}` : "";
  const next = { off: "", running: "refreshing now…", paused: "paused", first: "run the model once, then it refreshes by itself", waiting: `next in ${countdown(st.wait ?? 0)}`, due: st.held ? `waits: ${st.held}` : "refreshing…" }[st.state];
  return { text: [bad || made, minutes ? `refreshes ${every(minutes)}` : "", next].filter(Boolean).join(" · "), warn: !!bad };
}
