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
// Pictures that follow a moment: the map by region (viz.map) and the kanban board (viz.kanban).
// Their steps write what changed and when; here is found what holds at one moment. Pure (no DOM).

import { dateText, dayOf } from "./charts.js";

const upTo = (m, at) => at === null || at === undefined || m === null || m === undefined || (typeof m === "number" && typeof at === "number" ? m <= at : String(m) <= String(at));
const later = (a, b) => (typeof a === "number" && typeof b === "number" ? a > b : String(a) > String(b));
export const whenText = (v) => (v === null || v === undefined ? "" : typeof v === "string" && dayOf(v) !== null ? dateText(v) : String(v));
export const lastMoment = (rows, i) => { let m = null; for (const r of rows ?? []) if (r[i] !== null && (m === null || later(r[i], m))) m = r[i]; return m; };

// ------------------------------------------------------------ the map
// Where the columns of the map table are: region, value, class, class_label, then moment, group, label and hint when used.
export const mapPlaces = (p = {}) => ({ moment: p.moment ? 4 : -1, group: p.group ? (p.moment ? 5 : 4) : -1, label: p.label ? 4 + !!p.moment + !!p.group : -1, hint: p.hint ? 4 + !!p.moment + !!p.group + !!p.label : -1, place: atPlaces(p) ? 4 + !!p.moment + !!p.group + !!p.label + !!p.hint : -1 });
// With a latitude and a longitude every row is a place of its own: three columns more, latitude, longitude and the number of places on that spot.
export const atPlaces = (p = {}) => !!(p.latitude && p.longitude);
// The raw rows that hold at a moment: per region (and group) the last one, or with hold off only those of the moment itself.
export function mapAt(rows, params = {}, at = null) {
  const { moment, group, place } = mapPlaces(params);
  if (moment < 0) return rows ?? [];
  const when = at ?? lastMoment(rows, moment), last = new Map();
  for (const r of rows ?? []) {
    if (params.hold === false ? String(r[moment]) !== String(when) : !upTo(r[moment], when)) continue;
    const k = JSON.stringify([place < 0 ? r[0] : `${r[place]},${r[place + 1]}`, group < 0 ? null : r[group]]), old = last.get(k);
    if (!old || !later(old[moment], r[moment])) last.set(k, r);
  }
  return [...last.values()].filter((r) => r[1] !== null);
}
// The kinds of circles in the order of their colours: those of the maker first.
export const mapGroups = (rows, params = {}) => { const g = mapPlaces(params).group; return g < 0 ? [] : [...new Set([...(params.group_order ?? []), ...(rows ?? []).map((r) => r[g] ?? "")].map(String))]; };
// A place inside a region for its circle: the middle of its largest part, or of the widest stretch there when that falls outside.
const CENTRES = new WeakMap();
export function centreOf(region) {
  if (CENTRES.has(region)) return CENTRES.get(region);
  let best = null, size = -1;
  for (const part of region.d.split("Z").filter(Boolean)) {
    const pts = part.slice(1).split("L").map((p) => p.split(",").map(Number));
    let a = 0, cx = 0, cy = 0;
    pts.forEach(([x, y], i) => { const [u, v] = pts[(i + 1) % pts.length], k = x * v - u * y; a += k; cx += (x + u) * k; cy += (y + v) * k; });
    if (Math.abs(a) > size) { size = Math.abs(a); best = { pts, at: a ? [cx / (3 * a), cy / (3 * a)] : pts[0] }; }
  }
  const cross = (y) => best.pts.flatMap(([x, v], i) => { const [u, w] = best.pts[(i + 1) % best.pts.length]; return (v > y) !== (w > y) ? [x + ((y - v) * (u - x)) / (w - v)] : []; }).sort((a, b) => a - b);
  let [x, y] = best.at;
  const xs = cross(y), inside = xs.findIndex((v, i) => i % 2 === 0 && v <= x && x <= xs[i + 1]) >= 0;
  if (!inside && xs.length > 1) { let wide = -1; for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > wide) { wide = xs[i + 1] - xs[i]; x = (xs[i] + xs[i + 1]) / 2; } }
  const at = [x, y];
  CENTRES.set(region, at);
  return at;
}
// Circles per region, side by side when there are more: [{x, y, r, group, value, region}]. The area of a circle follows its value.
export function circles(regions, radius) {
  const out = [];
  for (const { region, values } of regions) {
    const [x, y] = centreOf(region), rs = values.map((v) => ({ ...v, r: radius(v.value) })).filter((v) => v.r > 0);
    let left = x - rs.reduce((a, v) => a + v.r, 0);
    for (const v of rs) { out.push({ ...v, x: rs.length > 1 ? left + v.r : x, y, region }); left += 2 * v.r; }
  }
  return out.sort((a, b) => b.r - a.r); // small ones on top
}

// The width of a circle by its value. area: the area follows the value, and nothing or less has no circle. even: from the
// lowest to the highest value every step adds the same width, for a scale such as the magnitude of earthquakes.
// full: the largest circle, smallest: the least that can still be seen.
export function radiusOf(params, low, high, width) {
  const full = width * (atPlaces(params) ? 0.026 : 0.055), smallest = width * (params.sizes === "even" ? 0.0035 : 0.005);
  const radius = params.sizes === "even" ? (v) => (high > low ? smallest + ((full - smallest) * (v - low)) / (high - low) : full / 2)
    : (v) => (v > 0 ? Math.max(smallest, full * Math.sqrt(v / (high > 0 ? high : 1))) : 0);
  return { radius, full };
}
// The degrees at the edges of a drawing: [west, south, east, north] (python/tools/make_geo.py of the workspace).
const EDGES = { world: [-180, -58, 180, 84], europe: [-25, 34, 45, 72], netherlands: [3.2, 50.7, 7.3, 53.6] };
export const canPlace = (geo) => geo.level !== "state";
const edgesOf = (geo) => EDGES[geo.level === "country" ? geo.area : "netherlands"];
// A latitude and longitude as a point of the drawing, and back: [longitude, latitude].
export const pointOf = (geo, lat, lon, [w, s, e, n] = edgesOf(geo)) => [((lon - w) / (e - w)) * geo.width, ((n - lat) / (n - s)) * geo.height];
export const degreesOf = (geo, x, y, [w, s, e, n] = edgesOf(geo)) => [w + (x / geo.width) * (e - w), n - (y / geo.height) * (n - s)];
// Circles at their latitude and longitude: {dots, outside, top, height}. The world map grows where a circle lies
// above or below the land that it draws (near Antarctica); on another map such a place is counted as outside.
export function placed(rows, geo, radius) {
  const world = geo.area === "world", edges = edgesOf(geo), dots = [];
  let outside = 0, top = 0, bottom = geo.height;
  for (const v of rows) {
    const r = radius(v.value), [x, y] = pointOf(geo, v.latitude, v.longitude, edges);
    if (!(r > 0)) continue;
    if (x < 0 || x > geo.width || (!world && (y < 0 || y > geo.height))) { outside += v.places; continue; }
    top = Math.min(top, y - r - 2); bottom = Math.max(bottom, y + r + 2);
    dots.push({ ...v, x, y, r, region: { name: v.region } });
  }
  return { dots: dots.sort((a, b) => b.r - a.r), outside, top: Math.floor(top), height: Math.ceil(bottom - Math.floor(top)) };
}

// The texts at the circles (or, without circles, in the regions): [{x, y, anchor, lines}]. y is the middle of the
// first line. A text stands beside, below or above its circle, where it lies over no other circle or text. Without room
// only the first word of every line is left. The order of the texts decides, not the size of the circles, so a text keeps its place in a film.
export const labelLines = (t) => String(t ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
export function mapLabels(dots, { width, height, size }) {
  const step = size * 1.15, boxes = [], out = [], sort = new Intl.Collator("en", { numeric: true }).compare;
  const round = dots.filter((d) => d.r).map((d) => ({ d, box: [d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r] }));
  const hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const free = (b, own) => b[0] >= 0 && b[1] >= 0 && b[2] <= width && b[3] <= height && !boxes.some((x) => hits(b, x)) && !round.some((x) => x.d !== own && hits(b, x.box));
  for (const d of dots.filter((x) => labelLines(x.label).length).sort((a, b) => sort(a.label, b.label))) {
    const all = labelLines(d.label), short = [all.map((l) => l.split(/\s+/)[0]).join(" ")], r = d.r ?? 0, gap = size * 0.3;
    const places = (lines) => {
      const w = Math.max(...lines.map((l) => l.length)) * size * 0.54, h = lines.length * step, y = d.y - h / 2;
      return (r ? [["start", d.x + r + gap, y], ["end", d.x - r - gap, y], ["middle", d.x, d.y + r + gap / 2], ["middle", d.x, d.y - r - gap / 2 - h]] : [["middle", d.x, y]])
        .map(([anchor, x, top]) => ({ x, y: top + step / 2, anchor, lines, box: [anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2, top, anchor === "start" ? x + w : anchor === "end" ? x : x + w / 2, top + h] }));
    };
    const found = [all, short].flatMap(places).find((p) => free(p.box, d));
    if (found) { const { box, ...text } = found; boxes.push(box); out.push(text); }
  }
  return out;
}

// ------------------------------------------------------------ the kanban board
const named = (t) => { const names = (t?.columns ?? t?.schema?.map((f) => f.name) ?? []); return (r, n) => r[names.indexOf(n)] ?? null; };
const pack = (t, rows = t?.rows) => ({ columns: t?.columns ?? t?.schema?.map((f) => f.name) ?? [], rows: rows ?? [] });
// What stands on the board at a moment: {at, lanes: [{lane, room, columns: [{column, cards, mean_done, amount, list}]}]}.
export function boardAt(board, counts, params = {}, at = null) {
  const timed = !!params.moment, b = named(board), c = named(counts), when = timed ? at ?? lastMoment(counts?.rows, 0) : null;
  const lanes = new Map((params.lanes ?? []).map((l) => [String(l), new Map()])), order = new Map((params.columns ?? []).map((x, i) => [String(x), i]));
  const room = new Map();
  for (const r of board?.rows ?? []) { const l = b(r, "lane") ?? ""; room.set(l, Math.max(room.get(l) ?? 0, b(r, "place"))); }
  for (const r of counts?.rows ?? []) { // a lane shows the columns it uses at any moment, so nothing jumps
    const lane = c(r, "lane") ?? "", col = c(r, "column");
    if (!lanes.has(lane)) lanes.set(lane, new Map());
    if (!order.has(col)) order.set(col, order.size);
    const l = lanes.get(lane);
    if (!l.has(col)) l.set(col, { column: col, cards: 0, mean_done: null, amount: null, list: [], moment: null });
    if (!timed || upTo(r[0], when)) Object.assign(l.get(col), { cards: c(r, "cards"), mean_done: c(r, "mean_done"), amount: c(r, "amount"), moment: timed ? r[0] : null });
  }
  for (const r of board?.rows ?? []) {
    const x = lanes.get(b(r, "lane") ?? "")?.get(b(r, "column"));
    if (x && x.cards && (!timed || r[0] === x.moment)) x.list.push(Object.fromEntries(["card", "title", "note", "done", "owner", "due", "amount", "badge", "mark"].map((n) => [n, b(r, n)])));
  }
  return { at: when, lanes: [...lanes].filter(([, l]) => l.size).map(([lane, l]) => ({ lane, room: room.get(lane) ?? 0, columns: [...l.values()].sort((x, y) => order.get(x.column) - order.get(y.column)).map(({ moment, ...x }) => x) })) };
}
// Only the last moment, small enough to keep with a run in the notebook; every column stays known.
export function boardLast(board, counts, params = {}) {
  if (!params.moment) return { board: pack(board), counts: pack(counts) };
  const c = named(counts), b = named(board), last = new Map();
  for (const r of counts?.rows ?? []) last.set(`${c(r, "lane") ?? ""}\n${c(r, "column")}`, r);
  return { board: pack(board, (board?.rows ?? []).filter((r) => { const k = last.get(`${b(r, "lane") ?? ""}\n${b(r, "column")}`); return k && c(k, "cards") && k[0] === r[0]; })), counts: pack(counts, [...last.values()]) };
}
// late: the due day has passed, when both are dates or both are numbers.
const isLate = (x, today) => { if (x.due === null || x.done >= 100) return false; const n = Number(x.due); return typeof today === "number" ? Number.isFinite(n) && n < today : dayOf(String(x.due)) !== null && dayOf(String(today)) !== null && dayOf(String(x.due)) < dayOf(String(today)); };
const day0 = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export function boardText(state, title = "") {
  const n = state.lanes.reduce((a, l) => a + l.columns.reduce((k, c) => k + c.cards, 0), 0);
  return `Kanban board${title ? ` “${title}”` : ""}${state.at === null ? "" : `, ${whenText(state.at)}`}: ${n} card${n === 1 ? "" : "s"}. ${state.lanes.map((l) => `${l.lane ? `${l.lane}: ` : ""}${l.columns.map((c) => `${c.column} ${c.cards}`).join(", ")}`).join(". ")}.`;
}
// The board as facts for the assistant.
export function boardFacts(state, params = {}) {
  const today = state.at ?? day0();
  return { ...(state.at === null ? {} : { moment: state.at }), lanes: state.lanes.map((l) => ({ ...(l.lane ? { lane: l.lane } : {}), columns: l.columns.map((c) => ({ column: c.column, cards: c.cards, ...(c.mean_done === null ? {} : { mean_done_pct: Math.round(c.mean_done) }), ...(params.amount && c.amount !== null ? { amount: Math.round(c.amount) } : {}),
    ...(c.list.length ? { first: c.list.slice(0, 3).map((x) => ({ card: x.title, ...Object.fromEntries(["done", "owner", "due", "badge"].filter((k) => x[k] !== null).map((k) => [k, x[k]])), ...(isLate(x, today) ? { late: true } : {}) })) } : {}) })) })) };
}
// In a file there is no hint.js: the browser shows the hint there.
export const forFile = (html) => html.replace(/ data-hint="/g, ' title="');
export function boardHTML(state, params = {}, { esc, money }) {
  const today = state.at ?? day0(), text = boardText(state, params.heading);
  const card = (x) => {
    const late = isLate(x, today), done = x.done === null ? null : Math.max(0, Math.min(100, Math.round(x.done)));
    const all = [x.title, x.note, done === null ? "" : `${done}% done`, x.owner ? `by ${x.owner}` : "", x.due === null ? "" : `due ${whenText(x.due)}${late ? ", late" : ""}`, x.badge, x.mark, state.at === null ? "" : `As it was on ${whenText(state.at)}`].filter(Boolean).join("\n");
    const foot = [x.owner ? `<span>${esc(x.owner)}</span>` : "", x.badge ? `<span class="kbbadge">${esc(x.badge)}</span>` : x.due === null ? "" : `<span class="${late ? "kblate" : ""}">${late ? "late, " : ""}due ${esc(whenText(x.due))}</span>`, x.amount === null ? "" : `<span class="kbamt">${esc(`${params.amount_unit ?? ""}${money(x.amount)}`)}</span>`].join("");
    return `<li class="kbcard${x.mark ? " kbmark" : ""}" data-hint="${esc(all)}"><b>${esc(x.title)}</b>${params.note ? `<span class="kbnote">${esc(x.note ?? "")}</span>` : ""}${done === null ? "" : `<progress max="100" value="${done}" aria-label="${done}% done"></progress>`}${foot ? `<span class="kbfoot">${foot}</span>` : ""}</li>`;
  };
  const column = (c, room) => `<div class="kbcol"><div class="kbh"><span>${esc(c.column)}</span><b>${c.cards}</b></div><ul>${c.list.map(card).join("")}${`<li class="kbroom${params.note ? "" : " kbslim"}" aria-hidden="true"></li>`.repeat(Math.max(0, room - c.list.length))}</ul><div class="kbmore">${c.cards > c.list.length ? `${c.cards - c.list.length} more` : ""}</div></div>`;
  return `<div class="chtxt"><p>${esc(text)}</p></div><div class="kanban" role="group" aria-label="${esc(text)}">${state.lanes.map((l) => `${l.lane ? `<div class="kblane">${esc(l.lane)}</div>` : ""}<div class="kbcols" tabindex="0" role="group" aria-label="${esc(l.lane || "Board")}">${l.columns.map((c) => column(c, l.room)).join("")}</div>`).join("")}</div>`;
}
