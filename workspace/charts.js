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
// Chart types that draw one chart of several columns (owner, 2026-12-20: support the
// basic chart types of Chart.js, plus a band/fan chart, heatmap, pyramid and waterfall).
// Plain SVG strings like the other charts, so text mode, ⤢ full size, hover (a <title>
// per mark) and export keep working; colours come from classes (k0–k7 in ws.css), never
// inline styles (CSP). Pure, no DOM; tested in Node: tests/charts.test.mjs.
//
// render(type, {xs, series, col, has, params}) → {svg, text, legend}
//   xs:     the x values (numbers or text), one per row
//   series: [{name, title, ys}] the shown columns, in order
//   col(n): the values of any column of the table; has(n): whether it is there

// Small multiples draw one chart per column; every other type draws one chart.
export const SMALL = new Set(["line", "step", "area", "bar", "scatter"]);
// Types whose x is a category (text is fine); the others need numbers on the x axis.
export const TEXT_X = new Set(["bar", "column", "stacked_bar", "floating_bar", "combo", "radar", "pie", "doughnut", "polar", "heatmap", "pyramid", "waterfall", "pictogram"]);
export const TYPES = ["line", "step", "area", "bar", "scatter", "lines", "column", "stacked_bar", "stacked_area", "floating_bar", "band", "bubble", "combo", "radar", "pie", "doughnut", "polar", "heatmap", "pyramid", "waterfall", "pictogram"];
export const TYPE_NAMES = { line: "lines", step: "stepped lines", area: "filled areas", bar: "bars", scatter: "dots", lines: "lines in one chart", column: "vertical bars", stacked_bar: "stacked bars",
  stacked_area: "stacked areas", floating_bar: "floating bars", band: "a line with its uncertainty band", bubble: "bubbles", combo: "bars with lines", radar: "a radar chart", pie: "a pie chart",
  doughnut: "a doughnut chart", polar: "a polar area chart", heatmap: "a heatmap", pyramid: "a pyramid", waterfall: "a waterfall chart", pictogram: "little figures" };
export const TEXT_ON_AXIS = "The names along the bottom are text, and this chart needs numbers or dates there. Choose bars or a pie, or another column along the bottom.";
// How a chart of a run with scenarios is drawn (owner, 2026-12-24). Over time, or over numbers, it is
// lines: the base and the scenarios. Names along the bottom, such as age groups, have no place on a line:
// bars become vertical bars per name for the base and the scenarios ("columns"); another type, and a chart
// the scenarios do not change, is drawn as it is, with the figures of the base ("own").
// ch: {type, rows: [[x, ...]], cols}; scenarios: the rows of the same chart in each scenario.
export function scenarioView(ch, scenarios) {
  if (ch.type === "pictogram" || ch.params?.moment) return "own"; // one moment at a time: no line over it
  const xs = ch.rows.map((r) => r[0]);
  const names = xs.some((v) => typeof v === "string" && v !== "" && !Number.isFinite(Number(v))) && !dateAxis(xs);
  if (!names) return "lines";
  const width = ch.cols.length + 1, same = (rows) => JSON.stringify(rows.map((r) => r.slice(0, width))) === JSON.stringify(ch.rows.map((r) => r.slice(0, width)));
  return ["bar", "column"].includes(ch.type) && scenarios.some((rows) => !same(rows)) ? "columns" : "own";
}
// The title of a chart without one: what it shows once the rows are put together, else its type.
const CALC_NAMES = { mean: "average", sum: "total", min: "lowest", max: "highest", median: "middle value", count: "number" };
export function autoTitle(p = {}, cd = null) {
  if (!p.per || !p.primary?.length) return TYPE_NAMES[p.type] ?? TYPE_NAMES.line;
  const what = p.primary.map((n) => cd?.title?.(n) ?? n).join(" and ");
  return `${what}, ${["band", "floating_bar"].includes(p.type) && !p.low ? "lowest to highest" : CALC_NAMES[p.calc ?? "mean"]} per ${p.per === "value" ? cd?.readable?.[p.x] ?? String(p.x ?? "value").replace(/_/g, " ") : p.per}`;
}
const K = 8; // categorical colours

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ok = (v) => v !== null && v !== undefined && Number.isFinite(v);
export function num(v) {
  if (!ok(v)) return "–";
  const a = Math.abs(v);
  if (a >= 1e9) return `${+(v / 1e9).toPrecision(3)}bn`;
  if (a >= 1e6) return `${+(v / 1e6).toPrecision(3)}m`;
  if (a >= 1e4) return `${+(v / 1e3).toPrecision(3)}k`;
  if (a >= 100 || Number.isInteger(v)) return String(Math.round(v));
  return String(+v.toPrecision(3));
}
// ------------------------------------------------------------ dates on the x axis (owner, 2026-12-23)
// The chart step writes dates as text that sorts in time order: 2025, 2025-Q1, 2025-03,
// 2025-W05, 2025-03-31. On a time axis they are days since 1970-01-01 (UTC).
const DAY = 864e5, MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utc = (y, m = 0, d = 1) => { const t = new Date(0); t.setUTCFullYear(y, m, d); return Math.round(t.getTime() / DAY); };
export function dayOf(v) {
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(\d{4})(?:-Q([1-4])|-W(\d{2})|-(\d{2})(?:-(\d{2})(?:[T ][\d:.]+Z?)?)?)?$/) ?? v.trim().match(/^((?:1[5-9]|20|21)\d{2})()()(\d{2})(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  if (m[2]) return utc(y, 3 * Number(m[2]) - 3);
  if (m[3]) { const j4 = utc(y, 0, 4), wd = (new Date(j4 * DAY).getUTCDay() + 6) % 7; return Number(m[3]) >= 1 && Number(m[3]) <= 53 ? j4 - wd + 7 * (Number(m[3]) - 1) : null; }
  if (!m[4]) return utc(y);
  const mo = Number(m[4]) - 1, d = Number(m[5] ?? 1);
  if (mo < 0 || mo > 11 || d < 1) return null;
  const t = utc(y, mo, d);
  return new Date(t * DAY).getUTCMonth() === mo ? t : null;
}
// {nums, fmt, ticks} for x values that are all dates written as text, else null.
export function dateAxis(xs) {
  const seen = xs.filter((v) => v !== null && v !== undefined && v !== "");
  if (!seen.length || seen.some((v) => typeof v !== "string")) return null;
  const nums = xs.map((v) => (v === null || v === undefined || v === "" ? null : dayOf(v)));
  if (nums.filter((v) => v !== null).length !== seen.length) return null;
  const text = new Map(nums.map((n, i) => [n, dateText(String(xs[i]))]));
  return { nums, fmt: (n) => text.get(n) ?? dateText(new Date(Math.round(n) * DAY).toISOString().slice(0, 10)), ticks: dateTicks };
}
// 2025-03-31 as 31 Mar 2025, 2025-03 as Mar 2025, 2025-W05 as week 5 of 2025, 2025-Q1 as Q1 2025.
export function dateText(v) {
  const m = String(v).match(/^(\d{4})(?:-Q([1-4])|-W(\d{2})|-?(\d{2})(?:-?(\d{2}))?)?/);
  if (!m) return String(v);
  if (m[2]) return `Q${m[2]} ${m[1]}`;
  if (m[3]) return `week ${Number(m[3])} of ${m[1]}`;
  if (!m[4]) return m[1];
  return `${m[5] ? `${Number(m[5])} ` : ""}${MONTHS[Number(m[4]) - 1]} ${m[1]}`;
}
// About n marks at the start of a day, week, month, quarter or year: [{v, text}].
export function dateTicks(lo, hi, n = 5) {
  const span = Math.max(1, hi - lo), out = [], a = new Date(lo * DAY), y0 = a.getUTCFullYear();
  if (span / n < 25) {
    const step = [1, 2, 7, 14].find((s) => span / s <= n + 1) ?? 28;
    for (let v = Math.ceil(lo); v <= hi; v += step) { const d = new Date(v * DAY); out.push({ v, text: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` }); }
    return out;
  }
  const step = [1, 2, 3, 6, 12].find((s) => span / (30.4 * s) <= n + 1) ?? 12 * ([2, 5, 10, 20, 50, 100].find((s) => span / (365.25 * s) <= n + 1) ?? 200);
  const first = Math.ceil((y0 * 12 + a.getUTCMonth()) / step) * step;
  for (let k = first; ; k += step) {
    const v = utc(Math.floor(k / 12), k % 12);
    if (v > hi) return out;
    if (v >= lo) out.push({ v, text: step >= 12 ? String(Math.floor(k / 12)) : `${MONTHS[k % 12]} ${Math.floor(k / 12)}` });
  }
}
// Own colours by name (the parameter colours of the chart step); the order is that of kf0–kf7.
export const COLOURS = ["blue", "orange", "green", "purple", "pink", "teal", "brown", "grey"];
export function colourMap(list) {
  return new Map((Array.isArray(list) ? list : []).filter((c) => c?.name && COLOURS.includes(c.colour)).map((c) => [String(c.name), COLOURS.indexOf(c.colour)]));
}
let OWN = new Map(), START = ""; // colours and axis_start of the chart being drawn, set by render
const kc = (name, k) => OWN.get(String(name)) ?? k % K;
let AT = null; // the moment to mark on the x axis (the time bar of the notebook), set by render
let AXIS = null; // the time axis of the chart being drawn (render sets it), else null
const lab = (x) => (typeof x === "number" ? (AXIS ? AXIS.fmt(x) : num(x)) : typeof x === "string" && x.includes("-") && dayOf(x) !== null ? dateText(x) : String(x ?? ""));
// "on 3 Jan 2025", "in Jan 2025", "in 1990".
export const onOrIn = (text) => (/^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(text) ? `on ${text}` : `in ${text}`);
const when = (x) => onOrIn(lab(x));
const cut = (t, n = 10) => { const s = lab(t); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const f1 = (v) => v.toFixed(1);
const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const pct = (v, sum) => Math.round((100 * v) / (sum || 1));
// About n round ticks between lo and hi.
export function ticks(lo, hi, n = 4) {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  return out;
}
// The value range of an axis, from zero unless zero = false, widened to round ticks.
function range(vals, zero = true) {
  const v = vals.filter(ok);
  let lo = v.length ? Math.min(...v) : 0, hi = v.length ? Math.max(...v) : 1;
  if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  if (hi === lo) hi = lo + 1;
  const t0 = ticks(lo, hi), step = t0.length > 1 ? t0[1] - t0[0] : hi - lo; // widen to the next round tick
  const t = ticks(Math.floor(lo / step + 1e-9) * step, Math.ceil(hi / step - 1e-9) * step);
  return { lo: Math.min(lo, t[0]), hi: Math.max(hi, t.at(-1)), t };
}
const legendOf = (items) => `<div class="chlegend small">${items.map(([cls, name, mark = "sq"]) => `<span class="lg"><i class="${mark} ${cls}"></i>${esc(name)}</span>`).join("")}</div>`;
const best = (xs, ys, better) => ys.reduce((b, v, j) => (ok(v) && (b < 0 || better(v, ys[b])) ? j : b), -1);

// ------------------------------------------------------------ frame and axes
const W = 480, H = 240;
const frame = ({ y2 = false, cats = false } = {}) => ({ W, H, P: { l: 46, r: y2 ? 46 : 14, t: 12, b: cats ? 30 : 26 } });
function yAxis(f, r, side = "l") {
  const { P } = f, y = (v) => H - P.b - ((v - r.lo) / (r.hi - r.lo)) * (H - P.t - P.b);
  const tx = side === "l" ? P.l - 4 : W - P.r + 4, anchor = side === "l" ? "end" : "start";
  const grid = side === "l" ? r.t.map((v) => `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`).join("") : "";
  return { y, svg: `${grid}${r.t.map((v) => `<text class="ax${side === "r" ? " y2" : ""}" x="${tx}" y="${f1(y(v) + 3)}" text-anchor="${anchor}">${esc(num(v))}</text>`).join("")}` };
}
// A thin line at the chosen moment of the time bar.
const markAt = (f, x) => `<line class="tmark" x1="${f1(x)}" x2="${f1(x)}" y1="${f.P.t}" y2="${H - f.P.b}"/>`;
const lineAt = (f, x, x0, x1) => { const v = AT === null ? null : AXIS ? dayOf(String(AT)) : Number(AT); return ok(v) && v >= x0 && v <= x1 ? markAt(f, x(v)) : ""; };
function xLinear(f, xs) {
  const v = xs.filter(ok), x0 = v.length ? Math.min(...v) : 0, x1raw = v.length ? Math.max(...v) : 1, x1 = x1raw === x0 ? x0 + 1 : x1raw, { P } = f;
  const x = (u) => P.l + ((u - x0) / (x1 - x0)) * (W - P.l - P.r);
  if (AXIS) {
    const t = AXIS.ticks(x0, x1, 5);
    return { x, x0, x1, svg: `${lineAt(f, x, x0, x1)}<line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>${t.map((u) => `<text class="ax" x="${f1(x(u.v))}" y="${H - P.b + 14}" text-anchor="${x(u.v) > W - P.r - 16 ? "end" : "middle"}">${esc(u.text)}</text>`).join("")}` };
  }
  const t = ticks(x0, x1, 5).filter((u) => u >= x0 && u <= x1);
  return { x, x0, x1, svg: `${lineAt(f, x, x0, x1)}<line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>${t.map((u) => `<text class="ax" x="${f1(x(u))}" y="${H - P.b + 14}" text-anchor="middle">${esc(lab(u))}</text>`).join("")}` };
}
function xBand(f, xs) {
  const { P } = f, n = Math.max(1, xs.length), bw = (W - P.l - P.r) / n, every = Math.ceil(n / 12);
  const x = (i) => P.l + i * bw;
  // Months of one year need no year at every bar.
  const year = typeof xs[0] === "string" && xs.every((v) => /^\d{4}-(\d{2}|Q\d)$/.test(v) && v.slice(0, 4) === xs[0].slice(0, 4)), at = (v) => (year ? dateText(v).slice(0, -5) : v);
  const labels = xs.map((v, i) => (i % every ? "" : `<text class="ax" x="${f1(x(i) + bw / 2)}" y="${H - P.b + 14}" text-anchor="middle">${esc(cut(at(v), Math.max(4, Math.floor((bw * every) / 6))))}</text>`)).join("");
  const mi = AT === null ? -1 : xs.findIndex((v) => String(v) === String(AT));
  return { x, bw, svg: `${mi < 0 ? "" : markAt(f, x(mi) + bw / 2)}<line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>${labels}` };
}
const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${f1(p[0])},${f1(p[1])}`).join("");
// A line through the points that have a value, with a gap where one is missing; step: a stepped line.
export function linePath(xs, ys, x, y, step = false) {
  let d = "", on = false;
  xs.forEach((xv, i) => {
    if (!ok(ys[i]) || !ok(xv)) { on = false; return; }
    const px = f1(x(xv)), py = f1(y(ys[i]));
    d += on ? (step ? `H${px}V${py}` : `L${px},${py}`) : `M${px},${py}`;
    on = true;
  });
  return d;
}
// Hover on a line: a point per row with its value (visible dots for few rows, else invisible).
const points = (xs, ys, x, y, k, title) => { const few = xs.length <= 40;
  return xs.map((xv, i) => (ok(xv) && ok(ys[i]) ? `<circle class="${few ? `pt kf${k % K}` : "hitp"}" cx="${f1(x(xv))}" cy="${f1(y(ys[i]))}" r="${few ? 2.5 : 4}"><title>${esc(`${title}, ${lab(xv)}: ${num(ys[i])}`)}</title></circle>` : "")).join(""); };
const svgOf = (f, body, cls = "") => `<svg viewBox="0 0 ${f.W} ${f.H}" class="minisvg combosvg${cls}" role="img">${body}</svg>`;
const lastIdx = (s) => { for (let i = s.ys.length - 1; i >= 0; i--) if (ok(s.ys[i])) return i; return -1; };
const endText = (s, xs) => { const i = lastIdx(s); return i >= 0 ? `${s.title} ${num(s.ys[i])} ${when(xs[i])}` : `${s.title}: no values`; };
const topText = (s, xs) => { const i = best(xs, s.ys, (a, b) => a > b); return i >= 0 ? `${s.title} highest ${when(xs[i])} (${num(s.ys[i])})` : `${s.title}: no values`; };

// ------------------------------------------------------------ lines, areas, band, bubble
function lines({ xs, series, params }) {
  const y2s = new Set(params.y2 ?? []), left = series.filter((s) => !y2s.has(s.name)), right = series.filter((s) => y2s.has(s.name));
  const f = frame({ y2: right.length > 0 }), X = xLinear(f, xs);
  const A = yAxis(f, range((left.length ? left : series).flatMap((s) => s.ys), START !== "data"));
  const B = right.length ? yAxis(f, range(right.flatMap((s) => s.ys), START !== "data"), "r") : null;
  const body = series.map((s, k) => `<path class="ln ks${kc(s.name, k)}${y2s.has(s.name) ? " dash" : ""}" d="${linePath(xs, s.ys, X.x, y2s.has(s.name) ? B.y : A.y)}"><title>${esc(s.title)}</title></path>${points(xs, s.ys, X.x, y2s.has(s.name) ? B.y : A.y, kc(s.name, k), s.title)}`).join("");
  const text = `${series.length} line${series.length > 1 ? "s" : ""} from ${lab(X.x0)} to ${lab(X.x1)}${right.length ? `; ${right.map((s) => s.title).join(", ")} on the right axis` : ""}. At the end: ${series.map((s) => endText(s, xs)).join("; ")}.`;
  return { svg: svgOf(f, `${A.svg}${B?.svg ?? ""}${X.svg}${body}`), text, legend: legendOf(series.map((s, k) => [`ks${kc(s.name, k)}`, `${s.title}${y2s.has(s.name) ? " (right axis)" : ""}`, y2s.has(s.name) ? "line dash" : "line"])) };
}
function stackedArea({ xs, series }) {
  const f = frame(), X = xLinear(f, xs), acc = xs.map(() => 0), layers = [];
  for (const s of series) { const base = [...acc]; s.ys.forEach((v, i) => { acc[i] += ok(v) && v > 0 ? v : 0; }); layers.push({ base, top: [...acc] }); }
  const A = yAxis(f, range(acc));
  const idx = xs.map((_, i) => i).filter((i) => ok(xs[i]));
  const body = layers.map(({ base, top }, k) => `<path class="area kf${kc(series[k].name, k)}" d="${path([...idx.map((i) => [X.x(xs[i]), A.y(top[i])]), ...[...idx].reverse().map((i) => [X.x(xs[i]), A.y(base[i])])])}Z"><title>${esc(series[k].title)}</title></path>${points(xs, top, X.x, A.y, kc(series[k].name, k), `${series[k].title} (stacked)`)}`).join("");
  const li = idx.at(-1) ?? 0, total = acc[li];
  const text = `${series.length} areas stacked from ${lab(X.x0)} to ${lab(X.x1)}; together ${num(total)} ${when(xs[li])}: ${series.map((s) => `${s.title} ${num(s.ys[li])} (${pct(s.ys[li] ?? 0, total)} %)`).join(", ")}.`;
  return { svg: svgOf(f, `${A.svg}${X.svg}${body}`), text, legend: legendOf(series.map((s, k) => [`kf${kc(s.name, k)}`, s.title])) };
}
// The bands of a line: low and high given (first line), else <base>_p5/_p95, _p10/_p90 and
// _p25/_p75 next to <base>_p50 or <base>_mean (the bands of a Monte Carlo step: a fan chart).
export function bandsOf(name, { has, params = {} }, firstLine = true) {
  if (firstLine && params.low && params.high && has(params.low) && has(params.high)) return [[params.low, params.high]];
  if (params.per && has(`${name}_min`) && has(`${name}_max`)) return [[`${name}_min`, `${name}_max`]]; // one point per week or month: from the lowest to the highest
  const base = String(name).replace(/_(p50|mean|median)$/, "");
  return [["p5", "p95"], ["p10", "p90"], ["p25", "p75"]].map(([a, b]) => [`${base}_${a}`, `${base}_${b}`]).filter(([a, b]) => has(a) && has(b));
}
function band(o) {
  const { xs, series, col, nm } = o, f = frame(), X = xLinear(f, xs);
  const bands = series.map((s, k) => bandsOf(s.name, o, k === 0));
  const A = yAxis(f, range([...series.flatMap((s) => s.ys), ...bands.flat(2).flatMap((n) => col(n))], START === "zero"));
  const idx = xs.map((_, i) => i).filter((i) => ok(xs[i]));
  const poly = (lo, hi) => { const ii = idx.filter((i) => ok(lo[i]) && ok(hi[i])); return ii.length ? `${path([...ii.map((i) => [X.x(xs[i]), A.y(hi[i])]), ...[...ii].reverse().map((i) => [X.x(xs[i]), A.y(lo[i])])])}Z` : ""; };
  const body = series.map((s, k) => `${bands[k].map(([a, b], j) => `<path class="band kf${kc(s.name, k)} b${j}" d="${poly(col(a), col(b))}"><title>${esc(`${s.title}: ${a} to ${b}`)}</title></path>`).join("")}<path class="ln ks${kc(s.name, k)}" d="${linePath(xs, s.ys, X.x, A.y)}"><title>${esc(s.title)}</title></path>${points(xs, s.ys, X.x, A.y, kc(s.name, k), s.title)}`).join("");
  const text = series.map((s, k) => {
    const i = lastIdx(s), b = bands[k][0];
    if (i < 0) return `${s.title}: no values`;
    return `${s.title} ends at ${num(s.ys[i])} ${when(xs[i])}${b ? `, with a band from ${num(col(b[0])[i])} to ${num(col(b[1])[i])} (${nm(b[0])} to ${nm(b[1])})${bands[k].length > 1 ? ` and ${bands[k].length - 1} narrower band${bands[k].length > 2 ? "s" : ""}` : ""}` : ", without a band (give low and high, or columns ending in _p5 and _p95)"}`;
  }).join("; ") + ".";
  return { svg: svgOf(f, `${A.svg}${X.svg}${body}`), text, legend: legendOf(series.flatMap((s, k) => [[`ks${kc(s.name, k)}`, s.title, "line"], ...bands[k].map(([a, b], j) => [`kf${kc(s.name, k)} b${j}`, `${nm(a)} – ${nm(b)}`])])) };
}
function bubble({ xs, series, col, params, nm, xName }) {
  const s = series[0], sz = col(params.size), f = frame(), X = xLinear(f, xs), A = yAxis(f, range(s.ys, START === "zero"));
  const max = Math.max(1e-12, ...sz.filter(ok).map(Math.abs));
  const pts = xs.map((xv, i) => [xv, s.ys[i], sz[i]]).filter((p) => ok(p[0]) && ok(p[1]) && ok(p[2])).sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]));
  const body = pts.map(([xv, yv, z]) => `<circle class="bub kf${kc(s.name, 0)}" cx="${f1(X.x(xv))}" cy="${f1(A.y(yv))}" r="${f1(Math.max(2, 16 * Math.sqrt(Math.abs(z) / max)))}"><title>${esc(`${xName} ${lab(xv)}, ${s.title} ${num(yv)}, ${nm(params.size)} ${num(z)}`)}</title></circle>`).join("");
  const big = pts[0];
  const text = `${pts.length} bubbles of ${s.title} against ${xName}, sized by ${nm(params.size)}${big ? `; the largest, ${num(big[2])}, at ${xName} ${lab(big[0])} (${s.title} ${num(big[1])})` : ""}.`;
  return { svg: svgOf(f, `${A.svg}${X.svg}${body}`), text, legend: legendOf([[`kf${kc(s.name, 0)}`, `${s.title}, size: ${nm(params.size)}`, "dot"]]) };
}
// ------------------------------------------------------------ bars
function bars({ xs, series, params, all }, mode) {
  const stacked = mode === "stacked", y2s = new Set(mode === "combo" ? params.y2 ?? [] : []);
  const barCols = mode === "combo" ? (params.bars?.length ? series.filter((s) => params.bars.includes(s.name)) : series.slice(0, 1)) : series;
  const lineCols = mode === "combo" ? series.filter((s) => !barCols.includes(s)) : [];
  const right = lineCols.filter((s) => y2s.has(s.name));
  const f = frame({ cats: true, y2: right.length > 0 }), X = xBand(f, xs);
  let vals;
  if (stacked) { const up = xs.map(() => 0), dn = xs.map(() => 0); for (const s of barCols) s.ys.forEach((v, i) => { if (ok(v)) (v >= 0 ? up : dn)[i] += v; }); vals = [...up, ...dn]; }
  else vals = [...barCols, ...lineCols.filter((s) => !y2s.has(s.name))].flatMap((s) => s.ys);
  if (all && mode === "grouped") vals = all; // the same axis for every moment
  const A = yAxis(f, range(vals)), zero = A.y(0), B = right.length ? yAxis(f, range(right.flatMap((s) => s.ys)), "r") : null;
  const g = stacked ? 1 : Math.max(1, barCols.length), w = (X.bw * 0.8) / g;
  const up = xs.map(() => 0), dn = xs.map(() => 0);
  const rects = barCols.map((s, k) => s.ys.map((v, i) => {
    if (!ok(v)) return "";
    let a = zero, b = A.y(v);
    if (stacked) { const base = v >= 0 ? up[i] : dn[i]; a = A.y(base); b = A.y(base + v); (v >= 0 ? up : dn)[i] += v; }
    const x = X.x(i) + X.bw * 0.1 + (stacked ? 0 : k * w);
    return `<rect class="bm kf${kc(s.name, k)}" x="${f1(x)}" y="${f1(Math.min(a, b))}" width="${f1(Math.max(1, w - 1))}" height="${f1(Math.max(0.5, Math.abs(a - b)))}"><title>${esc(`${lab(xs[i])}, ${s.title}: ${num(v)}`)}</title></rect>`;
  }).join("")).join("");
  const ls = lineCols.map((s, j) => {
    const k = barCols.length + j, y = y2s.has(s.name) ? B.y : A.y;
    const pts = s.ys.map((v, i) => (ok(v) ? [X.x(i) + X.bw / 2, y(v), v, i] : null)).filter(Boolean);
    return `<path class="ln ks${kc(s.name, k)}${y2s.has(s.name) ? " dash" : ""}" d="${path(pts)}"/>${pts.map(([px, py, v, i]) => `<circle class="pt kf${kc(s.name, k)}" cx="${f1(px)}" cy="${f1(py)}" r="2.5"><title>${esc(`${lab(xs[i])}, ${s.title}: ${num(v)}`)}</title></circle>`).join("")}`;
  }).join("");
  const what = stacked ? "stacked bars" : mode === "combo" ? "bars with lines" : g > 1 ? "grouped vertical bars" : "vertical bars";
  const totals = stacked ? xs.map((_, i) => barCols.reduce((t, s) => t + (ok(s.ys[i]) ? s.ys[i] : 0), 0)) : null;
  const ti = totals ? best(xs, totals, (a, b) => a > b) : -1;
  const text = `${cap1(what)} for ${xs.length} values of x: ${[...barCols, ...lineCols].map((s) => topText(s, xs)).join("; ")}${totals ? `; the largest total is ${num(totals[ti])} ${when(xs[ti])}` : ""}${lineCols.length ? `; drawn as a line: ${lineCols.map((s) => s.title + (y2s.has(s.name) ? " (right axis)" : "")).join(", ")}` : ""}.`;
  return { svg: svgOf(f, `${A.svg}${B?.svg ?? ""}${X.svg}${rects}${ls}`), text,
    legend: legendOf([...barCols.map((s, k) => [`kf${kc(s.name, k)}`, s.title]), ...lineCols.map((s, j) => [`ks${kc(s.name, barCols.length + j)}`, `${s.title}${y2s.has(s.name) ? " (right axis)" : ""}`, y2s.has(s.name) ? "line dash" : "line"])]) };
}
function floating({ xs, series, col, params, nm }) {
  const own = kc(series[0]?.name ?? params.low, 0);
  const lo = col(params.low), hi = col(params.high), f = frame({ cats: true }), X = xBand(f, xs), A = yAxis(f, range([...lo, ...hi], false));
  const both = (i) => ok(lo[i]) && ok(hi[i]);
  const body = xs.map((xv, i) => (both(i) ? `<rect class="bm kf${own}" x="${f1(X.x(i) + X.bw * 0.15)}" y="${f1(A.y(Math.max(lo[i], hi[i])))}" width="${f1(X.bw * 0.7)}" height="${f1(Math.max(0.5, Math.abs(A.y(lo[i]) - A.y(hi[i]))))}" rx="2"><title>${esc(`${lab(xv)}: ${num(lo[i])} to ${num(hi[i])}`)}</title></rect>` : "")).join("");
  const width = xs.map((_, i) => (both(i) ? hi[i] - lo[i] : null)), wi = best(xs, width, (a, b) => a > b), ni = best(xs, width, (a, b) => a < b);
  const text = wi < 0 ? "Floating bars: no values." : `Floating bars from ${nm(params.low)} to ${nm(params.high)} for ${xs.length} values of x; widest ${when(xs[wi])} (${num(lo[wi])} to ${num(hi[wi])}), narrowest ${when(xs[ni])} (${num(lo[ni])} to ${num(hi[ni])}).`;
  return { svg: svgOf(f, `${A.svg}${X.svg}${body}`), text, legend: legendOf([[`kf${own}`, `${nm(params.low)} to ${nm(params.high)}`]]) };
}
function pyramid({ xs, series, all, outline }) {
  const [L, R] = series, f = { W, H, P: { l: 14, r: 14, t: 12, b: 26 } }, n = Math.max(1, xs.length), rowH = (H - f.P.t - f.P.b) / n, mid = W / 2, gap = 30, half = mid - gap - f.P.l;
  const max = Math.max(1e-12, ...(all ?? [...L.ys, ...(R?.ys ?? [])]).filter(ok).map(Math.abs));
  const rowK = (xv, s, k) => OWN.get(String(xv)) ?? kc(s.name, k), rowsOwn = xs.filter((xv) => OWN.has(String(xv))); // a group may have a colour of its own
  const yOf = (i) => H - f.P.b - (i + 1) * rowH, every = Math.ceil(n / 14); // the first row at the bottom (the youngest)
  const body = xs.map((xv, i) => {
    const a = Math.abs(L.ys[i] ?? 0), b = Math.abs(R?.ys[i] ?? 0), y = yOf(i), h = Math.max(0.5, rowH - 1);
    return `<rect class="bm kf${rowK(xv, L, 0)}" x="${f1(mid - gap - (a / max) * half)}" y="${f1(y)}" width="${f1((a / max) * half)}" height="${f1(h)}"><title>${esc(`${lab(xv)}, ${L.title}: ${num(L.ys[i])}`)}</title></rect>`
      + (R ? `<rect class="bm kf${rowK(xv, R, 1)}" x="${f1(mid + gap)}" y="${f1(y)}" width="${f1((b / max) * half)}" height="${f1(h)}"><title>${esc(`${lab(xv)}, ${R.title}: ${num(R.ys[i])}`)}</title></rect>` : "")
      + (i % every ? "" : `<text class="ax" x="${mid}" y="${f1(y + rowH / 2 + 3)}" text-anchor="middle">${esc(cut(xv, 8))}</text>`);
  }).join("");
  // The first moment as an outline around the bars of now.
  const side = (ys, dir) => { let d = ""; xs.forEach((_, i) => { const e = f1(mid + dir * (gap + (Math.abs(ys[i] ?? 0) / max) * half)), y = yOf(i); d += `${i ? "L" : "M"}${e},${f1(y + rowH)}L${e},${f1(y)}`; }); return `<path class="outl" d="${d}"/>`; };
  const edge = outline ? side(outline.ys[0], -1) + (R ? side(outline.ys[1], 1) : "") : "";
  const axis = ticks(0, max, 3).filter((v) => v > 0 && v <= max).map((v) => `<text class="ax" x="${f1(mid - gap - (v / max) * half)}" y="${H - 8}" text-anchor="middle">${esc(num(v))}</text><text class="ax" x="${f1(mid + gap + (v / max) * half)}" y="${H - 8}" text-anchor="middle">${esc(num(v))}</text>`).join("");
  const sum = (s) => s.ys.filter(ok).reduce((t, v) => t + Math.abs(v), 0), big = (s) => { const i = best(xs, s.ys.map((v) => (ok(v) ? Math.abs(v) : null)), (a, b) => a > b); return i < 0 ? "none" : `${lab(xs[i])} (${num(s.ys[i])})`; };
  const text = `A pyramid of ${xs.length} groups, ${L.title} on the left${R ? ` and ${R.title} on the right` : ""}, the first group at the bottom. ${L.title}: ${num(sum(L))} in all, largest group ${big(L)}${R ? `; ${R.title}: ${num(sum(R))} in all, largest group ${big(R)}` : ""}.${outline ? ` The outline shows ${lab(outline.at)}.` : ""}`;
  return { svg: svgOf(f, `${body}${edge}${axis}`), text, legend: legendOf([[`kf${kc(L.name, 0)}`, `${L.title}${R ? " (left)" : ""}`], ...(R ? [[`kf${kc(R.name, 1)}`, `${R.title} (right)`]] : []), ...rowsOwn.map((v) => [`kf${OWN.get(String(v))}`, String(v)]), ...(outline ? [["outl", `outline: ${lab(outline.at)}`, "line"]] : [])]) };
}
// Little figures: a row of the table as a crowd, a colour per column. Up to 200 in all one figure is one;
// more, and a figure stands for 10, 1000 or so. Rounded so that the figures add up to the whole.
const FIGURE = "M8 0a4 4 0 1 1-.01 0ZM4 9.500h8a3 3 0 0 1 3 3v8h-3v11h-8v-11h-3v-8a3 3 0 0 1 3-3Z";
function pictogram({ xs, series }) {
  const i = xs.length - 1, vals = series.map((s) => (ok(s.ys[i]) && s.ys[i] > 0 ? s.ys[i] : 0)), sum = vals.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return { svg: "", legend: "", text: "Little figures: no values above zero." };
  let unit = 1;
  while (sum / unit > 200) unit *= 10;
  while (sum / unit < 10 && unit > 1e-9) unit /= 10;
  const n = Math.max(1, Math.round(sum / unit)), part = vals.map((v) => (v / sum) * n), count = part.map(Math.floor);
  for (const [k] of part.map((v, k) => [k, v - Math.floor(v)]).sort((a, b) => b[1] - a[1]).slice(0, n - count.reduce((a, b) => a + b, 0))) count[k]++;
  const cols = 20, f = { W, H: Math.ceil(n / cols) * 42 + 8 }, name = (s, k) => `${s.title}: ${num(count[k] * unit)}`;
  let at = 0;
  const body = series.map((s, k) => `<g class="crowd kf${kc(s.name, k)}"><title>${esc(name(s, k))}</title>${Array.from({ length: count[k] }, () => { const p = at++; return `<path transform="translate(${4 + (p % cols) * 23.8},${6 + Math.floor(p / cols) * 42})" d="${FIGURE}"/>`; }).join("")}</g>`).join("");
  return { svg: svgOf(f, body), text: `${n} little figures${unit === 1 ? "" : `, each for ${num(unit)}`}: ${series.map((s, k) => `${s.title} ${num(count[k] * unit)}`).join(", ")}.`, legend: legendOf(series.map((s, k) => [`kf${kc(s.name, k)}`, name(s, k)])) };
}
function waterfall({ xs, series, params }) {
  const s = series[0], total = params.total !== false, cats = total ? [...xs, "Total"] : xs, f = frame({ cats: true }), X = xBand(f, cats);
  let run = 0;
  const steps = s.ys.map((v) => { const a = run; run += ok(v) ? v : 0; return [a, run, v]; });
  const A = yAxis(f, range(steps.flatMap(([a, b]) => [a, b])));
  const body = steps.map(([a, b, v], i) => (ok(v) ? `<rect class="bm ${v >= 0 ? "up" : "down"}" x="${f1(X.x(i) + X.bw * 0.15)}" y="${f1(A.y(Math.max(a, b)))}" width="${f1(X.bw * 0.7)}" height="${f1(Math.max(0.5, Math.abs(A.y(a) - A.y(b))))}"><title>${esc(`${lab(xs[i])}: ${v >= 0 ? "+" : ""}${num(v)}, total ${num(b)}`)}</title></rect>` : "")
    + (i < steps.length - 1 || total ? `<line class="conn" x1="${f1(X.x(i) + X.bw * 0.85)}" x2="${f1(X.x(i + 1) + X.bw * 0.15)}" y1="${f1(A.y(b))}" y2="${f1(A.y(b))}"/>` : "")).join("")
    + (total ? `<rect class="bm kf0" x="${f1(X.x(xs.length) + X.bw * 0.15)}" y="${f1(Math.min(A.y(0), A.y(run)))}" width="${f1(X.bw * 0.7)}" height="${f1(Math.max(0.5, Math.abs(A.y(0) - A.y(run))))}"><title>${esc(`Total: ${num(run)}`)}</title></rect>` : "");
  const upN = steps.filter(([, , v]) => ok(v) && v > 0).length, dnN = steps.filter(([, , v]) => ok(v) && v < 0).length;
  const text = `A waterfall of ${s.title}: ${steps.map(([, , v], i) => `${lab(xs[i])} ${ok(v) && v >= 0 ? "+" : ""}${num(v)}`).join(", ")}; ${upN} up and ${dnN} down, ${total ? "total" : "ending at"} ${num(run)}.`;
  return { svg: svgOf(f, `${A.svg}${X.svg}${body}`), text, legend: legendOf([["up", "increase"], ["down", "decrease"], ...(total ? [["kf0", "total"]] : [])]) };
}
// ------------------------------------------------------------ heatmap
function heatmap({ xs, series }) {
  const rows = Math.max(1, xs.length), cols = Math.max(1, series.length), f = { W, H: Math.max(120, Math.min(440, 44 + rows * 22)), P: { l: 84, r: 10, t: 36, b: 8 } };
  const cw = (f.W - f.P.l - f.P.r) / cols, ch = (f.H - f.P.t - f.P.b) / rows;
  const all = series.flatMap((s) => s.ys).filter(ok), lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1, div = lo < 0 && hi > 0, m = Math.max(Math.abs(lo), Math.abs(hi)) || 1;
  const cls = (v) => (!ok(v) ? "none" : div ? `dv${Math.round(((v + m) / (2 * m)) * 8)}` : `mc${hi === lo ? 4 : Math.round(((v - lo) / (hi - lo)) * 8)}`);
  const dark = (c) => /^mc[6-8]$|^dv[0178]$/.test(c), write = rows * cols <= 160;
  const head = series.map((s, j) => `<text class="ax" x="${f1(f.P.l + j * cw + cw / 2)}" y="${f.P.t - 6}" text-anchor="middle">${esc(cut(s.title, Math.max(3, Math.floor(cw / 6))))}</text>`).join("");
  const body = xs.map((xv, i) => `<text class="ax" x="${f.P.l - 4}" y="${f1(f.P.t + i * ch + ch / 2 + 3)}" text-anchor="end">${esc(cut(xv, 13))}</text>` + series.map((s, j) => {
    const v = s.ys[i], c = cls(v);
    return `<g class="hc"><rect class="${c}" x="${f1(f.P.l + j * cw)}" y="${f1(f.P.t + i * ch)}" width="${f1(cw - 1)}" height="${f1(ch - 1)}"><title>${esc(`${lab(xv)}, ${s.title}: ${num(v)}`)}</title></rect>${write && ok(v) ? `<text class="hv${dark(c) ? " inv" : ""}" x="${f1(f.P.l + j * cw + cw / 2)}" y="${f1(f.P.t + i * ch + ch / 2 + 3)}" text-anchor="middle">${esc(num(v))}</text>` : ""}</g>`;
  }).join("")).join("");
  let hiC = null, loC = null;
  xs.forEach((xv, i) => series.forEach((s) => { const v = s.ys[i]; if (!ok(v)) return; if (!hiC || v > hiC[2]) hiC = [xv, s.title, v]; if (!loC || v < loC[2]) loC = [xv, s.title, v]; }));
  const text = `A heatmap of ${xs.length} rows by ${series.length} columns, ${div ? "red below zero and blue above" : "darker is higher"}. Highest: ${hiC ? `${lab(hiC[0])} and ${hiC[1]}, ${num(hiC[2])}` : "none"}; lowest: ${loC ? `${lab(loC[0])} and ${loC[1]}, ${num(loC[2])}` : "none"}.`;
  const legend = div ? legendOf([["dv0", num(-m)], ["dv4", "0"], ["dv8", num(m)]]) : legendOf([["mc0", num(lo)], ["mc4", num((lo + hi) / 2)], ["mc8", num(hi)]]);
  return { svg: svgOf(f, `${head}${body}`, " heatsvg"), text, legend };
}
// ------------------------------------------------------------ radial: radar, pie, doughnut, polar
const RC = { cx: W / 2, cy: H / 2 + 2, r: H / 2 - 28 };
const pol = (a, r) => [RC.cx + r * Math.sin(a), RC.cy - r * Math.cos(a)];
function radar({ xs, series }) {
  const n = Math.max(1, xs.length), all = series.flatMap((s) => s.ys).filter(ok), lo = Math.min(0, ...all), t = ticks(lo, Math.max(lo + 1e-9, ...all), 3);
  const top = Math.max(t.at(-1), ...all), rr = (v) => ((v - lo) / (top - lo || 1)) * RC.r, ang = (i) => (2 * Math.PI * i) / n;
  const rings = t.filter((v) => v > lo).map((v) => `<path class="grid" d="${path(xs.map((_, i) => pol(ang(i), rr(v))))}Z"/><text class="ax" x="${f1(RC.cx + 3)}" y="${f1(RC.cy - rr(v) + 3)}">${esc(num(v))}</text>`).join("");
  const spokes = xs.map((xv, i) => { const [ex, ey] = pol(ang(i), RC.r), [lx, ly] = pol(ang(i), RC.r + 12); return `<line class="grid" x1="${RC.cx}" y1="${RC.cy}" x2="${f1(ex)}" y2="${f1(ey)}"/><text class="ax" x="${f1(lx)}" y="${f1(ly + 3)}" text-anchor="${Math.abs(lx - RC.cx) < 5 ? "middle" : lx > RC.cx ? "start" : "end"}">${esc(cut(xv, 13))}</text>`; }).join("");
  const shapes = series.map((s, k) => `<path class="radar kf${kc(s.name, k)} ks${kc(s.name, k)}" d="${path(xs.map((_, i) => pol(ang(i), rr(ok(s.ys[i]) ? s.ys[i] : lo))))}Z"><title>${esc(s.title)}</title></path>`
    + xs.map((xv, i) => { if (!ok(s.ys[i])) return ""; const [px, py] = pol(ang(i), rr(s.ys[i])); return `<circle class="pt kf${kc(s.name, k)}" cx="${f1(px)}" cy="${f1(py)}" r="2.5"><title>${esc(`${s.title}, ${lab(xv)}: ${num(s.ys[i])}`)}</title></circle>`; }).join("")).join("");
  const text = `A radar chart with ${xs.length} spokes (${xs.slice(0, 8).map(lab).join(", ")}${xs.length > 8 ? ", …" : ""}): ${series.map((s) => { const i = best(xs, s.ys, (a, b) => a > b); return i < 0 ? `${s.title}: no values` : `${s.title} reaches furthest on ${lab(xs[i])} (${num(s.ys[i])})`; }).join("; ")}.`;
  return { svg: svgOf({ W, H }, `${rings}${spokes}${shapes}`), text, legend: legendOf(series.map((s, k) => [`kf${kc(s.name, k)}`, s.title])) };
}
// Parts of a whole: up to eight parts, the smallest together as "other".
export function parts(xs, ys) {
  const all = xs.map((x, i) => [lab(x), ys[i]]).filter((p) => ok(p[1]) && p[1] > 0), dropped = xs.length - all.length;
  if (all.length <= K) return { parts: all, dropped };
  const sorted = [...all].sort((a, b) => b[1] - a[1]), keep = sorted.slice(0, K - 1);
  return { parts: [...keep, [`other (${sorted.length - keep.length})`, sorted.slice(K - 1).reduce((t, p) => t + p[1], 0)]], dropped };
}
function pie({ xs, series }, hole) {
  const s = series[0], { parts: ps, dropped } = parts(xs, s.ys), sum = ps.reduce((t, p) => t + p[1], 0), R = RC.r, r0 = hole ? R * 0.55 : 0;
  const ring = (r, sweep) => `M${RC.cx},${f1(RC.cy - r)}A${f1(r)},${f1(r)} 0 1 ${sweep} ${f1(RC.cx - 0.01)},${f1(RC.cy - r)}Z`;
  const arc = (a0, a1) => {
    if (a1 - a0 >= 2 * Math.PI - 1e-9) return hole ? `${ring(R, 1)}${ring(r0, 0)}` : ring(R, 1);
    const big = a1 - a0 > Math.PI ? 1 : 0, [x0, y0] = pol(a0, R), [x1, y1] = pol(a1, R);
    if (!hole) return `M${RC.cx},${RC.cy}L${f1(x0)},${f1(y0)}A${R},${R} 0 ${big} 1 ${f1(x1)},${f1(y1)}Z`;
    const [u0, v0] = pol(a0, r0), [u1, v1] = pol(a1, r0);
    return `M${f1(u0)},${f1(v0)}L${f1(x0)},${f1(y0)}A${R},${R} 0 ${big} 1 ${f1(x1)},${f1(y1)}L${f1(u1)},${f1(v1)}A${f1(r0)},${f1(r0)} 0 ${big} 0 ${f1(u0)},${f1(v0)}Z`;
  };
  let a = 0;
  const body = ps.map(([name, v], k) => { const a0 = a, a1 = a + (2 * Math.PI * v) / (sum || 1); a = a1; return `<path class="slice kf${kc(name, k)}" d="${arc(a0, a1)}"${hole ? ' fill-rule="evenodd"' : ""}><title>${esc(`${name}: ${num(v)} (${pct(v, sum)} %)`)}</title></path>`; }).join("")
    + (hole ? `<text class="val" x="${RC.cx}" y="${RC.cy + 4}" text-anchor="middle">${esc(num(sum))}</text>` : "");
  const advice = ps.length > 5 ? ` With ${ps.length} parts a bar chart reads better.` : "";
  const text = `${hole ? "A doughnut" : "A pie"} of ${s.title}, total ${num(sum)}: ${ps.map(([nm, v]) => `${nm} ${pct(v, sum)} %`).join(", ")}.${dropped ? ` ${dropped} row(s) without a positive value are left out.` : ""}${advice}`;
  return { svg: svgOf({ W, H }, body), text, legend: legendOf(ps.map(([nm, v], k) => [`kf${kc(nm, k)}`, `${nm} (${pct(v, sum)} %)`])) };
}
function polar({ xs, series }) {
  const s = series[0], { parts: ps, dropped } = parts(xs, s.ys), max = Math.max(1e-12, ...ps.map((p) => p[1])), n = ps.length || 1;
  const rings = ticks(0, max, 3).filter((v) => v > 0 && v <= max).map((v) => `<circle class="grid" cx="${RC.cx}" cy="${RC.cy}" r="${f1((v / max) * RC.r)}"/><text class="ax" x="${f1(RC.cx + 3)}" y="${f1(RC.cy - (v / max) * RC.r + 3)}">${esc(num(v))}</text>`).join("");
  const body = ps.map(([name, v], k) => {
    const a0 = (2 * Math.PI * k) / n, a1 = (2 * Math.PI * (k + 1)) / n, r = (v / max) * RC.r, [x0, y0] = pol(a0, r), [x1, y1] = pol(a1, r);
    const d = n === 1 ? `M${RC.cx},${f1(RC.cy - r)}A${f1(r)},${f1(r)} 0 1 1 ${f1(RC.cx - 0.01)},${f1(RC.cy - r)}Z` : `M${RC.cx},${RC.cy}L${f1(x0)},${f1(y0)}A${f1(r)},${f1(r)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${f1(x1)},${f1(y1)}Z`;
    return `<path class="slice polar kf${kc(name, k)}" d="${d}"><title>${esc(`${name}: ${num(v)}`)}</title></path>`;
  }).join("");
  const text = `A polar area chart of ${s.title}: every part has the same angle and its radius shows the value; ${[...ps].sort((a, b) => b[1] - a[1]).map(([nm, v]) => `${nm} ${num(v)}`).join(", ")}.${dropped ? ` ${dropped} row(s) without a positive value are left out.` : ""}`;
  return { svg: svgOf({ W, H }, `${body}${rings}`), text, legend: legendOf(ps.map(([nm], k) => [`kf${kc(nm, k)}`, nm])) };
}

// The columns a type reads beyond the shown ones (they travel with a notebook cell).
export function auxColumns(type, params = {}, names = [], shown = []) {
  const has = (n) => names.includes(n), out = [];
  if (type === "floating_bar" || type === "band") out.push(params.low, params.high);
  if (type === "floating_bar" && params.per) for (const s of shown.slice(0, 1)) out.push(`${s}_min`, `${s}_max`);
  if (type === "bubble") out.push(params.size);
  if (params.moment && params.moment !== names[0]) out.push(params.moment);
  if (type === "band") for (const [i, s] of shown.entries()) for (const b of bandsOf(s, { has, params }, i === 0)) out.push(...b);
  if (type === "lines" || type === "combo") out.push(...(params.y2 ?? []), ...(type === "combo" ? params.bars ?? [] : []));
  return [...new Set(out.filter((n) => n && has(n) && !shown.includes(n)))];
}
// The columns a combined chart shows: the shown ones; with none, the numeric columns that fit the type.
export function columnsFor(type, names, shown) {
  if (shown.length) return type === "pyramid" ? shown.slice(0, 2) : shown;
  const n = names.filter((c) => !/_p\d+$/.test(c));
  return type === "pyramid" ? n.slice(0, 2) : ["pie", "doughnut", "polar", "waterfall", "bubble", "floating_bar"].includes(type) ? n.slice(0, 1) : n.slice(0, 8);
}
// A chart of one moment (viz.chart, moment): the rows of the chosen moment (at), else of the last one. The
// values of every moment give the axis, so that the bars can be compared while time goes on.
const inOrder = (a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a) < String(b) ? -1 : 1);
export const momentsIn = (values) => [...new Set((values ?? []).filter((v) => v !== null && v !== undefined && v !== ""))].sort(inOrder);
function ofMoment(o, params) {
  const col = o.has?.(params.moment) ? o.col(params.moment) : o.xs, list = momentsIn(col);
  if (!list.length) return o;
  const v = list.find((x) => String(x) === String(o.at)) ?? list.at(-1), rows = (m) => col.map((x, i) => (x === m ? i : -1)).filter((i) => i >= 0), now = rows(v), then = rows(list[0]);
  const xs = now.map((i) => o.xs[i]), take = (ys) => now.map((i) => ys[i]);
  return { ...o, xs, series: o.series.map((s) => ({ ...s, ys: take(s.ys) })), col: (n) => take(o.col(n)), moment: v, all: o.series.flatMap((s) => s.ys),
    ...(params.outline === "first" && v !== list[0] ? { outline: { at: list[0], ys: o.series.map((s) => xs.map((x) => s.ys[then.find((i) => o.xs[i] === x)] ?? null)) } } : {}) };
}
export function render(type, o) {
  if (o.params?.moment) o = ofMoment(o, o.params);
  const params = { ...(o.params ?? {}) }, has = o.has ?? (() => false), first = o.series?.[0]?.name;
  // One bar per week or school without own columns for the range: from the lowest to the highest value.
  if (type === "floating_bar" && params.per && !(params.low && params.high) && has(`${first}_min`)) Object.assign(params, { low: `${first}_min`, high: `${first}_max` });
  AXIS = TEXT_X.has(type) ? null : dateAxis(o.xs ?? []);
  OWN = colourMap(params.colours);
  if (["pie", "doughnut", "polar"].includes(type)) for (const [n, i] of [...OWN]) OWN.set(lab(n), i);
  START = params.axis_start ?? "";
  AT = o.mark ?? null;
  try {
    const xs = AXIS ? AXIS.nums : o.xs;
    if (!TEXT_X.has(type) && !AXIS && xs?.some((v) => typeof v === "string" && v !== "")) return { svg: "", legend: "", text: TEXT_ON_AXIS };
    const r = draw(type, { ...o, xs, params });
    if (o.moment !== undefined) Object.assign(r, { moment: lab(typeof o.moment === "number" ? String(o.moment) : o.moment), xs: o.xs, series: o.series, text: `${cap1(onOrIn(String(o.moment)))}: ${r.text}` });
    return params.legend === "hide" ? { ...r, legend: "" } : r;
  } finally { AT = null; AXIS = null; OWN = new Map(); START = ""; }
}
function draw(type, o) {
  const p = { ...o, params: o.params ?? {}, has: o.has ?? (() => false), col: o.col ?? (() => []), nm: (n) => o.readable?.[n] ?? n };
  p.xName = o.x ? p.nm(o.x) : "x"; // the name of the column on the x axis
  const none = (text) => ({ svg: "", text, legend: "" });
  if (!p.series.length && type !== "floating_bar") return none("No columns to show.");
  switch (type) {
    case "lines": return lines(p);
    case "stacked_area": return stackedArea(p);
    case "band": return band(p);
    case "bubble": return p.params.size && p.has(p.params.size) ? bubble(p) : none("A bubble chart needs size: the column that sets the size of each dot.");
    case "column": return bars(p, "grouped");
    case "stacked_bar": return bars(p, "stacked");
    case "combo": return bars(p, "combo");
    case "floating_bar": return p.has(p.params.low) && p.has(p.params.high) ? floating(p) : none("A floating bar chart needs low and high: the columns with the lower and the upper value.");
    case "pyramid": return pyramid(p);
    case "waterfall": return waterfall(p);
    case "pictogram": return pictogram(p);
    case "heatmap": return heatmap(p);
    case "radar": return radar(p);
    case "pie": return pie(p, false);
    case "doughnut": return pie(p, true);
    case "polar": return polar(p);
    default: return none(`Unknown chart type ${type}.`);
  }
}

// The same colours for a chart in an exported report or dashboard (light, no CSS variables).
const LIGHT = ["#2457c5", "#c2410c", "#2e9d5b", "#8a5cd1", "#c0396b", "#0e8a8f", "#a6761d", "#6b7280"];
const DIV = ["hsl(4 70% 38%)", "hsl(4 62% 52%)", "hsl(4 60% 68%)", "hsl(4 55% 84%)", "hsl(0 0% 94%)", "hsl(212 55% 84%)", "hsl(212 58% 66%)", "hsl(212 64% 48%)", "hsl(212 70% 32%)"];
export const EXPORT_CSS = [
  LIGHT.map((c, i) => `svg.combosvg .ks${i}{stroke:${c}}svg.combosvg .kf${i}{fill:${c}}.chlegend i.ks${i},.chlegend i.kf${i}{background:${c}}`).join(""),
  // a small chart with a colour of its own (viz.chart, colours)
  LIGHT.map((c, i) => `svg.minisvg:not(.combosvg) .ln.ks${i}{stroke:${c}}svg.minisvg:not(.combosvg) :is(.bm,.dotm,.end,.areafill).ks${i}{fill:${c}}`).join(""),
  "svg.combosvg .grid{stroke:#eceef1;fill:none}svg.combosvg .ln{fill:none;stroke-width:2}svg.combosvg .ln.dash{stroke-dasharray:5 3}svg.combosvg .area{fill-opacity:.85;stroke:#fff;stroke-width:.5}",
  "svg.combosvg .band{stroke:none}svg.combosvg .band.b0{fill-opacity:.16}svg.combosvg .band.b1{fill-opacity:.26}svg.combosvg .band.b2{fill-opacity:.36}svg.combosvg .bub{fill-opacity:.5;stroke:#fff}",
  "svg.combosvg .radar{fill-opacity:.14;stroke-width:2}svg.combosvg .slice{stroke:#fff;stroke-width:1.5}svg.combosvg .pt{stroke:#fff}svg.combosvg .hitp{fill:transparent}svg.combosvg .up{fill:#2e9d5b}svg.combosvg .down{fill:#c23b3b}",
  "svg.combosvg .outl{fill:none;stroke:#1d232b;stroke-width:1.5}.chlegend i.outl{background:#1d232b}.minisvg .tmark{stroke:#1d232b;stroke-width:1;stroke-dasharray:2 3}",
  "svg.combosvg .conn{stroke:#66707c;stroke-dasharray:2 2}.minisvg .areafill{fill:#00a080;fill-opacity:.18}.barsvg .hit{fill:transparent}.heatsvg .none{fill:#eceef1}.heatsvg text.hv{font-size:9px;fill:#1d232b}.heatsvg text.hv.inv{fill:#fff}",
  [...Array(9).keys()].map((i) => `.heatsvg .mc${i}{fill:hsl(212 ${Math.round(45 + (25 * i) / 8)}% ${Math.round(92 - (60 * i) / 8)}%)}`).join(""),
  DIV.map((c, i) => `.heatsvg .dv${i}{fill:${c}}.chlegend i.dv${i}{background:${c}}`).join(""),
  ".chlegend i.up{background:#2e9d5b}.chlegend i.down{background:#c23b3b}.chlegend i.b0{opacity:.3}.chlegend i.b1{opacity:.45}.chlegend i.b2{opacity:.6}",
].join("\n");
