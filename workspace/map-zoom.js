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
// Zooming in and out on the picture of a map (viz.map; owner, 2027-01-01): with the buttons, the wheel of
// the mouse, two fingers, a drag and the keyboard, and zoom_map for the assistant. Only the viewBox of the
// drawing changes. Circles, lines and texts keep their size on the screen, so circles that lie over each
// other come apart. What is on view is kept here and not in the drawing, because a refresh, a film and the
// full-size view draw the map anew. A file always gets the whole map.

import { mapLabels, pointOf, degreesOf, canPlace } from "./moving.js";

export const MOST = 64; // times larger
const STEP = 1.6, PAN = 0.2;
const num = (v) => Number(v.toFixed(3));

// ------------------------------------------------------------ the arithmetic (no DOM)
// A view is {k, x, y}: how many times larger, and the middle. base: [left, top, width, height] of the whole map.
export function within({ k, x, y }, [l, t, w, h]) {
  k = Math.min(MOST, Math.max(1, k || 1));
  if (k < 1.001) return { k: 1, x: l + w / 2, y: t + h / 2 };
  const mid = (v, from, size) => Math.min(from + size - size / k / 2, Math.max(from + size / k / 2, v));
  return { k, x: mid(x, l, w), y: mid(y, t, h) };
}
export const boxOf = ({ k, x, y }, [, , w, h]) => [x - w / k / 2, y - h / k / 2, w / k, h / k];
// Larger or smaller, where the point (px, py) keeps its place on the screen.
export function zoomAt(view, base, by, px = view.x, py = view.y) {
  const k = Math.min(MOST, Math.max(1, view.k * by)), f = view.k / k;
  return within({ k, x: px + (view.x - px) * f, y: py + (view.y - py) * f }, base);
}
// The view that shows a box [left, top, right, bottom], with some room around it.
export function viewOf([a, b, c, d], base, most = MOST) {
  const k = Math.min(most, base[2] / Math.max(1e-9, (c - a) * 1.3), base[3] / Math.max(1e-9, (d - b) * 1.3));
  return within({ k, x: (a + c) / 2, y: (b + d) / 2 }, base);
}
// The box of a region with its large parts: both islands of New Zealand, but France without Guiana.
export function regionBox(g) {
  const size = (b) => (b[2] - b[0]) * (b[3] - b[1]), all = g.d.split("Z").filter(Boolean).map((p) => p.slice(1).split("L").map((q) => q.split(",").map(Number)).reduce((b, [u, v]) => [Math.min(b[0], u), Math.min(b[1], v), Math.max(b[2], u), Math.max(b[3], v)], [Infinity, Infinity, -Infinity, -Infinity]));
  const most = Math.max(...all.map(size));
  return all.filter((b) => size(b) >= most / 5).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
}
// What a person calls a place: a region by code or name, else the circles that name it (also in their hint), else a part of a region's name.
export function findPlace(words, { geo, dots }) {
  const w = String(words).trim().toLowerCase();
  if (!w) return null;
  const region = (is) => { const g = geo.regions.find((r) => [r.code, r.name, ...(r.alias ?? [])].some((n) => is(String(n).toLowerCase()))); return g ? { name: g.name, box: regionBox(g) } : null; };
  const near = () => { const l = dots.filter((d) => [d.region?.name, d.label, d.hint].some((t) => String(t ?? "").toLowerCase().includes(w)));
    return l.length ? { name: String(words).trim(), circles: l.length, box: [Math.min(...l.map((d) => d.x)), Math.min(...l.map((d) => d.y)), Math.max(...l.map((d) => d.x)), Math.max(...l.map((d) => d.y))] } : null; };
  return region((n) => n === w) ?? near() ?? region((n) => n.includes(w));
}
// The texts at the circles for a map that is k times larger: there is more room then, so more texts fit.
export const labelsHTML = (texts, { width, height, size }, k, esc, fix = (v) => v.toFixed(k > 1 ? 3 : 1)) => mapLabels(texts.map((d) => (d.r ? { ...d, r: d.r / k } : d)), { width, height, size: size / k })
  .map((l) => `<text class="maplabel" text-anchor="${l.anchor}" font-size="${fix(size / k)}">${l.lines.map((t, i) => `<tspan x="${fix(l.x)}" y="${fix(l.y + (i * 1.15 + 0.35) * (size / k))}">${esc(t)}</tspan>`).join("")}</text>`).join("");

// ------------------------------------------------------------ on the page
// esc; model(): the name of the model that is open; say(text): for the screen reader.
export function createMapZoom({ esc, model, say }) {
  // A drawing has a key of its own, with the cell it stands in. The view belongs to the step: a refresh makes a new cell, and two runs are compared on the same part.
  const views = new Map(), maps = new Map(); // step of the model -> view; key of the drawing -> {geo, base, dots, texts, size, step, title, view}
  const drawn = (view) => [...document.querySelectorAll("svg[data-mapkey]")].filter((s) => maps.get(s.dataset.mapkey)?.view === view);
  const viewAt = (key) => within(views.get(maps.get(key).view) ?? { k: 1 }, maps.get(key).base);
  let sweeping = 0; // drawings that left the page are forgotten: a dashboard can refresh for weeks
  const sweep = () => { sweeping ||= setTimeout(() => { sweeping = 0; const here = new Set([...document.querySelectorAll("svg[data-mapkey]")].map((s) => s.dataset.mapkey)); for (const k of maps.keys()) if (!here.has(k)) maps.delete(k); }, 5000); };
  const boxText = (key, v) => boxOf(v, maps.get(key).base).map(num).join(" ");
  const buttons = (v) => `<div class="mapzoom" role="group" aria-label="Zoom the map">
    <button type="button" data-mapzoom="in" title="Zoom in. Also: click the map and turn the mouse wheel, or Ctrl and the wheel. Drag to move." aria-label="Zoom in"${v.k >= MOST ? " disabled" : ""}>+</button><button type="button" data-mapzoom="out" title="Zoom out" aria-label="Zoom out"${v.k <= 1 ? " disabled" : ""}>−</button><button type="button" data-mapzoom="whole" title="Show the whole map" aria-label="Show the whole map"${v.k <= 1 ? " hidden" : ""}>⟲</button></div>`;
  // The drawing of a map, as it was on view: attrs and inner are of mapSvg.
  function picture(key, map, attrs, inner) {
    touch(); sweep();
    maps.set(key, { ...map, view: `${model()}|${map.geo.level}|${map.geo.area ?? map.geo.country ?? map.geo.year}|${map.step}` });
    const v = viewAt(key);
    return `<div class="mapview"><svg viewBox="${boxText(key, v)}" ${attrs.replace('class="', `class="${v.k > 1 ? "zoomed " : ""}`)} data-mapkey="${esc(key)}" data-z="${num(v.k)}" tabindex="-1">${inner}<g class="maplabels">${labelsHTML(map.texts, { ...map.geo, size: map.size }, v.k, esc)}</g></svg>${buttons(v)}</div>`;
  }
  // No inline styles under the CSP: the property goes in by script, also for a drawing that was just put on the page.
  const scale = (svg) => { const z = num(1 / Number(svg.dataset.z || 1)); if (svg.style.getPropertyValue("--z") !== String(z)) svg.style.setProperty("--z", z); };
  new MutationObserver((l) => { for (const m of l) for (const e of m.addedNodes) if (e.nodeType === 1) for (const s of e.matches("svg[data-mapkey]") ? [e] : e.querySelectorAll("svg[data-mapkey]")) scale(s); }).observe(document.documentElement, { childList: true, subtree: true });
  let frame = 0;
  const late = new Set();
  function show(key, view) {
    const map = maps.get(key), was = viewAt(key), v = within(view, map.base);
    if (v.k > 1) views.set(map.view, v); else views.delete(map.view);
    for (const svg of drawn(map.view)) {
      const k = svg.dataset.mapkey, own = viewAt(k);
      svg.setAttribute("viewBox", boxText(k, own)); svg.dataset.z = num(own.k); scale(svg);
      svg.classList.toggle("zoomed", own.k > 1);
      const b = svg.parentElement.querySelector(".mapzoom"), set = (n, prop, on) => { const e = b?.querySelector(`[data-mapzoom="${n}"]`); if (e && e[prop] !== on) { if (on && e === document.activeElement) b.querySelector('[data-mapzoom="in"]').focus({ preventScroll: true }); e[prop] = on; } };
      set("in", "disabled", v.k >= MOST); set("out", "disabled", v.k <= 1); set("whole", "hidden", v.k <= 1);
    }
    if (v.k === was.k) return v;
    late.add(map.view);
    frame ||= requestAnimationFrame(() => { frame = 0; for (const s of [...late].flatMap(drawn)) { const m = maps.get(s.dataset.mapkey); if (m.texts.length) s.querySelector(".maplabels").innerHTML = labelsHTML(m.texts, { ...m.geo, size: m.size }, viewAt(s.dataset.mapkey).k, esc); } late.clear(); });
    return v;
  }
  function press(key, what) {
    const v = viewAt(key), step = (by) => show(key, zoomAt(v, maps.get(key).base, by)), [, , w, h] = boxOf(v, maps.get(key).base), move = (x, y) => show(key, { ...v, x: v.x + x * w * PAN, y: v.y + y * h * PAN });
    const now = { in: () => step(STEP), out: () => step(1 / STEP), whole: () => show(key, { k: 1 }), left: () => move(-1, 0), right: () => move(1, 0), up: () => move(0, -1), down: () => move(0, 1) }[what]();
    if (now.k !== v.k) say(now.k > 1 ? `The map is ${Number(now.k.toFixed(1))} times larger` : "The whole map");
  }
  const at = (svg, x, y) => { const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; };
  const mapOf = (e) => { const s = e.target.closest?.("svg[data-mapkey]"); return s && maps.has(s.dataset.mapkey) ? s : null; };

  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-mapzoom]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    press(b.closest(".mapview").querySelector("svg").dataset.mapkey, b.dataset.mapzoom);
  });
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const svg = e.target.closest?.(".mapview")?.querySelector("svg[data-mapkey]"), what = { "+": "in", "=": "in", "-": "out", 0: "whole", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" }[e.key];
    if (!svg || !what || (/^(left|right|up|down)$/.test(what) && viewAt(svg.dataset.mapkey).k <= 1)) return; // then the arrows scroll the page
    e.preventDefault(); press(svg.dataset.mapkey, what);
  });
  // The page scrolls on past the map: the wheel zooms once the map was clicked, with Ctrl, or at full size.
  document.addEventListener("wheel", (e) => {
    const svg = mapOf(e);
    if (!svg || !(e.ctrlKey || svg.closest(".mapview").contains(document.activeElement) || svg.closest("dialog"))) return;
    const key = svg.dataset.mapkey, v = viewAt(key);
    if (!e.ctrlKey && (e.deltaY > 0 ? v.k <= 1 : v.k >= MOST)) return; // no further: the page scrolls
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1, by = Math.max(-240, Math.min(240, e.deltaY * lines));
    show(key, zoomAt(v, maps.get(key).base, Math.exp(-by * (e.ctrlKey && Math.abs(by) < 50 ? 0.01 : 0.002)), ...at(svg, e.clientX, e.clientY)));
  }, { passive: false });

  // A drag moves a map that is zoomed in. The film can draw the map anew meanwhile, so the scale is taken at the start.
  let held = null;
  const perPixel = (svg) => 1 / svg.getScreenCTM().a;
  document.addEventListener("pointerdown", (e) => {
    const svg = mapOf(e);
    if (!svg || e.pointerType === "touch" || e.button || viewAt(svg.dataset.mapkey).k <= 1) return;
    held = { key: svg.dataset.mapkey, x: e.clientX, y: e.clientY, from: viewAt(svg.dataset.mapkey), px: perPixel(svg), moved: false };
  });
  document.addEventListener("pointermove", (e) => {
    if (!held || !maps.has(held.key) || e.pointerType === "touch") return;
    const dx = e.clientX - held.x, dy = e.clientY - held.y;
    if (!held.moved && Math.hypot(dx, dy) < 4) return;
    if (!held.moved) { held.moved = true; document.documentElement.classList.add("mapdrag"); }
    show(held.key, { ...held.from, x: held.from.x - dx * held.px, y: held.from.y - dy * held.px });
  });
  const drop = () => { held = null; document.documentElement.classList.remove("mapdrag"); };
  document.addEventListener("pointerup", drop); document.addEventListener("pointercancel", drop);

  // Fingers: two zoom and move, one moves a map that is zoomed in (the page scrolls over a whole map).
  let fingers = null, listening = false;
  function touch() {
    if (listening) return;
    listening = true; // only a page with a map pays for a listener that can stop the scroll
    const start = (e) => {
      const svg = mapOf(e), on = svg && [...e.touches].filter((t) => svg.contains(t.target) || t.target.closest?.("svg[data-mapkey]")?.dataset.mapkey === svg.dataset.mapkey);
      fingers = on?.length ? { key: svg.dataset.mapkey, svg, from: viewAt(svg.dataset.mapkey), px: perPixel(svg), n: on.length, ...middle(on), anchor: at(svg, middle(on).x, middle(on).y) } : null;
    };
    const middle = (l) => (l.length > 1 ? { x: (l[0].clientX + l[1].clientX) / 2, y: (l[0].clientY + l[1].clientY) / 2, wide: Math.hypot(l[0].clientX - l[1].clientX, l[0].clientY - l[1].clientY) } : { x: l[0].clientX, y: l[0].clientY, wide: 0 });
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchend", (e) => { if (fingers) { if (e.touches.length) start(e); else fingers = null; } }, { passive: true });
    document.addEventListener("touchcancel", () => { fingers = null; }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      const f = fingers;
      if (!f || !maps.has(f.key) || (f.n < 2 && f.from.k <= 1)) return;
      if (e.cancelable) e.preventDefault();
      const now = middle([...e.touches]), by = f.n > 1 && f.wide ? now.wide / f.wide : 1, z = zoomAt(f.from, maps.get(f.key).base, by, ...f.anchor), px = f.px * (f.from.k / z.k);
      show(f.key, { ...z, x: z.x - (now.x - f.x) * px, y: z.y - (now.y - f.y) * px });
    }, { passive: false });
  }

  // ------------------------------------------------------------ for the assistant
  function facts(key) {
    const m = maps.get(key), v = viewAt(key), [l, t, w, h] = boxOf(v, m.base), on = m.dots.filter((d) => d.x >= l && d.x <= l + w && d.y >= t && d.y <= t + h).sort((a, b) => b.value - a.value);
    const a = canPlace(m.geo) ? degreesOf(m.geo, l, t + h) : null, b = a && degreesOf(m.geo, l + w, t), r = (x) => Number(x.toFixed(2));
    return { step: m.step, ...(m.title ? { title: m.title } : {}), times_larger: Number(v.k.toFixed(1)), ...(v.k <= 1 ? { shows: "the whole map" } : {}), ...(a ? { west: r(a[0]), south: r(a[1]), east: r(b[0]), north: r(b[1]) } : {}),
      ...(m.dots.length ? { circles_on_view: on.length, circles_on_the_map: m.dots.length, highest_on_view: on.slice(0, 5).map((d) => ({ place: d.region?.name ?? "", value: d.value })) } : {}), note: "Only the picture changes: the figures and the model stay as they are." };
  }
  async function zoom({ step = "", zoom: way = "", place = "", lat = null, lon = null, times = null } = {}) {
    const seen = (q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length);
    for (let i = 0; i < 50 && seen(".mapbox").some((b) => !b.querySelector("svg, .errs")); i++) await new Promise((ok) => setTimeout(ok, 100)); // the boundaries are still on their way
    const on = seen("svg[data-mapkey]").filter((s) => maps.has(s.dataset.mapkey)), want = String(step).toLowerCase();
    const names = [...new Set(on.map((s) => maps.get(s.dataset.mapkey).step))];
    if (!on.length) throw new Error("there is no map on this page: run the model, or open the notebook or the dashboard with the map");
    const mine = want ? on.filter((s) => [maps.get(s.dataset.mapkey).step, maps.get(s.dataset.mapkey).title].some((n) => String(n ?? "").toLowerCase() === want)) : on, mid = innerHeight / 2, off = (s) => { const r = s.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - mid); };
    if (!mine.length) throw new Error(`no map of the step ${step} on this page; maps: ${names.join(", ")}`);
    const svg = mine.reduce((a, s) => (s.closest("dialog") || (!a.closest("dialog") && off(s) < off(a)) ? s : a)), key = svg.dataset.mapkey, m = maps.get(key), v = viewAt(key);
    const empty = (x) => x === null || x === undefined || x === "";
    if (!empty(times) && !(Number(times) >= 1)) throw new Error(`times is a number from 1 (the whole map) to ${MOST}`);
    if (empty(lat) !== empty(lon)) throw new Error("give lat and lon together");
    let found = null;
    if (!empty(lat)) {
      if (!canPlace(m.geo)) throw new Error("this map of states or provinces has no latitude and longitude: give a place by its name");
      const [x, y] = pointOf(m.geo, Number(lat), Number(lon)), [l, t, w, h] = m.base;
      if (!(x >= l && x <= l + w && y >= t && y <= t + h)) throw new Error(`latitude ${lat}, longitude ${lon} is not on this map`);
      show(key, { k: empty(times) ? Math.max(v.k, 4) : Number(times), x, y });
    } else if (String(place).trim()) {
      found = findPlace(place, m);
      if (!found) throw new Error(`no region or circle with the name “${place}” on this map: give lat and lon${canPlace(m.geo) ? "" : ", or the name of a state or province"}`);
      const to = viewOf(found.box, m.base, found.circles ? 12 : MOST);
      show(key, empty(times) ? to : { ...to, k: Number(times), x: (found.box[0] + found.box[2]) / 2, y: (found.box[1] + found.box[3]) / 2 });
    } else if (way === "whole") show(key, { k: 1 });
    else if (!empty(times)) show(key, { ...v, k: Number(times) });
    else if (way === "in" || way === "out") show(key, zoomAt(v, m.base, way === "in" ? 2 : 0.5));
    svg.scrollIntoView({ block: "nearest" });
    return { ...(found ? { zoomed_to: found.name } : {}), ...facts(key) };
  }
  // The full-size view: a copy of the drawing, with its buttons.
  const wrap = (svg) => (svg.removeAttribute("style"), svg.dataset.mapkey && maps.has(svg.dataset.mapkey) ? `<div class="mapview">${svg.outerHTML}${buttons(viewAt(svg.dataset.mapkey))}</div>` : svg.outerHTML);
  return { picture, wrap, zoom };
}
