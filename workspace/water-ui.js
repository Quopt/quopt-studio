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
// The water block on the page (ADR-0047): the film of a flood in 3D, with its buttons, its figures and its
// chart. The settings come from the step of the block, so the sliders of the story steer it: when they
// change, the calculation in compute/water-worker.js starts again and the film goes along as it is made.
// What a landscape is and what the figures say: water.js; the picture itself: water-view.js.
// story-ui.js draws the page.

import * as W from "./water.js";
import { createView } from "./water-view.js";

const TURNS = 10; // of the water wheel, for the whole film
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8], MODES = ["Depth now", "Deepest", "Arrival time"], NAMES = ["depth", "deepest", "arrival"];
const WAIT = 350; // ms a slider stands still before the water is calculated again
const COLOURS = { ink: "#efefef", soft: "#a4adb8", line: "#2b3440", now: "#338ced", before: "#8b95a1", back: "#0d1218" };
const nice = (v) => { const e = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 4, 5, 6, 8, 10].find((q) => q * e >= v) * e; };
const within = (v, a, b) => Math.max(a, Math.min(b, v));

export function createWater(host) {
  const { S, esc } = host;
  let box = null, view = null, film = null, model = null, blockN = "", trouble = "", timer = 0, frame = 0, seen = false, dirty = true, last = 0, sceneOf = null, note = "";
  let playing = true, speed = 1, mode = 0, hover = null, drag = null, turning = null, tipAt = null;
  let moves = false; // what a drag does: move the map, or turn it
  const block = () => (S.model ? host.blocks().find((b) => b.type === "water") ?? null : null);
  const on = () => !!block();
  const el = (q) => box.querySelector(q);
  const still = () => host.embed?.options?.run === "off"; // on a website that shows the model without calculating
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function forget() {
    clearTimeout(timer); cancelAnimationFrame(frame); frame = 0;
    film?.worker?.terminate(); film = null; view?.close(); view = null; watch.disconnect(); box?.remove(); box = null; model = null; sceneOf = null; trouble = note = "";
    playing = !calm(); speed = 1; mode = 0; hover = drag = turning = tipAt = null; seen = false;
  }
  // Nothing is drawn while the film is out of sight.
  const watch = new IntersectionObserver((list) => { seen = list.at(-1).isIntersecting; wake(); });
  const wake = () => { dirty = true; if (!frame && seen) { last = performance.now(); frame = requestAnimationFrame(draw); } };

  // ------------------------------------------------------------ the landscape and its calculation
  async function photo(text) {
    if (typeof text !== "string" || !text) return null;
    const i = new Image(); i.src = `data:image/jpeg;base64,${text}`; await i.decode(); return i;
  }
  async function unpack(land) {
    const layers = await W.unpackLayers(land.layers), bad = W.layersProblem(land, layers);
    if (bad) throw new Error(bad);
    return { land, layers, scene: { nx: land.nx, ny: land.ny, cell: land.cell_m, ground: layers.ground, photo: await photo(land.photo).catch(() => null), view: land.view, streams: layers.streams, start_depth: layers.start_depth, houses: layers.houses } };
  }
  async function open(b) {
    const d = S.model.data[b.landscape], mine = { title: d.title || b.landscape, frames: [], series: [], before: null, run: 0, pos: 0, key: "", places: W.placesOf(d), close: null, closeUp: null };
    film = mine;
    try {
      const got = await unpack(d.landscape);
      if (film !== mine) return;
      Object.assign(mine, got);
      view = createView(el(".wtgl"));
      if (!view) throw new Error("this browser does not offer WebGL2, which the 3D picture needs");
      scene(got.scene, mine.places);
      const { kind, nx, ny, cell_m, hours, frames, rules } = d.landscape, { ground, mask, shore, river, soil_room, start_depth } = got.layers;
      mine.worker = new Worker(new URL("../compute/water-worker.js", import.meta.url), { type: "module" });
      mine.worker.onmessage = ({ data }) => { if (film === mine) take(data); };
      mine.worker.onerror = (e) => { if (film === mine) fail(e.message || "the calculation could not start"); };
      mine.worker.postMessage({ land: { kind, nx, ny, cell_m, hours, frames, rules, layers: { ground, mask, shore, river, soil_room, start_depth } } });
      buttons(); follow();
    } catch (e) { if (film === mine) fail(e.message); }
  }
  function fail(text) { trouble = text; host.log("ERROR", "water", `The water film stopped: ${text}`); state(); }
  // Starts again when the settings of the step are others than those of the film.
  function follow() {
    clearTimeout(timer);
    const b = block(), set = b && film?.worker && !still() ? W.settingsIn(host.tables(), b.step) : null, key = JSON.stringify(set);
    presets();
    if (!set || key === film.key) { state(); return; }
    if (!film.key) start(set, key); else timer = setTimeout(() => { if (film) start(set, key); }, WAIT);
  }
  function start(settings, key) {
    const n = film.land.nx * film.land.ny;
    if (film.series.length > film.land.frames) film.before = film.series;
    Object.assign(film, { settings, key, frames: [], series: [], pos: 0, run: film.run + 1, deepest: new Uint16Array(2 * n), first: new Uint16Array(n) });
    trouble = ""; playing = !calm(); film.worker.postMessage({ id: film.run, settings }); buttons(); state();
  }
  function take({ id, k, error, ...picture }) {
    if (id !== film.run) return;
    if (error) { fail(error); return; }
    film.frames.push(picture.water);
    film.series.push(W.measure(film.land, film.layers, picture, k, film.frames[0], film.deepest, film.first));
    if (whole()) host.announce(`The water film is calculated: ${film.land.hours} hours. ${W.tiles(film.land, film.layers, film.settings, film.series, film.land.frames).map((t) => `${t.value} ${t.label}`).join("; ")}.`);
    if (k === 0) state();
    if (playing || mode || k === 0 || k % 10 === 0 || whole()) wake();
  }
  const whole = () => film?.series.length > film?.land?.frames;
  const now = () => within(film.pos, 0, film.frames.length - 1);

  // ------------------------------------------------------------ the close-up
  // The water in the streets was calculated beforehand for a number of flows; the picture mixes the two around the flow of now.
  const picture = (i) => { const c = film.close.land, n = c.nx * c.ny * 2; return film.close.layers.states.subarray(i * n, i * n + n); };
  const flowNow = () => { const p = now(), a = Math.floor(p), b = Math.min(a + 1, film.series.length - 1), k = p - a; return film.series[a].flow * (1 - k) + film.series[b].flow * k; };
  function worstClose() {
    const c = film.close.land, n = c.nx * c.ny, out = new Uint16Array(2 * n), [i, k] = W.flowAt(c.flows, W.highest(film.series, "flow")), A = picture(i), B = picture(i + 1), states = film.close.layers.states;
    const at = c.flows.map((q) => { const s = film.series.find((x) => x.flow >= q); return s ? Math.max(1, (s.hour / film.land.hours) * 65535) : 0; });
    for (let j = 0; j < n; j++) { out[2 * j] = A[2 * j] * (1 - k) + B[2 * j] * k; if (out[2 * j] > 8) for (let s = 0; s <= i + 1; s++) if (states[(s * n + j) * 2] > 10) { out[2 * j + 1] = at[s] || at[Math.max(0, s - 1)]; break; } }
    return out;
  }
  async function closeUp(show) {
    if (!film?.land?.close_up || show === !!film.close) return;
    const mine = film;
    if (show && !mine.closeUp) { el(".wtclose").textContent = "Loading…"; mine.closeUp = await unpack(mine.land.close_up).catch((e) => { fail(e.message); return null; }); if (film !== mine || !mine.closeUp) return; }
    mine.close = show ? mine.closeUp : null;
    const s = mine.close ?? mine;
    scene(s.scene, mine.close ? W.placesOf({ embedded: s.land.places }) : mine.places); buttons(); state();
  }
  function scene(s, places) {
    sceneOf = s; view.show(s);
    const layer = el(".wtplaces");
    layer.replaceChildren(...places.map((p) => { const d = document.createElement("div"); d.className = "wtplace"; d.textContent = p.name; d.at = p; return d; }));
    tipAt = null; wake();
  }
  // Depth (cm) and speed (cm/s) in a square, now.
  function waterAt(n) {
    if (!film.close) { const f = film.frames[Math.floor(now())]; return [f[2 * n], f[2 * n + 1]]; }
    const [i, k] = W.flowAt(film.close.land.flows, flowNow()), A = picture(i), B = picture(i + 1);
    return [A[2 * n] * (1 - k) + B[2 * n] * k, A[2 * n + 1] * (1 - k) + B[2 * n + 1] * k];
  }

  // ------------------------------------------------------------ drawing
  function draw(ts) {
    frame = 0;
    if (!box || !seen || !view || !film?.frames.length || !sceneOf) return;
    const dt = Math.min(1, Math.max(0, ts - last) / 1000), { land, frames, series } = film;
    last = ts;
    let waits = false;
    if (playing) {
      film.pos = Math.min(film.pos + (dt * speed * land.frames) / (land.view?.seconds ?? 30), land.frames);
      waits = film.pos > frames.length - 1;
      if (waits) film.pos = frames.length - 1;
      if (film.pos >= land.frames) { playing = false; buttons(); }
    }
    if (!playing && !dirty) return;
    dirty = false;
    const p = now(), a = Math.floor(p), b = Math.min(a + 1, frames.length - 1), id = film.run, bank = film.settings.roughness ? (film.settings.roughness / 0.08) ** 0.6 : 1;
    let one = { picture: frames[a], key: `${id}|${a}` }, two = { picture: frames[b], key: `${id}|${b}` }, part = p - a, c = null;
    if (film.close) {
      const [i, k] = W.flowAt(film.close.land.flows, flowNow()), key = `${id}|worst|${mode ? frames.length : 0}`;
      one = { picture: picture(i), key: `flow|${i}` }; two = { picture: picture(i + 1), key: `flow|${i + 1}` }; part = k;
      if (film.worstKey !== key) { film.worst = mode ? worstClose() : picture(0); film.worstKey = key; }
      c = { picture: film.worst, key };
    } else {
      if (mode) for (let i = 0; i < film.first.length; i++) film.deepest[2 * i + 1] = film.first[i] ? Math.min(65535, ((film.first[i] - 1) / land.frames) * 65535) : 0;
      c = { picture: film.deepest, key: `${id}|${mode ? frames.length : "start"}` };
    }
    view.draw({ a: one, b: two, c, part, mode, seconds: ts / 1000, bank });
    labels(); readout(a, waits); chart(); if (tipAt) tip();
    el(".wtwheel g").setAttribute("transform", `rotate(${((p / land.frames) * TURNS * 360).toFixed(1)})`);
    const wheel = el(".wtwheel"); wheel.setAttribute("aria-valuenow", Math.round((p / land.frames) * 100)); wheel.setAttribute("aria-valuetext", `${W.clock(series[a].hour)} hours`);
    if (playing) frame = requestAnimationFrame(draw);
  }
  function labels() {
    const w = el(".wtstage").clientWidth, taken = [];
    for (const d of el(".wtplaces").children) {
      const { x, y } = d.at, i = Math.floor(y) * sceneOf.nx + Math.floor(x), q = view.project(x, y, sceneOf.ground[i] + waterAt(i)[0] / 100), half = d.textContent.length * 3.6 + 6;
      // Two names in the same place would be unreadable: the first of the list stays.
      const show = !!q && q[0] > 30 && q[0] < w - 30 && q[1] > 30 && !taken.some((t) => Math.abs(t[0] - q[0]) < t[2] + half && Math.abs(t[1] - q[1]) < 17);
      d.hidden = !show;
      if (show) { taken.push([...q, half]); d.style.left = `${q[0]}px`; d.style.top = `${q[1]}px`; }
    }
  }
  function readout(a, waits) {
    const { series, land } = film, key = `${film.run}|${a}|${series.length}|${waits}|${!!film.close}`;
    if (key === note) return;
    note = key;
    el(".wtclock").textContent = `${W.clock(series[a].hour)} h`;
    el(".wtprog").textContent = whole() ? "Calculated" : `Calculating ${Math.round(((series.length - 1) / land.frames) * 100)}%${waits ? ", the film waits for it" : ""}`;
    el(".wttiles").replaceChildren(...W.tiles(land, film.layers, film.settings, series, a, film.before, film.close?.land).map((t) => { const d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span"); b.textContent = t.value; s.textContent = t.label; d.append(b, s); return d; }));
  }
  function chart() {
    const c = el(".wtchart"), x = c.getContext("2d"), w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio, { land, series, before } = film, how = W.chartOf(land, film.layers), { key: k } = how;
    if (!w) return;
    if (c.width !== Math.floor(w * r) || c.height !== Math.floor(h * r)) { c.width = Math.floor(w * r); c.height = Math.floor(h * r); }
    x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, h);
    const l = 50, right = 12, narrow = w < 430, top = before && narrow ? 34 : 20, low = 18, high = nice(Math.max(how.least, W.highest([...series, ...(before ?? [])], k) * 1.08)), X = (v) => l + ((w - l - right) * v) / land.hours, Y = (v) => h - low - ((h - top - low) * Math.max(0, v)) / high;
    const line = (a, b, e, f) => { x.beginPath(); x.moveTo(a, b); x.lineTo(e, f); x.stroke(); }, text = (t, a, b, align = "left", colour = COLOURS.soft) => { x.textAlign = align; x.fillStyle = colour; x.fillText(t, a, b); };
    x.font = "12px system-ui, sans-serif"; text(how.title, 8, 12, "left", COLOURS.ink);
    if (before) {
      const at = narrow ? 8 : x.measureText(how.title).width + 28, y = narrow ? 27 : 12;
      x.lineWidth = 2; x.strokeStyle = COLOURS.now; line(at, y - 4, at + 16, y - 4); text("This run", at + 21, y);
      x.strokeStyle = COLOURS.before; x.setLineDash([5, 4]); line(at + 82, y - 4, at + 98, y - 4); x.setLineDash([]); text("Previous run", at + 103, y);
    }
    x.lineWidth = 1; x.strokeStyle = COLOURS.line;
    for (const f of [0, 0.5, 1]) { line(l, Y(high * f), w - right, Y(high * f)); text(W.num(high * f, high < 5 ? 1 : 0), l - 6, Y(high * f) + 4, "right"); }
    const every = [1, 2, 3, 6, 12, 24, 48].find((q) => (w - l - right) / (land.hours / q) > 40) ?? 96;
    for (let q = 0; q <= land.hours; q += every) text(`${q} h`, Math.min(w - 16, X(q)), h - 4, "center");
    if (land.reference && land.reference.value < high) { const y = Y(land.reference.value); x.strokeStyle = COLOURS.soft; x.setLineDash([2, 4]); line(l, y, w - right, y); x.setLineDash([]); text(land.reference.label, w - right, y - 4, "right"); }
    const course = (s, colour, dash) => { x.strokeStyle = colour; x.lineWidth = 2; x.setLineDash(dash); x.beginPath(); s.forEach((q, i) => (i ? x.lineTo(X(q.hour), Y(q[k])) : x.moveTo(X(q.hour), Y(q[k])))); x.stroke(); x.setLineDash([]); };
    if (before) course(before, COLOURS.before, [5, 4]);
    course(series, COLOURS.now, []);
    const s = series[Math.floor(now())];
    x.strokeStyle = COLOURS.ink; x.lineWidth = 1; line(X(s.hour), top - 4, X(s.hour), h - low);
    x.fillStyle = COLOURS.now; x.beginPath(); x.arc(X(s.hour), Y(s[k]), 4.5, 0, 7); x.fill();
    if (hover === null) return;
    const i = within(Math.round(((hover - l) / (w - l - right)) * land.frames), 0, series.length - 1), q = series[i], p = before?.[i], said = `${W.clock(q.hour)} h: ${W.num(q[k], k === "people" ? 0 : 1)} ${how.unit}${p ? ` (previous ${W.num(p[k], k === "people" ? 0 : 1)})` : ""}`, wide = x.measureText(said).width + 12, from = Math.max(0, Math.min(w - wide - 2, X(q.hour) + 6));
    x.strokeStyle = COLOURS.soft; line(X(q.hour), top, X(q.hour), h - low);
    x.fillStyle = COLOURS.back; x.fillRect(from, top, wide, 19); text(said, from + 6, top + 14, "left", COLOURS.ink);
  }
  function tip() {
    const t = el(".wttip"), n = tipAt && film?.frames.length && view ? view.pick(...tipAt, (i) => sceneOf.ground[i] + waterAt(i)[0] / 100) : -1;
    t.hidden = n < 0;
    if (n < 0) return;
    const land = film.close?.land ?? film.land, [depth, fast] = waterAt(n), ground = sceneOf.ground[n], deep = depth / 100, first = film.close ? 0 : film.first[n], out = film.close ? 0 : film.layers.mask[n];
    t.textContent = [`Ground ${W.levelText(land, ground)}`, ...(deep > 0.02 ? [`Water level ${W.levelText(land, ground + deep)}`, `Water ${W.num(deep, 2)} m deep`, `Speed ${W.num(fast / 100, 1)} m/s`] : ["Dry"]), ...(first && !out ? [`Water arrives at ${W.clock(((first - 1) * film.land.hours) / film.land.frames)} h`] : [])].join("\n");
    t.style.left = `${Math.min(el(".wtstage").clientWidth - 180, tipAt[0] + 14)}px`; t.style.top = `${Math.min(el(".wtstage").clientHeight - 90, tipAt[1] + 14)}px`;
  }

  // ------------------------------------------------------------ on the page
  const hold = () => (on() ? `<div data-waterhold></div>` : "");
  function build() {
    const d = document.createElement("div"), paddle = (a) => `<g transform="rotate(${a})"><path d="M0-9V-33" stroke="#8b95a1" stroke-width="2.5"/><path d="M-1-37h11l3 9h-14z" fill="#338ced"/></g>`;
    d.className = "wtbox"; d.setAttribute("role", "group"); d.setAttribute("aria-label", "Film of the water in 3D");
    d.innerHTML = `<div class="wtpresets" role="group" aria-label="Ready-made settings"></div>
      <div class="wtstage"><canvas class="wtgl" tabindex="0" role="img" aria-label="3D map of the water. Drag to turn it, or to move it after Move is chosen. Arrow keys move, Shift with arrow keys turns, + and - zoom."></canvas><div class="wtplaces" aria-hidden="true"></div><div class="wttiles"></div>
        <div class="wttools"><div class="wtviews" role="group" aria-label="What the colours show">${MODES.map((m, i) => `<button data-wtmode="${i}">${m}</button>`).join("")}</div><div class="wtviews" role="group" aria-label="What dragging the map does"><button data-wtdrag="turn" title="Drag to turn the map (Shift or the right button moves it)">Turn</button><button data-wtdrag="move" title="Drag to move the map (Shift or the right button turns it)">Move</button></div><div class="wtzoom"><button data-wt="in" aria-label="Zoom in" title="Zoom in">+</button><button data-wt="out" aria-label="Zoom out" title="Zoom out">−</button><button data-wt="full" aria-label="Full screen" title="Full screen">⛶</button></div></div>
        <div class="wtlow"><button class="wtclose" data-wt="close" hidden></button><span class="wtnote" hidden></span></div><div class="wtlegend"><div></div><div class="wtramp"></div><div class="wtends"><span></span><span></span></div></div><div class="wttip" hidden></div><div class="wtstate" role="status"></div></div>
      <p class="wtfict"><b>${W.NOTICE}</b> Not for safety or planning decisions.</p>
      <div class="wtfoot"><svg class="wtwheel" viewBox="-42 -42 84 84" tabindex="0" role="slider" aria-label="Water wheel: turn it to move through time" aria-valuemin="0" aria-valuemax="100"><title>Turn the wheel to move through time</title><circle r="41" fill="#0d1218"/><g><circle r="27" fill="none" stroke="#a4adb8" stroke-width="3"/>${[0, 45, 90, 135, 180, 225, 270, 315].map(paddle).join("")}<circle r="9" fill="#a4adb8"/><circle r="3" fill="#0d1218"/></g></svg>
        <div class="wtplay"><div><button data-wt="play"></button><button data-wt="start">From start</button></div><div><button data-wt="slower" aria-label="Slower" title="Slower">−</button><output class="wtspeed"></output><button data-wt="faster" aria-label="Faster" title="Faster">+</button></div><div class="wtclock"></div><div class="wtprog"></div></div>
        <canvas class="wtchart" role="img" aria-label="Chart over time. Click it to go to a moment."></canvas></div>`;
    d.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || !film) return;
      if (b.dataset.wtmode !== undefined) setMode(Number(b.dataset.wtmode));
      if (b.dataset.wtdrag) { moves = b.dataset.wtdrag === "move"; buttons(); }
      if (b.dataset.wtpreset !== undefined) preset(block().presets[Number(b.dataset.wtpreset)]);
      const act = { in: () => view?.zoom(0.77), out: () => view?.zoom(1.3), full: () => (document.fullscreenElement === box ? document.exitFullscreen() : box.requestFullscreen?.())?.catch?.(() => {}), close: () => closeUp(!film.close), play: () => play(!playing), start: () => { film.pos = 0; play(true); }, slower: () => setSpeed(-1), faster: () => setSpeed(1) }[b.dataset.wt];
      act?.(); wake();
    });
    const gl = d.querySelector(".wtgl"), wheel = d.querySelector(".wtwheel"), line = d.querySelector(".wtchart"), fingers = new Map();
    gl.addEventListener("pointerdown", (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, move: (e.shiftKey || e.button === 2) !== moves }; gl.setPointerCapture(e.pointerId); tipAt = null; d.querySelector(".wttip").hidden = true; });
    const up = (e) => { fingers.delete(e.pointerId); drag = null; };
    gl.addEventListener("pointerup", up); gl.addEventListener("pointercancel", up);
    gl.addEventListener("contextmenu", (e) => e.preventDefault());
    gl.addEventListener("pointermove", (e) => {
      if (!view) return;
      if (fingers.size === 2 && fingers.has(e.pointerId)) { // two fingers: zoom and move
        const mid = () => { const [a, b] = [...fingers.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])]; }, was = mid();
        fingers.set(e.pointerId, [e.clientX, e.clientY]);
        const is = mid(); view.zoom(was[2] / Math.max(1, is[2])); view.pan(is[0] - was[0], is[1] - was[1]); drag = null;
      } else if (drag) { const x = e.clientX - drag.x, y = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; if (drag.move) view.pan(x, y); else view.turnBy(x, y); }
      else if (e.pointerType === "mouse") tipAt = [e.offsetX, e.offsetY];
      wake();
    });
    gl.addEventListener("click", (e) => { if (e.pointerType && e.pointerType !== "mouse") { tipAt = [e.offsetX, e.offsetY]; wake(); } });
    gl.addEventListener("pointerleave", () => { tipAt = null; d.querySelector(".wttip").hidden = true; });
    // The page scrolls on past the film; the wheel of the mouse zooms once the map was clicked, or with Ctrl.
    gl.addEventListener("wheel", (e) => { if (!view || (document.activeElement !== gl && !e.ctrlKey && document.fullscreenElement !== box)) return; e.preventDefault(); view.zoom(Math.exp(e.deltaY * 0.001)); wake(); }, { passive: false });
    gl.addEventListener("keydown", (e) => { const m = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] }[e.key]; if (!view || !(m || ["+", "=", "-"].includes(e.key))) return; if (m) { if (e.shiftKey) view.turnBy(...m); else view.pan(...m); } else view.zoom(e.key === "-" ? 1.1 : 0.9); e.preventDefault(); wake(); });
    gl.addEventListener("webglcontextlost", (e) => { e.preventDefault(); view = null; if (box === d) state(); });
    gl.addEventListener("webglcontextrestored", () => { if (box !== d || !sceneOf) return; view = createView(gl); view?.show(sceneOf); state(); wake(); });
    // The water wheel: turning it moves through time; let go and the film goes on if it was playing.
    const angle = (e) => { const b = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2); }, turn = (part) => { if (!film?.frames.length) return; film.pos = within(now() + (part * film.land.frames) / TURNS, 0, film.frames.length - 1); wake(); };
    wheel.addEventListener("pointerdown", (e) => { wheel.setPointerCapture(e.pointerId); turning = { at: angle(e), played: playing }; playing = false; });
    wheel.addEventListener("pointermove", (e) => { if (!turning) return; const a = angle(e); let k = a - turning.at; if (k > Math.PI) k -= 2 * Math.PI; if (k < -Math.PI) k += 2 * Math.PI; turning.at = a; turn(k / 2 / Math.PI); });
    const let_go = () => { if (turning) play(turning.played && film?.pos < film?.land.frames); turning = null; };
    wheel.addEventListener("pointerup", let_go); wheel.addEventListener("pointercancel", let_go);
    wheel.addEventListener("keydown", (e) => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 6, PageDown: -6 }[e.key]; if (k && film?.frames.length) { play(false); film.pos = within(Math.round(now()) + k, 0, film.frames.length - 1); e.preventDefault(); wake(); } });
    const seek = (e) => { if (!film?.frames.length) return; film.pos = within(((e.offsetX - 50) / (line.clientWidth - 62)) * film.land.frames, 0, film.frames.length - 1); play(false); };
    line.addEventListener("pointerdown", (e) => { line.setPointerCapture(e.pointerId); seek(e); });
    line.addEventListener("pointermove", (e) => { hover = e.offsetX; if (e.buttons) seek(e); wake(); });
    line.addEventListener("pointerleave", () => { hover = null; wake(); });
    new ResizeObserver(() => { fit(d); wake(); }).observe(d);
    return d;
  }
  const fit = (d) => { d.classList.toggle("narrow", d.clientWidth < 700); };
  // The page is drawn anew at every change; the film stays the same element, or it would start again.
  function place(root) {
    const at = root.querySelector("[data-waterhold]");
    if (!at) { if (box) forget(); return; }
    const b = block(), key = JSON.stringify([b.step, b.landscape]);
    if (model !== S.model || blockN !== key) { const had = model?.id === S.model.id ? { camera: view && !film?.close && blockN === key ? { ...view.camera } : null, speed, mode } : null; forget(); model = S.model; blockN = key; if (had) { speed = had.speed; mode = had.mode; } place.camera = had?.camera; }
    const fresh = !box;
    box ??= build();
    at.replaceWith(box); fit(box);
    if (fresh) { watch.observe(box); buttons(); open(b).then(() => { if (place.camera && view) Object.assign(view.camera, place.camera); }); } else follow();
    wake();
  }
  function state() {
    if (!box) return;
    const text = trouble ? `The film could not be made: ${trouble}.` : still() ? "This website shows the model without calculating, so there is no film here." : !film?.layers ? "Loading the landscape…" : !view ? "The 3D picture was interrupted by the browser." : !film.key ? "The film starts when the model has run." : !film.frames.length ? "The calculation starts…" : "";
    el(".wtstate").textContent = text;
  }
  function presets() {
    if (!box) return;
    const list = block()?.presets ?? [], values = host.choiceValues(), row = el(".wtpresets"), key = JSON.stringify([list, values]);
    if (row.dataset.was === key) return;
    row.dataset.was = key;
    row.innerHTML = list.map((p, i) => `<button data-wtpreset="${i}" aria-pressed="${Object.entries(p.values).every(([k, v]) => Math.abs(values[k] - v) < 1e-9)}">${esc(p.label)}</button>`).join("");
  }
  function buttons() {
    if (!box) return;
    el('[data-wt="play"]').textContent = playing ? "Pause" : "Play";
    el(".wtspeed").textContent = `${{ 0.25: "¼", 0.5: "½" }[speed] ?? speed}× speed`;
    el('[data-wt="slower"]').disabled = speed === SPEEDS[0]; el('[data-wt="faster"]').disabled = speed === SPEEDS.at(-1);
    box.querySelectorAll("[data-wtmode]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.wtmode) === mode)));
    box.querySelectorAll("[data-wtdrag]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.wtdrag === "move") === moves)));
    box.classList.toggle("wtmoves", moves);
    if (!film?.land) return;
    const { land } = film, v = (film.close?.land ?? land).view ?? {}, c = el(".wtclose"), leg = el(".wtlegend"), ends = leg.querySelectorAll(".wtends span"), by = el(".wtnote");
    c.hidden = !land.close_up; c.textContent = film.close ? "Back to the whole map" : `Zoom in on ${land.close_up?.title ?? ""}`;
    by.hidden = !film.close?.land.note; by.textContent = film.close?.land.note ?? "";
    leg.firstElementChild.textContent = ["Water depth", "Deepest water so far", "Hours until the water arrives"][mode];
    leg.querySelector(".wtramp").style.background = mode === 2 ? "linear-gradient(90deg,#b83d08,#ffe0bd)" : v.vivid ? "linear-gradient(90deg,#73ccff,#0d80ff,#002b9e)" : "linear-gradient(90deg,#cce3fd,#519ced,#0e3d7e)";
    ends[0].textContent = mode === 2 ? "0 h" : "0 m"; ends[1].textContent = mode === 2 ? `${land.hours} h` : `${v.deep_m ?? 3} m or more`;
    note = "";
  }
  function play(go) { if (go && film?.pos >= film?.land?.frames) film.pos = 0; playing = !!go; buttons(); wake(); }
  function setSpeed(d) { speed = SPEEDS[within(SPEEDS.indexOf(speed) + d, 0, SPEEDS.length - 1)]; buttons(); }
  function setMode(m) { mode = m; buttons(); wake(); }
  const preset = (p) => Promise.all(Object.entries(p.values).map(([k, v]) => host.choose(k, v)));

  // ------------------------------------------------------------ tools (AI-first)
  const need = () => { if (!on()) throw new Error("this notebook has no water film; add_story_block with type water makes one"); };
  function read() {
    if (!on()) return { text: "This notebook has no water film; add_story_block with type water makes one from a step of the type Water over land and a landscape in the data." };
    const b = block();
    if (!box || !film) return { landscape: b.landscape, text: "Open the notebook (go_notebook) to see the film." };
    if (!film.series.length) return { landscape: film.title, text: el(".wtstate").textContent || "The film starts." };
    return { ...W.waterFacts({ ...film, at: Math.floor(now()), close: film.close?.land ?? null, mode, playing }), speed, places: [...el(".wtplaces").children].map((d) => d.at.name), ...(b.presets?.length ? { presets: b.presets } : {}), ...(film.land.close_up ? { close_up_available: film.land.close_up.title } : {}), ...(trouble ? { trouble } : {}) };
  }
  const yes = (v) => v === true || v === "true" || v === 1;
  async function show({ hour, playing: go, speed: fast, colours, close_up: near, preset: name, place: spot } = {}) {
    need();
    if (!film?.land) throw new Error("the film is not on the page yet; open the notebook first");
    const given = (v) => v !== undefined && v !== null && v !== "";
    if (given(colours) && !NAMES.includes(colours)) throw new Error(`colours is ${NAMES.join(", ")}`);
    if (given(fast) && !SPEEDS.includes(Number(fast))) throw new Error(`speed is ${SPEEDS.join(", ")}`);
    if (given(hour) && !(Number(hour) >= 0 && Number(hour) <= film.land.hours)) throw new Error(`hour is from 0 to ${film.land.hours}`);
    const p = given(name) ? block().presets?.find((x) => x.label.toLowerCase() === String(name).toLowerCase()) : null;
    if (given(name) && !p) throw new Error(`no preset '${name}'; there are ${(block().presets ?? []).map((x) => x.label).join(", ") || "none"}`);
    if (given(near) && !film.land.close_up) throw new Error("this landscape has no close-up");
    const places = () => (sceneOf ? [...el(".wtplaces").children].map((d) => d.at) : []), find = () => places().find((x) => x.name.toLowerCase() === String(spot).trim().toLowerCase());
    if (given(spot) && !given(near) && !find()) throw new Error(`no place '${spot}' on this map; there are ${places().map((x) => x.name).join(", ") || "none"}`);
    if (p) { await preset(p); follow(); }
    if (given(colours)) setMode(NAMES.indexOf(colours));
    if (given(fast)) { speed = Number(fast); buttons(); }
    if (given(near)) await closeUp(yes(near));
    if (given(spot)) { if (!view) throw new Error("the 3D picture is not there now"); const at = find(); if (!at) throw new Error(`no place '${spot}' on this map; there are ${places().map((x) => x.name).join(", ") || "none"}`); view.lookAt(at.x, at.y); }
    if (given(hour)) {
      const k = (Number(hour) / film.land.hours) * film.land.frames;
      if (k > film.frames.length - 1) return { ...read(), next: `Hour ${hour} is not calculated yet; ask again in a moment.` };
      film.pos = k; play(false);
    }
    if (given(go)) play(yes(go));
    wake();
    return read();
  }
  const handlers = { read_water: read, show_water: (p = {}) => show(p) };

  // For a file: the picture as it is now, with its figures.
  function forFile() {
    if (!on()) return null;
    const title = film?.title ?? block().landscape, list = film?.series.length ? W.tiles(film.land, film.layers, film.settings, film.series, Math.floor(now()), null, film.close?.land).map((t) => `${t.value} ${t.label}`) : [], at = film?.series.length ? `, after ${W.clock(film.series[Math.floor(now())].hour)} hours` : "";
    let img = "";
    if (view && film?.frames.length) try { const was = seen; seen = true; dirty = true; cancelAnimationFrame(frame); last = performance.now(); draw(last); seen = was; img = el(".wtgl").toDataURL("image/jpeg", 0.85); } catch { /* without the picture */ }
    return { md: `**${title}**${at}\n\n${list.map((x) => `- ${x}`).join("\n")}\n\n*${W.NOTICE} Not for safety or planning decisions.*`,
      html: `<figure>${img ? `<img alt="${esc(title)}" src="${img}" style="max-width:100%">` : ""}<figcaption><b>${esc(title)}</b>${esc(at)}<ul>${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${esc(W.NOTICE)} Not for safety or planning decisions.</figcaption></figure>` };
  }
  // For the maker, next to the film: the step, the landscape and the ready-made settings.
  const possible = () => W.waterSteps(S.model).length > 0 && W.landscapes(S.model).length > 0;
  const form = (b) => { const pick = (k, list, v) => `<select data-wtf="${k}">${list.map(([id, label]) => `<option value="${esc(id)}"${id === v ? " selected" : ""}>${esc(label)}</option>`).join("")}</select>`;
    return `<details class="wtform small"><summary>Change this film</summary><div data-wtform="${b.n}"><label>Step ${pick("step", W.waterSteps(S.model).map((s) => [s.id, host.stepLabel(s)]), b.step)}</label><label>Landscape ${pick("landscape", W.landscapes(S.model).map((n) => [n, S.model.data[n].title || n]), b.landscape)}</label><label>Buttons above the film, one per line: name, then values for the sliders<textarea data-wtf="presets" rows="3" placeholder="High tide: tide=1.1, wind=20">${esc(W.presetLines(b.presets))}</textarea></label><button data-wtfsave>Save</button></div></details>`; };
  document.addEventListener("click", (e) => {
    const f = e.target.closest?.("[data-wtfsave]")?.closest("[data-wtform]");
    if (f) host.change("edit_story_block", { n: Number(f.dataset.wtform), ...Object.fromEntries([...f.querySelectorAll("[data-wtf]")].map((x) => [x.dataset.wtf, x.value])) });
  });
  return { on, hold, place, follow, forget, form, possible, handlers, forFile };
}
