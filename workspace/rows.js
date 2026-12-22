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
// The rows of a dataset on the Data page: continuous scrolling, search, filter
// and sort over the whole dataset (owner, 2026-12-22; ROADMAP A42). Only the rows
// in view and a few around them are drawn, so a table of a million rows stays as
// light as one of a hundred. The grid asks a reader for blocks of rows:
//   read({from, count, filter, sort, find, row}) -> {schema, total, shown, index, rows, find, row_at}
// localReader answers for a table in the model file; for every other dataset a
// compute Worker does (python/qstudio/rowview.py), with the same rules
// (tests/rows_cases.json).

const GROUPED = /^-?\d{1,3}(,\d{3})+(\.\d*)?$/;

// Whether a value holds the text: any capitals; a number as it is written, with or without thousands separators.
export function matcher(text) {
  const q = String(text ?? "").trim().toLowerCase();
  const plain = GROUPED.test(q) ? q.replaceAll(",", "") : q;
  return (v) => q !== "" && v !== null && v !== undefined && (typeof v === "number" ? String(v).includes(plain) : String(v).toLowerCase().includes(q));
}

// Positions in sorted order; equal values keep their order, missing values come last.
export function sortOrder(values, descending = false) {
  const gone = (v) => v === null || v === undefined || v === "", dir = descending ? -1 : 1;
  const coll = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  return values.map((_, i) => i).sort((i, j) => {
    const x = values[i], y = values[j];
    if (gone(x) || gone(y)) return gone(x) - gone(y) || i - j;
    return (typeof x === "number" && typeof y === "number" ? x - y : coll.compare(String(x), String(y))) * dir || i - j;
  });
}

// A reader for a table that is in this page. rows() is asked each time, so an edited cell shows;
// the order stays until the filter or the sort changes, so an edited row does not jump away.
export function localReader(columns, rows) {
  let key = null, order = null;
  return async ({ from = 0, count = 0, filter = "", sort = null, find = "", row = null }) => {
    const all = rows(), k = JSON.stringify([filter, sort]);
    if (k !== key) {
      const m = matcher(filter);
      order = filter.trim() ? all.flatMap((r, i) => (r.some(m) ? [i] : [])) : all.map((_, i) => i);
      const c = sort ? columns.findIndex((x) => x.name === sort.col) : -1;
      if (c >= 0) order = sortOrder(order.map((i) => all[i][c]), sort.dir === "desc").map((p) => order[p]);
      key = k;
    }
    const index = order.slice(from, from + count);
    const out = { schema: columns, total: all.length, shown: order.length, from, index, rows: index.map((i) => all[i]) };
    if (find.trim()) { const m = matcher(find), at = order.flatMap((i, p) => (all[i].some(m) ? [p] : [])); out.find = { count: at.length, at }; }
    if (row !== null) { const p = order.indexOf(row); out.row_at = p < 0 ? null : p; }
    return out;
  };
}

// The hit after or before a position; round to the other end. at: positions, ascending.
export function nextHit(at, pos, dir) {
  if (!at.length) return -1;
  let lo = 0, hi = at.length; // the first hit at or after pos
  while (lo < hi) { const m = (lo + hi) >> 1; if (at[m] < pos) lo = m + 1; else hi = m; }
  if (dir < 0) return (lo - 1 + at.length) % at.length;
  if (at[lo] === pos) lo++;
  return lo % at.length;
}

// A browser cannot make a page taller than some tens of millions of pixels, so above
// MAX_HEIGHT the scroll bar stands for the whole dataset by share, while small steps
// (wheel, arrows, Page Down) still move row by row.
export const MAX_HEIGHT = 8_000_000;
export function scrollMap(total, rowH, viewH) {
  const real = total * rowH, height = Math.min(real, MAX_HEIGHT), visible = viewH / rowH;
  const maxTop = Math.max(0, height - viewH), maxPos = Math.max(0, total - visible);
  const scaled = real > MAX_HEIGHT;
  const clamp = (p) => Math.min(maxPos, Math.max(0, p));
  return { height, scaled, visible, maxPos, clamp,
    topOf: (pos) => (scaled ? (maxPos ? (clamp(pos) / maxPos) * maxTop : 0) : clamp(pos) * rowH),
    // The first row in view after scrolling from lastTop (at pos) to top.
    posOf(top, lastTop, pos) {
      if (!scaled) return clamp(top / rowH);
      if (top <= 0) return 0;
      if (top >= maxTop - 1) return maxPos;
      const d = top - lastTop;
      return clamp(Math.abs(d) <= viewH * 1.5 ? pos + d / rowH : (top / maxTop) * maxPos);
    } };
}

const BLOCK = 200; // rows per request
const KEEP = 40; // blocks kept in the page
const AROUND = 20; // rows drawn above and below the view
const ALL = 100; // a table this short is drawn whole

// The grid in `host` (emptied). opts:
//   read       the reader
//   view       {filter, sort, find, pos}: kept by the caller, so the place is found back
//   head       (schema) -> the cells of the header row
//   cells      (row, index, isHit) -> the cells of a row, without the row number; isHit(v) marks a found value
//   onState    ({first, last, shown, total, hit, hits, busy, error, note}) after every change
//   afterDraw  (host) after rows were drawn (to connect the cells)
export function rowGrid(host, { read, view, head, cells, onState = () => {}, afterDraw = () => {} }) {
  host.innerHTML = `<div class="vspace"><table class="prev rowsgrid"><tbody></tbody></table></div>`;
  const space = host.firstElementChild, table = space.firstElementChild, body = table.firstElementChild;
  const st = { blocks: new Map(), schema: null, total: null, shown: 0, pos: view.pos ?? 0, top: 0, rowH: 24, headH: 24, drawn: null,
    hits: null, hitCount: 0, hit: -1, error: null, note: "", finding: false, gen: 0, dead: false };
  const widths = [];
  const viewH = () => Math.max(st.rowH, host.clientHeight - st.headH);
  const map = () => scrollMap(st.shown, st.rowH, viewH());

  // One request at a time: they go to the same Worker, which has the dataset in memory after the first.
  let chain = Promise.resolve();
  const ask = (req) => {
    const gen = st.gen;
    const p = chain.then(() => (st.dead || gen !== st.gen ? null : read({ filter: view.filter ?? "", sort: view.sort ?? null, ...req })));
    chain = p.catch(() => {});
    return p.then((r) => (st.dead || gen !== st.gen ? null : r));
  };
  const fail = (e) => { if (!st.dead) { st.error = e.message; state(); } };
  const take = (r) => {
    st.schema = r.schema; st.total = r.total; st.shown = r.shown;
    if (r.rows) st.blocks.set(r.from / BLOCK, r);
    for (const k of st.blocks.keys()) if (st.blocks.size > KEEP) st.blocks.delete(k); else break; // the oldest first
  };

  let asking = false;
  async function fetchMissing() {
    if (asking) return;
    asking = true;
    try {
      for (;;) { // what is in view now, not what was in view when the scrolling began
        const [a, b] = range(), want = [];
        for (let k = Math.floor(a / BLOCK); k <= Math.floor(Math.max(a, b - 1) / BLOCK); k++) if (!st.blocks.has(k)) want.push(k);
        if (!want.length || st.dead) break;
        const gen = st.gen, r = await ask({ from: want[0] * BLOCK, count: BLOCK });
        if (r) { take(r); draw(true); } else if (gen === st.gen) break;
      }
    } catch (e) { fail(e); } finally { asking = false; }
  }
  function range() {
    if (st.shown <= ALL) return [0, st.shown];
    const m = map();
    return [Math.max(0, Math.floor(st.pos) - AROUND), Math.min(st.shown, Math.ceil(st.pos + m.visible) + AROUND)];
  }
  const rowAt = (p) => { const b = st.blocks.get(Math.floor(p / BLOCK)); return b && p % BLOCK < b.rows.length ? [b.index[p % BLOCK], b.rows[p % BLOCK]] : null; };

  function state() {
    const m = map(), first = st.shown ? Math.floor(st.pos + 0.01) + 1 : 0;
    onState({ first, last: Math.min(st.shown, Math.max(first, Math.floor(st.pos + m.visible + 0.01))), shown: st.shown, total: st.total,
      hit: st.hit, hits: st.hits, hitCount: st.hitCount, finding: st.finding, error: st.error, note: st.note });
  }
  function draw(force = false) {
    if (!st.schema || st.dead) return;
    const [a, b] = range(), m = map();
    const inside = st.drawn && a === st.drawn[0] && b === st.drawn[1];
    const near = st.drawn && Math.floor(st.pos) >= st.drawn[0] + (st.drawn[0] ? 5 : 0) && Math.ceil(st.pos + m.visible) <= st.drawn[1] - (st.drawn[1] < st.shown ? 5 : 0);
    if (force || !(inside || near)) paint(a, b);
    place();
    state();
    fetchMissing();
  }
  function paint(a, b, measure = false) {
    // A cell being edited keeps its place: what was typed is saved first (its change event).
    const f = document.activeElement, at = f && body.contains(f) && f.dataset.r !== undefined ? [f.dataset.r, f.dataset.c, f.selectionStart] : null;
    if (at) f.blur();
    const isHit = matcher(view.find), cur = st.hits?.[st.hit], out = [];
    for (let p = a; p < b; p++) {
      const x = rowAt(p);
      out.push(x ? `<tr aria-rowindex="${p + 2}"${p === cur ? ' class="hit" aria-current="true"' : ""}><th scope="row" class="rn">${x[0] + 1}</th>${cells(x[1], x[0], isHit)}</tr>`
        : `<tr aria-rowindex="${p + 2}" class="wait"><th scope="row" class="rn">…</th><td colspan="${st.schema.length}"></td></tr>`);
    }
    while (body.rows.length > 1) body.deleteRow(-1);
    body.insertAdjacentHTML("beforeend", out.join(""));
    st.drawn = [a, b];
    table.setAttribute("aria-rowcount", st.shown + 1);
    if (measure) { // once, at the top: millions of pixels down a browser rounds positions too much to measure with
      if (b > a) st.rowH = body.rows[1].getBoundingClientRect().height || st.rowH;
      st.headH = body.rows[0].offsetHeight;
    }
    // Columns only grow, so they do not move while the rows go by.
    [...body.rows[0].cells].forEach((c, i) => { const w = Math.ceil(c.getBoundingClientRect().width); if (w > (widths[i] ?? 0)) { widths[i] = w; c.style.minWidth = `${w}px`; } });
    afterDraw(host);
    if (at) { const i = body.querySelector(`[data-r="${at[0]}"][data-c="${at[1]}"]`); i?.focus({ preventScroll: true }); try { i?.setSelectionRange(at[2], at[2]); } catch { /* not a text field */ } }
  }
  function place() {
    const m = map();
    space.style.height = `${m.height + st.headH}px`;
    const start = st.drawn?.[0] ?? 0;
    table.style.top = `${m.scaled ? st.top - (st.pos - start) * st.rowH : start * st.rowH}px`;
  }
  let settle = 0;
  function onScroll() {
    if (st.dead || !st.schema) return;
    const top = host.scrollTop;
    if (Math.abs(top - st.top) < 0.5) return;
    const m = map();
    st.pos = m.posOf(top, st.top, st.pos);
    st.top = top; view.pos = st.pos;
    draw();
    if (m.scaled) { clearTimeout(settle); settle = setTimeout(() => toPos(st.pos), 250); } // the scroll bar back in step with the row
  }
  function toPos(pos) {
    const m = map();
    st.pos = m.clamp(pos); view.pos = st.pos;
    place(); // the height first, so the browser accepts the new position
    host.scrollTop = m.topOf(st.pos);
    st.top = host.scrollTop;
    draw();
  }
  const toRow = (p) => toPos(p - Math.max(0, map().visible / 2 - 1)); // in the middle of the view

  function header() {
    const kept = document.activeElement?.closest?.("[data-sort]")?.dataset.sort;
    body.innerHTML = `<tr aria-rowindex="1"><th scope="col" class="rn">#</th>${head(st.schema)}</tr>`;
    widths.length = 0;
    st.drawn = null;
    if (kept !== undefined) body.querySelector(`[data-sort="${CSS.escape(kept)}"]`)?.focus({ preventScroll: true });
  }
  // Read afresh: the first time, and after another filter or sort.
  async function load(pos = 0) {
    st.gen++; st.blocks.clear(); st.error = null; st.note = ""; st.hits = null; st.hit = -1; st.hitCount = 0;
    host.setAttribute("aria-busy", "true");
    try {
      const r = await ask({ from: Math.floor(Math.max(0, pos) / BLOCK) * BLOCK, count: BLOCK });
      if (!r) return;
      take(r);
      header();
      table.style.top = "0";
      paint(...range(), true);
      toPos(pos);
      if ((view.find ?? "").trim()) await find(view.find, { go: false });
    } catch (e) { fail(e); } finally { if (!st.dead) host.removeAttribute("aria-busy"); }
  }
  let findNo = 0;
  // Search the whole dataset and go to the first hit from the row in view.
  async function find(text, { go = true } = {}) {
    const no = ++findNo;
    view.find = text; st.hits = null; st.hit = -1; st.hitCount = 0; st.note = ""; st.finding = !!text.trim();
    draw(true);
    if (!text.trim()) return;
    try {
      const r = await ask({ find: text });
      if (!r || no !== findNo) return;
      st.hits = r.find.at; st.hitCount = r.find.count; st.finding = false;
      if (go && st.hits.length) goHit(nextHit(st.hits, Math.floor(st.pos) - 1, 1));
      else draw(true);
    } catch (e) { if (no === findNo) { st.finding = false; fail(e); } }
  }
  function goHit(k) {
    st.hit = k;
    const p = st.hits[k];
    if (p < st.pos || p + 1 > st.pos + map().visible) toRow(p);
    draw(true);
    const show = () => {
      const c = body.querySelector("tr.hit td.found");
      if (!c) return false;
      const r = c.getBoundingClientRect(), h = host.getBoundingClientRect(), left = body.rows[0].cells[0].offsetWidth;
      if (r.left < h.left + left || r.right > h.right) host.scrollLeft += r.left - h.left - left - 20;
      return true;
    };
    if (!show()) chain.then(() => setTimeout(show, 30)); // the row is still being read
  }
  const step = (dir) => {
    if (!st.hits?.length) return;
    // From the hit you are at, or from the rows in view after scrolling away from it.
    const p = st.hits[st.hit], inView = p >= Math.floor(st.pos) && p < st.pos + map().visible;
    goHit(inView ? (st.hit + dir + st.hits.length) % st.hits.length : nextHit(st.hits, dir > 0 ? Math.floor(st.pos) - 1 : Math.ceil(st.pos + map().visible), dir));
  };
  // Go to a row by its number (the # column), wherever the filter and the sort put it.
  async function goRow(n) {
    st.note = "";
    try {
      if (st.total !== null && (n < 1 || n > st.total)) { st.note = `There is no row ${n.toLocaleString("en")}; the dataset has ${st.total.toLocaleString("en")}.`; state(); return false; }
      const r = await ask({ row: n - 1 });
      if (!r) return false;
      if (r.row_at === null) { st.note = `Row ${n.toLocaleString("en")} is not among the filtered rows.`; state(); return false; }
      toRow(r.row_at);
      return true;
    } catch (e) { fail(e); return false; }
  }
  const size = new ResizeObserver(() => { if (st.schema && !st.dead) { const m = map(); st.pos = m.clamp(st.pos); draw(true); } });
  host.addEventListener("scroll", onScroll, { passive: true });
  size.observe(host);
  const ready = load(view.pos ?? 0);
  return { ready, find, next: () => step(1), previous: () => step(-1), goRow, reload: () => load(0),
    // The rows changed (a cell was edited): forget them; what is drawn stays.
    changed: () => st.blocks.clear(),
    destroy() { st.dead = true; st.gen++; size.disconnect(); clearTimeout(settle); host.removeEventListener("scroll", onScroll); } };
}
