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
// The hint of a picture that is drawn anew while a film plays (owner, 2026-12-31). The hint of the
// browser (title) goes away with the element it belongs to; this one is an element of its own. It keeps
// its text and stays until the pointer really moves to another place, or until Esc or a scroll.
// An element asks for it with data-hint: lines of text, of which the first stands out.

const WAIT = 250; // ms before it shows, and before it goes

export function installHints(doc = document) {
  const box = doc.createElement("div");
  box.className = "hintbox"; box.id = "hintbox"; box.hidden = true;
  box.setAttribute("role", "tooltip");
  if ("popover" in box) box.popover = "manual"; // above a dialog too
  doc.body.append(box);
  let text = "", timer = 0, at = [-1, -1], next = null;
  const later = (f) => { clearTimeout(timer); timer = setTimeout(f, WAIT); };
  function hide() {
    clearTimeout(timer); next = null;
    if (box.hidden) return;
    if (box.matches(":popover-open")) box.hidePopover();
    box.hidden = true; text = "";
  }
  function show(words, [x, y]) {
    next = null; text = words;
    box.replaceChildren(...words.split("\n").filter(Boolean).map((l, i) => { const e = doc.createElement(i ? "div" : "b"); e.textContent = l; return e; }));
    box.hidden = false;
    if (box.popover && !box.matches(":popover-open")) box.showPopover();
    const w = box.offsetWidth, h = box.offsetHeight, W = doc.documentElement.clientWidth, H = doc.documentElement.clientHeight;
    box.style.left = `${Math.max(6, Math.min(x + 12, W - w - 6))}px`;
    box.style.top = `${Math.max(6, y + 16 + h > H ? y - h - 10 : y + 16)}px`;
  }
  // The element under the pointer can be a new one after a redraw, while nobody moved: that changes nothing.
  doc.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || (e.clientX === at[0] && e.clientY === at[1])) return;
    at = [e.clientX, e.clientY];
    if (box.contains(e.target)) { clearTimeout(timer); next = null; return; } // the text can be read, and selected
    const want = e.buttons ? null : e.target.closest?.("[data-hint]")?.dataset.hint ?? null;
    if (want === text && want) { clearTimeout(timer); next = null; return; }
    if (want === null) { if (next !== null || !box.hidden) { next = null; later(hide); } return; }
    if (want !== next) { next = want; later(() => show(want, at)); }
  });
  // A finger: a tap shows it, a tap elsewhere ends it.
  doc.addEventListener("click", (e) => {
    if (box.contains(e.target)) return;
    const el = e.pointerType === "touch" ? e.target.closest?.("[data-hint]") : null;
    if (el) show(el.dataset.hint, [e.clientX, e.clientY]); else if (e.pointerType) hide();
  });
  doc.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  doc.addEventListener("scroll", (e) => { if (!box.contains(e.target)) hide(); }, true);
  doc.documentElement.addEventListener("pointerleave", () => { if (!box.hidden || next !== null) later(hide); });
  return { hide };
}
