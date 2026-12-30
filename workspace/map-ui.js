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
// The map in a story, on the page (owner, 2026-12-29): the background map of OpenFreeMap, drawn by
// MapLibre GL, with one layer of a map service over it, markers with their names and a legend that
// tells what is on it now. When the map stands still after a move, the model is calculated for what
// is in view; the newest view wins and a calculation that is no longer needed stops.
// What a map block is: map-block.js; how a service is read: map-service.js. story-ui.js draws the page.

import * as Mb from "./map-block.js";
import { sameArea, cleanArea, sizeOf, withArea, mapData, pictureUrl, pageUrl, areaProblem } from "./map-service.js";
import { tileKm } from "./map-overview.js";
import { PLACE_KINDS, tilesOf, tileUrl, placesIn, onlyOnce, inArea } from "./map-places.js";
import { MAPLIBRE_URL } from "../config.js";

export const MAP_HOST = "https://tiles.openfreemap.org";
const STYLE = `${MAP_HOST}/styles/positron`, PLANET = `${MAP_HOST}/planet`;
const ATTRIBUTION = "OpenFreeMap © OpenMapTiles Data from © OpenStreetMap";
const WAIT = 450; // ms the map stands still before the model is calculated
const ASK_FIRST = 150; // blocks: the squares of a larger view are read on a click, not at every move (nothing is refused)
const OUTLINE_KM = 40;

let library = null;
const maplibre = () => (library ??= import(`${MAPLIBRE_URL}maplibre-gl.mjs`).then((m) => {
  if (!document.getElementById("maplibre-css")) { const l = document.createElement("link"); l.id = "maplibre-css"; l.rel = "stylesheet"; l.href = `${MAPLIBRE_URL}maplibre-gl.css`; document.head.appendChild(l); }
  return m;
}).catch((e) => { library = null; throw e; }));

// A marker as a picture for the map: its shape, a white edge and its letter.
function icon({ letter, shape, color }, px = 44) {
  const c = document.createElement("canvas"), g = c.getContext("2d"), m = px / 2, r = m - 4;
  c.width = c.height = px;
  g.beginPath();
  if (shape === "circle") g.arc(m, m, r, 0, 7); else if (shape === "diamond") { g.moveTo(m, 1); g.lineTo(px - 1, m); g.lineTo(m, px - 1); g.lineTo(1, m); g.closePath(); } else g.roundRect(5, 5, px - 10, px - 10, 7);
  g.fillStyle = color; g.fill(); g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.stroke();
  g.fillStyle = "#ffffff"; g.font = `700 ${letter === "+" ? 30 : 20}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(letter, m, m + 1);
  return c;
}

export function createMap(host) {
  const { S, esc } = host;
  let box = null, map = null, lib = null, model = null, layer = null, off = new Set(), opening = null, trouble = "", reload = false, noted = "";
  let view = null, out = null, job = null, part = "", error = "", timer = 0, asked = null, blockN = 0;
  let places = [], placesFor = "", placesText = "", outlineFor = "", listOpen = false, drawn = "";
  const block = () => (S.model ? host.blocks().find((b) => b.type === "map") ?? null : null);
  const on = () => !!block();
  // An allowed host that this page may not reach yet: the page was loaded before the server knew it.
  document.addEventListener("securitypolicyviolation", (e) => {
    if (reload || host.embed?.on || !on() || !hostsOf().some((h) => e.blockedURI.startsWith(`https://${h}/`) && host.allows(`https://${h}/`))) return;
    reload = true; state();
  });
  const layers = () => { const b = block(); return b ? Mb.layersOfBlock(b, S.model) : []; };
  const shown = () => (layer === "" ? null : layers().find((l) => l.data === layer) ?? layers()[0] ?? null);
  const kinds = () => { const b = block(); return b ? Mb.markersOf(b) : []; };
  const width = () => (view ? sizeOf(view).width_km : Infinity);
  const near = (m) => width() <= m.below_km;
  const counted = () => mapData(S.model).some((d) => d.map_service.kind !== "wms");
  const base = () => Mb.areaOf(S.model);
  // The hosts of the maps in this model that are not allowed yet; a person allows them with a click.
  const hostsOf = () => [...new Set(mapData(S.model).flatMap((d) => [d.map_service.address, d.map_service.picture?.address]).filter(Boolean).map((u) => new URL(u).host))];
  const blocked = () => hostsOf().filter((h) => !host.allows(`https://${h}/`));

  function forget() {
    job?.abort(); job = null; clearTimeout(timer);
    out = null; view = null; layer = null; off = new Set(); error = part = trouble = ""; asked = null; places = []; placesFor = outlineFor = drawn = "";
    map?.remove(); map = null; box = null; opening = null; model = null;
  }

  // ------------------------------------------------------------ the model for what is in view
  // The run on show, with the figures of the view. While the first one is calculated: the run itself.
  const over = (run) => (on() && run?.res && out?.base === run.res ? Mb.overRun(run, out) : run);
  // The squares left out of the calculation of a view, and how many parts the shown layer would take.
  function spared(area, force) {
    const used = Mb.upstream(S.model, host.storySteps()), t = shown(), names = [];
    let parts = 0;
    for (const d of mapData(S.model)) {
      if (d.map_service.kind !== "wcs") continue;
      const n = host.toRead(d, area), show = d.name === t?.data, asks = show || S.model.pipeline.steps.some((x) => x.params?.data === d.name && used.has(x.id));
      if (asks && n > ASK_FIRST && !force) parts += n;
      if (!asks || (n > ASK_FIRST && !force)) names.push(d.name);
    }
    return { names, parts };
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(() => follow(), WAIT); };
  // Calculates when the view is another one than that of the figures. force: also a very large layer.
  function follow(force = false) {
    const run = host.shownRun();
    if (!on() || !run?.cell || !counted() || S.running) return Promise.resolve();
    if (blocked().length) { state(); return Promise.resolve(); }
    const area = view ?? base();
    if (!area) return Promise.resolve();
    if (force) asked = area;
    const skip = spared(area, !!asked && sameArea(asked, area)), key = skip.names.join(), had = (x) => !!x && x.base === run.res && sameArea(x.area, area) && x.key === key;
    if (had(out) && !error) { if (job) { job.abort(); job = null; part = ""; refresh(); } return Promise.resolve(); }
    if (had(job)) return job.done;
    job?.abort();
    const mine = Object.assign(new AbortController(), { area, key, base: run.res }), m = S.model;
    job = mine;
    error = ""; part = "Calculating this view…"; state();
    mine.done = host.computeArea(withArea(m, area), { skip: skip.names, signal: mine.signal, onPart: (text) => { if (job === mine) { part = text; state(); } } })
      .catch((e) => (e.name === "AbortError" ? null : { errors: [e.message] }))
      .then((reply) => {
        if (job !== mine || !reply || m !== S.model) return;
        job = null; part = "";
        if (host.shownRun()?.res !== run.res) { later(); return; }
        error = reply.errors ? String(reply.errors[0]) : "";
        if (error) host.log("ERROR", "map", error);
        // After an error the figures of the view before would be wrong here: none are shown.
        out = { base: run.res, area, key, parts: skip.parts, none: !!error, tables: error ? {} : reply.tables, previews: reply.previews, samples: reply.samples, charts: error ? [] : host.series(run.cell.charts ?? [], reply.tables) };
        host.refresh(true); refresh();
        if (!error) host.announce(`Calculated for the area in view, ${wide()}.`);
      });
    return mine.done;
  }
  const wide = () => { if (!view) return ""; const s = sizeOf(view), f = (x) => (x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString("en")); return `${f(s.width_km)} by ${f(s.height_km)} km`; };

  // ------------------------------------------------------------ the map itself
  async function open() {
    const el = box.querySelector(".mpmap");
    try {
      if (!host.allows(`${MAP_HOST}/`)) throw new Error("the map host is not on the list of trusted hosts");
      lib = await maplibre();
      if (!box?.contains(el)) return;
      const a = view ?? base() ?? Mb.WORLD;
      const m = new lib.Map({ container: el, style: STYLE, bounds: [[a.west, a.south], [a.east, a.north]], attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0, minZoom: 1, maxZoom: 18, renderWorldCopies: false });
      map = m;
      m.touchZoomRotate.disableRotation(); m.keyboard.disableRotation();
      m.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
      m.addControl(new lib.FullscreenControl({ container: box }), "top-right");
      m.addControl(new lib.ScaleControl({ unit: "metric" }), "bottom-left");
      m.getCanvas().setAttribute("aria-label", "Map. Arrow keys move it, + and - zoom.");
      m.on("moveend", moved);
      m.on("error", (e) => { const text = String(e.error?.message ?? ""); if (/Failed to fetch|NetworkError|AJAXError/i.test(text)) { trouble = "A part of the map could not be loaded. The background map or the map service may be busy or down."; state(); } if (text.slice(0, 60) !== noted) { noted = text.slice(0, 60); host.log("WARN", "map", text.slice(0, 200)); } });
      m.on("style.load", () => { const t = shown();
        // Names as they are written there (Den Haag, not The Hague), in Latin letters where the map has them.
        for (const l of m.getStyle().layers) if (l.type === "symbol" && /name[:_]/.test(JSON.stringify(l.layout?.["text-field"] ?? ""))) m.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", "name:latin"], ["get", "name"]]);
        drawn = outlineFor = ""; if (t) picture(); marks(); outline(); });
      m.once("load", () => { moved(); });
      const pop = new lib.Popup({ closeButton: false, maxWidth: "280px", offset: 14 });
      const tell = (e) => { const f = e.features?.[0]; if (!f) return; const d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("div"); b.textContent = f.properties.name || f.properties.label; s.textContent = f.properties.name ? f.properties.label : ""; d.append(b, s); pop.setLngLat(f.geometry.coordinates).setDOMContent(d).addTo(m); };
      m.on("mousemove", "qs-places", (e) => { m.getCanvas().style.cursor = "pointer"; tell(e); });
      m.on("mouseleave", "qs-places", () => { m.getCanvas().style.cursor = ""; pop.remove(); });
      m.on("click", "qs-places", tell);
      new ResizeObserver(() => m.resize()).observe(el);
    } catch (e) { trouble = `The map could not be opened: ${e.message}`; host.log("ERROR", "map", trouble); state(); }
  }
  const before = () => map.getStyle().layers.find((l) => l.type === "symbol" && !l.id.startsWith("qs-"))?.id;
  // The picture of the layer lies under the names of streets and places.
  function picture() {
    const t = shown(), key = t && !blocked().includes(new URL(t.picture.address).host) ? `${S.model.id}|${t.data}|${t.picture.layer}` : "";
    if (!map?.isStyleLoaded() && !map?.getStyle()) return;
    if (key === drawn) return;
    if (map.getLayer("qs-layer")) map.removeLayer("qs-layer");
    if (map.getSource("qs-layer")) map.removeSource("qs-layer");
    drawn = key;
    if (!key) return;
    map.addSource("qs-layer", { type: "raster", tiles: [pictureUrl(t.picture)], tileSize: 512 });
    map.addLayer({ id: "qs-layer", type: "raster", source: "qs-layer", paint: { "raster-opacity": 0.6, "raster-resampling": "nearest" } }, map.getLayer("qs-outline") ? "qs-outline" : before());
  }
  async function outline() {
    const name = block()?.outline, ref = S.model?.data?.[name]?.map_service;
    if (!map?.getStyle() || !ref || !view) return;
    if (!map.getSource("qs-outline")) { map.addSource("qs-outline", { type: "geojson", data: { type: "FeatureCollection", features: [] } }); map.addLayer({ id: "qs-outline", type: "line", source: "qs-outline", paint: { "line-color": "#1b2a41", "line-width": 1, "line-opacity": 0.5 } }, before()); }
    const key = width() <= OUTLINE_KM && host.allows(ref.address) ? JSON.stringify(view) : "none";
    if (key === outlineFor) return;
    outlineFor = key;
    if (key === "none") { map.getSource("qs-outline").setData({ type: "FeatureCollection", features: [] }); return; }
    let features = [];
    try { const all = await host.outlines(ref, view); if (all) features = all; else for (let next = pageUrl(ref, view), n = 0; next && n < 20; n++) { const x = await host.io.json(next); features.push(...(x.features ?? [])); const to = ref.kind === "features" && x.links?.find((l) => l.rel === "next")?.href; next = to && x.features?.length ? new URL(to, next).href : null; } }
    catch (e) { host.log("WARN", "map", `The borders could not be read: ${e.message}`); return; }
    if (key === outlineFor) map?.getSource("qs-outline")?.setData({ type: "FeatureCollection", features: features.map((f) => ({ type: "Feature", properties: {}, geometry: f.geometry })) });
  }
  async function marks() {
    if (!map?.getStyle() || !kinds().length || !view) return;
    if (!map.getSource("qs-places")) {
      for (const k of kinds()) if (!map.hasImage(`qs-${k.kind}`)) { const c = icon(k); map.addImage(`qs-${k.kind}`, c.getContext("2d").getImageData(0, 0, c.width, c.height), { pixelRatio: 2 }); }
      map.addSource("qs-places", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      // Names stand next to the markers from close by, as far as there is room; pointing or tapping always gives the name.
      map.addLayer({ id: "qs-places", type: "symbol", source: "qs-places", layout: { "icon-image": ["concat", "qs-", ["get", "kind"]], "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.6, 14, 1],
        "text-field": ["step", ["zoom"], "", 13.5, ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-anchor": "top", "text-offset": [0, 0.95], "text-optional": true, "text-max-width": 9 }, paint: { "text-color": "#111827", "text-halo-color": "#ffffff", "text-halo-width": 1.6 } });
    }
    const want = kinds().filter(near), key = want.length ? JSON.stringify([view, want.map((k) => k.kind)]) : "none";
    if (key !== placesFor) {
      placesFor = key;
      if (key === "none") { places = []; placesText = ""; } else {
        const area = view, found = [];
        try {
          const tile = (await host.io.json(PLANET)).tiles?.[0], todo = tilesOf(area).values();
          placesText = "Looking for places…"; legend();
          await Promise.all(Array.from({ length: 6 }, async () => { for (const t of todo) { if (placesFor !== key) return; const bytes = await host.io.bytes(tileUrl(tile, t)); if (bytes) found.push(...placesIn(new Uint8Array(bytes), t, want.map((k) => k.kind))); } }));
          if (placesFor !== key) return;
          places = onlyOnce(found.filter((p) => inArea(p, area)).sort((a, b) => a.name.localeCompare(b.name))); placesText = "";
        } catch (e) { if (placesFor !== key) return; places = []; placesText = "The places could not be loaded."; placesFor = ""; host.log("WARN", "map", `Places: ${e.message}`); }
      }
    }
    const by = Object.fromEntries(kinds().map((k) => [k.kind, k]));
    map?.getSource("qs-places")?.setData({ type: "FeatureCollection", features: places.filter((p) => !off.has(p.kind)).map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { kind: p.kind, name: p.name, label: by[p.kind].label } })) });
    legend();
  }
  function moved() {
    if (!map) return;
    const b = map.getBounds();
    view = cleanArea({ west: Math.max(-180, b.getWest()), south: Math.max(-85, b.getSouth()), east: Math.min(180, b.getEast()), north: Math.min(85, b.getNorth()) });
    trouble = "";
    legend(); state(); later();
    clearTimeout(marks.timer); marks.timer = setTimeout(() => { marks(); outline(); }, 250);
  }

  // ------------------------------------------------------------ on the page
  const ph = () => (on() ? `<div class="mphold" data-maphold></div>` : "");
  function build() {
    const el = document.createElement("div");
    el.className = "mpbox"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Map with a legend");
    el.innerHTML = `<div class="mpmain"><div class="mptop"></div><div class="mpmap"></div><div class="mpstate" aria-live="polite"></div><div class="mpattr">${ATTRIBUTION.replace("OpenFreeMap", '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>').replace("© OpenMapTiles", '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a>').replace("© OpenStreetMap", '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>')}</div></div><aside class="mpleg" aria-label="Legend"></aside>`;
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.mplayer !== undefined) { setLayer(b.dataset.mplayer); box.querySelector(`[data-mplayer="${CSS.escape(b.dataset.mplayer)}"]`)?.focus(); }
      if (b.dataset.mpallow !== undefined) host.allowHosts(blocked()).then((ok) => { if (ok === "reload") { reload = true; state(); } else if (ok) { drawn = "-"; picture(); refresh(); host.allowed(); } });
      if (b.dataset.mpreload !== undefined) host.reload();
      if (b.dataset.mpgo !== undefined) follow(true);
      if (b.dataset.mpstop !== undefined) { job?.abort(); job = null; part = ""; error = "Stopped. The figures of this view are not calculated."; out = host.shownRun() ? { base: host.shownRun().res, area: view, key: "", none: true, tables: {}, charts: [] } : null; host.refresh(true); refresh(); }
      if (b.dataset.mpagain !== undefined) { error = ""; if (out) out.area = null; follow(true); }
      if (b.dataset.mpplace !== undefined) { const p = places[Number(b.dataset.mpplace)]; map?.easeTo({ center: [p.lon, p.lat], zoom: Math.max(15, map.getZoom()) }); }
      if (b.dataset.mpkeep !== undefined) host.change("keep_map_area", {});
    });
    el.addEventListener("change", (e) => { const k = e.target.dataset?.mpkind; if (k) setMarkers(k, e.target.checked); });
    el.addEventListener("toggle", (e) => { if (e.target.classList?.contains("mplist")) listOpen = e.target.open; }, true);
    return el;
  }
  // The page is drawn anew at every change; the map stays the same element, or it would load again.
  function place(root) {
    const hold = root.querySelector("[data-maphold]");
    if (!hold) return;
    const b = block();
    if (model !== S.model || blockN !== JSON.stringify(b)) { if (model !== S.model) { const keep = model?.id === S.model.id ? view : null; forget(); view = keep; } else { drawn = "-"; placesFor = outlineFor = ""; for (const x of ["qs-places", "qs-outline"]) if (map?.getStyle()) { if (map.getLayer(x)) map.removeLayer(x); if (map.getSource(x)) map.removeSource(x); } } model = S.model; blockN = JSON.stringify(b); }
    box ??= build();
    hold.replaceWith(box);
    if (map) { map.resize(); picture(); marks(); outline(); } else opening ??= open().finally(() => { opening = null; });
    refresh(); later();
  }
  const setText = (el, h) => { if (el && el.dataset.was !== h) { el.innerHTML = h; el.dataset.was = h; } };
  function state() {
    if (!box) return;
    const run = host.shownRun(), hosts = blocked();
    box.parentElement?.classList.toggle("calculating", !!job);
    document.getElementById("story")?.classList.toggle("mpbusy", !!job);
    setText(box.querySelector(".mpstate"), reload ? `<span>Allowed. Reload the page once to use the map services.</span> <button class="primary" data-mpreload>Reload</button>` : hosts.length ? `<span>This map asks ${esc(hosts.join(" and "))} for its layers and figures. The area you look at is sent there.</span> <button class="primary" data-mpallow>Allow ${hosts.length > 1 ? "these hosts" : "this host"}</button>`
      : error ? `<span>${esc(error)}</span> <button data-mpagain>Try again</button>`
        : job ? `<span>${esc(part)}</span> <button data-mpstop>Stop</button>`
          : out?.parts && out.base === run?.res ? `<span>The view is ${esc(wide())}. The figures of “${esc(shown()?.label ?? "")}” take ${out.parts.toLocaleString("en")} parts of the map.</span> <button data-mpgo>Calculate them</button>` : trouble ? `<span>${esc(trouble)}</span>` : "");
  }
  // The rows of a layer: of a step that nothing else reads the run gives a preview or a sample; the few rows of a layer are complete in it.
  const tableOf = (step) => {
    const res = step ? over(host.shownRun())?.res : null, whole = (t) => (t?.rows && (t.num_rows ?? t.rows.length) <= t.rows.length ? t : null);
    return res ? whole(res.tables?.[`${step}.data`]) ?? whole(res.previews?.[`${step}.data`]) ?? whole(res.samples?.[step]) : null;
  };
  const count = (k) => places.filter((p) => p.kind === k).length;
  function legend() {
    if (!box) return;
    const t = shown(), ks = kinds(), all = layers();
    setText(box.querySelector(".mptop"), all.length ? `<div class="mplayers" role="group" aria-label="Map layer">${all.map((l) => `<button data-mplayer="${esc(l.data)}" aria-pressed="${l === t || l.data === t?.data}">${esc(l.label)}</button>`).join("")}<button data-mplayer="" aria-pressed="${!t}">None</button></div>` : "");
    const rows = t ? Mb.legendOf(t, tableOf(t.step)) : [], shares = rows.some((r) => r.share !== null), size = view && sizeOf(view), sum = shares && size ? Mb.summaryOf(tableOf(t.step), size.width_km * size.height_km) : null;
    const seen = ks.filter(near), names = places.filter((p) => !off.has(p.kind)), by = Object.fromEntries(ks.map((k) => [k.kind, k]));
    const el = box.querySelector(".mpleg");
    setText(el, `${t ? `<h3>${esc(t.label)}</h3>${t.note ? `<p>${esc(t.note)}</p>` : ""}${rows.length ? `<div class="mphead"><span>${esc(t.unit)}</span>${shares ? "<span>part of the view</span>" : ""}</div><ul class="mpclasses">${rows.map((r, i) => `<li><span class="mpsw" data-sw="${i}"></span><span>${esc(r.label)}</span><span class="mpn">${esc(Mb.percent(r.share))}</span></li>`).join("")}</ul>` : ""}${sum?.mean != null ? `<p>Average in view: <b>${esc(sum.mean.toLocaleString("en", { maximumFractionDigits: Math.abs(sum.mean) < 100 ? 1 : 0 }))}</b> ${esc(t.unit)}</p>` : ""}${sum && sum.covered < 0.97 ? `<p class="muted">No figures for ${esc(Mb.percent(1 - sum.covered))} of the view.</p>` : ""}` : `<h3>Map</h3><p>No layer is shown.</p>`}
      ${ks.length ? `<h4>Places</h4>${seen.length ? `<ul class="mpkinds">${seen.map((k) => `<li><label><input type="checkbox" data-mpkind="${k.kind}"${off.has(k.kind) ? "" : " checked"}><span class="mpic" data-ic="${k.kind}"></span><span>${esc(k.label)}</span><span class="mpn">${placesText ? "" : count(k.kind)}</span></label></li>`).join("")}</ul>${placesText ? `<p class="muted">${esc(placesText)}</p>` : ""}${names.length ? `<details class="mplist"${listOpen ? " open" : ""}><summary>List of places</summary><ul>${names.map((p) => `<li><button class="lnk" data-mpplace="${places.indexOf(p)}">${esc(p.name || by[p.kind].label)}</button>${p.name ? ` <span class="muted">${esc(by[p.kind].label)}</span>` : ""}</li>`).join("")}</ul></details>` : ""}` : `<p class="muted">Zoom in to a view of ${Math.max(...ks.map((k) => k.below_km))} km or less to see ${esc(ks.map((k) => k.label.toLowerCase()).join(", "))}.</p>`}` : ""}
      <div class="mpfoot">${view ? `<p>In view: ${esc(wide())}</p>` : ""}${beforehand(t) ? `<p>Counted per square of about ${tileKm(beforehand(t).cell_m)} km, on ${esc(beforehand(t).made)}. Zoom in to read the service itself.</p>` : ""}${block()?.outline ? `<p>${width() <= OUTLINE_KM ? `Thin lines: ${esc(S.model.data[block().outline]?.title ?? block().outline)}` : `Borders show from ${OUTLINE_KM} km`}</p>` : ""}${t?.attribution || t?.licence ? `<p>${esc([t.attribution, t.licence].filter(Boolean).join(" · "))}</p>` : ""}${host.reader() ? "" : `<p><button data-mpkeep title="The map opens with what is in view now">Open the map here</button></p>`}</div>`);
    // Colours and pictures are set here: the page allows no style in its HTML.
    el.querySelectorAll("[data-sw]").forEach((x) => { x.style.background = rows[Number(x.dataset.sw)]?.color; });
    el.querySelectorAll("[data-ic]").forEach((x) => { if (!x.firstChild) x.appendChild(icon(by[x.dataset.ic])); });
  }
  const beforehand = (t) => { const d = t && view && mapData(S.model).find((x) => x.name === t.data); const made = d?.map_service.kind === "wcs" ? host.counted(d, view) : null; return made ? { made, cell_m: d.map_service.cell_m } : null; };
  function refresh() { legend(); state(); }

  // ------------------------------------------------------------ choices, also for the tools
  function setLayer(name) {
    if (name && !layers().some((l) => l.data === name)) { const hit = layers().find((l) => l.label.toLowerCase() === String(name).toLowerCase()); if (!hit) throw new Error(`no layer '${name}'; there are ${layers().map((l) => l.data).join(", ") || "none"}`); name = hit.data; }
    layer = name; if (map?.getStyle()) picture(); refresh(); return follow();
  }
  function setMarkers(kind, show) {
    if (!kinds().some((k) => k.kind === kind)) throw new Error(`no markers '${kind}'; there are ${kinds().map((k) => k.kind).join(", ") || "none"}`);
    if (show) off.delete(kind); else off.add(kind);
    if (map) marks(); else legend();
  }
  async function go(p) {
    let a = p;
    if (p.lat != null && p.lon != null && p.west == null) { const w = Number(p.width_km ?? 8), dy = (w * 0.35) / 111.195, dx = w / 2 / (111.195 * Math.cos((p.lat * Math.PI) / 180)); a = { west: p.lon - dx, east: p.lon + dx, south: p.lat - dy, north: p.lat + dy }; }
    const bad = areaProblem(a);
    if (bad) throw new Error(`the area ${bad}; or give lat, lon and width_km`);
    if (opening) await opening;
    if (map) { if (!map.loaded()) await Promise.race([map.once("load"), new Promise((r) => setTimeout(r, 8000))]); map.fitBounds([[a.west, a.south], [a.east, a.north]], { animate: false }); moved(); } else view = cleanArea(a);
    clearTimeout(timer);
    await follow();
    return read();
  }
  function read() {
    if (!on()) return { text: "This notebook has no map; add_story_block with type map makes one." };
    const t = shown(), area = view ?? base(), seen = kinds().filter(near), run = host.shownRun();
    return { area, ...(area ? { size: sizeOf(area) } : {}), layers: layers().map((l) => ({ layer: l.data, label: l.label, shown: l.data === t?.data })), legend: t ? { layer: t.data, unit: t.unit, note: t.note, classes: Mb.legendOf(t, tableOf(t.step)).map((r) => ({ class: r.label, part_of_view: r.share })), source: [t.attribution, t.licence].filter(Boolean).join(" · ") } : null,
      places: seen.length ? seen.map((k) => ({ kind: k.kind, label: k.label, shown: !off.has(k.kind), in_view: count(k.kind), names: places.filter((p) => p.kind === k.kind).slice(0, 15).map((p) => p.name || "(no name)") })) : kinds().length ? "zoom in to see the places" : [],
      figures: !run ? "none: the model has not run yet (run_model)" : error ? `none: ${error}` : job ? "calculating" : out?.parts ? "for this area, without the layer that is shown: it is very large here; the person can press Calculate them" : out?.area ? "for this area" : "for the area in which the model opens", ...(blocked().length ? { needs_permission_for: blocked() } : {}) };
  }
  const handlers = {
    read_map: read,
    set_map_area: (p = {}) => { if (!on()) throw new Error("this notebook has no map"); return go(Object.fromEntries(Object.entries(p).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, Number(v)]))); },
    set_map_layer: async ({ layer: name = "" } = {}) => { if (!on()) throw new Error("this notebook has no map"); await setLayer(name ?? ""); return read(); },
    show_map_places: ({ kind, show = true } = {}) => { if (!on()) throw new Error("this notebook has no map"); setMarkers(kind, show !== false && show !== "false"); return read(); },
    keep_map_area: () => { const a = view ?? base(); if (!on() || !a) throw new Error("there is no map on the page"); return host.changed(host.keepArea(a)); },
  };
  // For a file: a picture of the map as it is, the legend and who made it.
  async function forFile() {
    if (!on()) return null;
    const t = shown(), rows = t ? Mb.legendOf(t, tableOf(t.step)) : [], line = `${ATTRIBUTION}${t?.attribution ? `. ${t.attribution}` : ""}${t?.licence ? ` (${t.licence})` : ""}`;
    let img = "";
    if (map) img = await new Promise((r) => { const quit = setTimeout(() => r(""), 4000); map.once("render", () => { clearTimeout(quit); try { r(map.getCanvas().toDataURL("image/jpeg", 0.85)); } catch { r(""); } }); map.triggerRepaint(); });
    const title = t ? `${t.label}${t.unit ? ` (${t.unit})` : ""}` : "Map";
    return { md: `**${title}**, ${wide()}\n\n${rows.map((r) => `- ${r.label}${r.share === null ? "" : `: ${Mb.percent(r.share)}`}`).join("\n")}\n\n*${line}*`,
      html: `<figure>${img ? `<img alt="${esc(title)}" src="${img}" style="max-width:100%">` : ""}<figcaption><b>${esc(title)}</b>, ${esc(wide())}<ul>${rows.map((r) => `<li>${esc(r.label)}${r.share === null ? "" : `: ${esc(Mb.percent(r.share))}`}</li>`).join("")}</ul>${esc(line)}</figcaption></figure>` };
  }
  // For the maker, next to the map: which layers, which places and which borders.
  const possible = () => mapData(S.model).some((d) => Mb.hasPicture(d));
  function form(b) {
    const all = mapData(S.model), has = new Set((b.layers ?? []).map((l) => l.data)), marks2 = new Set((b.markers ?? []).map((m) => m.kind)), areas = all.filter((d) => ["features", "wfs"].includes(d.map_service.kind));
    return `<details class="mpform small"><summary>Change this map</summary><div data-mpform="${b.n}"><fieldset><legend>Layers</legend>${all.filter((d) => Mb.hasPicture(d)).map((d) => `<label><input type="checkbox" data-mpf="layer" value="${esc(d.name)}"${has.has(d.name) ? " checked" : ""}> ${esc(d.title || d.name)}</label>`).join("") || "none in the data of this model"}</fieldset><fieldset><legend>Places</legend>${Object.entries(PLACE_KINDS).map(([k, [label]]) => `<label><input type="checkbox" data-mpf="marker" value="${k}"${marks2.has(k) ? " checked" : ""}> ${esc(label)}</label>`).join("")}</fieldset>${areas.length ? `<label>Borders of <select data-mpf="outline"><option value="">none</option>${areas.map((d) => `<option value="${esc(d.name)}"${d.name === b.outline ? " selected" : ""}>${esc(d.title || d.name)}</option>`).join("")}</select></label>` : ""} <button data-mpfsave>Save</button></div></details>`;
  }
  document.addEventListener("click", (e) => {
    const f = e.target.closest?.("[data-mpfsave]")?.closest("[data-mpform]");
    if (!f) return;
    const b = block(), picked = (k) => [...f.querySelectorAll(`[data-mpf="${k}"]:checked`)].map((x) => x.value), had = Object.fromEntries((b.markers ?? []).map((m) => [m.kind, m]));
    host.change("edit_story_block", { n: Number(f.dataset.mpform), layers: picked("layer"), markers: picked("marker").map((k) => had[k] ?? { kind: k }), outline: f.querySelector('[data-mpf="outline"]')?.value ?? "" });
  });
  return { on, over, place, possible, form, hold: ph, refresh, forget, follow, handlers, forFile, area: () => (on() ? view ?? base() : null), areaOfFigures: () => (out?.area ?? null), busy: () => job?.done ?? null };
}
