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
// Notebook export (owner, 2026-12-17): the output notebook as Markdown or as
// one self-contained HTML file (inline style, charts as inline SVG, no
// scripts), for a report or an e-mail. Pure functions; tests in
// app/workspace/tests/notebook-export.test.mjs.

import { EXPORT_CSS } from "./charts.js";
import { normCell, normStep } from "../llm/legacy-0.1.js";
import { LEFT_OUT, saysLeftOut } from "./number-check.js";

const MAX_ROWS = 50; // per table; the notebook keeps at most 200

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const fmtNum = (v) => (v === null || v === undefined ? "" : isNum(v) ? (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(6)))) : String(v));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const mdCell = (v) => fmtNum(v).replace(/\|/g, "\\|").replace(/\n/g, " ");
const head = (c) => `[${c.n}] ${c.kind === "ask" ? `✦ Question${c.object ? ` about ${c.object.label}` : ""}` : c.pipeline === "analysis" ? "Analysis" : "Model"} · ${c.at ?? ""}${isNum(c.seconds) ? ` · ${c.seconds.toFixed(1)} s` : ""}${c.from_cache ? " · from cache" : ""}`;
const KIND = { with_numbers: "with numbers", in_words: "in words", not_answerable: "cannot be answered with this data", why: "from the causes the model computed" };

// Scenarios against the base (ADR-0032): per variable and scenario, the value at
// the end of the run, the base value then, and the difference in percent.
// The name of a why-tool step as shown (ADR-0035); cells saved before A6c are
// read through the legacy map.
export const stepToolName = (s) => { const x = normStep(s); return x.tool ?? x.step; };

export function scenarioTable(c) {
  const columns = ["variable", "scenario", "at", "base", "value", "difference %"];
  const rows = [];
  for (const ch of c.charts ?? []) {
    const lastBase = ch.rows.at(-1);
    if (!lastBase) continue;
    ch.cols.forEach((name, j) => {
      for (const s of c.scenarios ?? []) {
        const sc = s.charts?.find((x) => x.step === ch.step), r = sc?.rows.find((q) => q[0] === lastBase[0]) ?? sc?.rows.at(-1);
        const b = lastBase[j + 1], v = r ? r[j + 1] : null;
        rows.push([name, s.title ?? s.name, lastBase[0], b, v, isNum(b) && isNum(v) && b !== 0 ? Math.round(((v - b) / Math.abs(b)) * 1000) / 10 : null]);
      }
    });
  }
  return { columns, rows, num_rows: rows.length };
}

// ------------------------------------------------------------ Markdown
function mdTable(columns, rows, total) {
  const shown = rows.slice(0, MAX_ROWS);
  const out = [`| ${columns.map(mdCell).join(" | ")} |`, `|${columns.map(() => " --- ").join("|")}|`, ...shown.map((r) => `| ${r.map(mdCell).join(" | ")} |`)];
  if ((total ?? rows.length) > shown.length) out.push("", `*${shown.length} of ${total ?? rows.length} rows shown.*`);
  return out.join("\n");
}

export function toMarkdown(cells, meta = {}) {
  const out = [`# ${meta.title || "Quopt Studio notebook"}`, ""];
  if (meta.model) out.push(`Model: ${meta.model}${meta.version ? ` (version ${meta.version})` : ""}. Exported ${meta.at ?? new Date().toISOString().slice(0, 16).replace("T", " ")}.`, "");
  const fill = meta.fill ?? ((t) => t); // the figures of a text, filled in by the page (story.js)
  // The columns of a chart with their readable names, as the page shows them; under the table the names of the columns themselves.
  const namesOf = (ch) => { const l = new Map((ch.labels ?? []).filter((x) => x[1] && x[1] !== x[0]).map((x) => [x[0], x[1]])), own = meta.names?.(ch) ?? {}; return (c) => l.get(c) ?? own[c] ?? c; };
  const chartMd = (ch) => {
    const step = Math.max(1, Math.ceil(ch.rows.length / 20)), nm = namesOf(ch), cols = [ch.x, ...ch.cols], other = cols.filter((c) => nm(c) !== c && !nm(c).includes(`(${c})`));
    return mdTable(cols.map(nm), ch.rows.filter((_, i) => i % step === 0), null) + (other.length ? `\n\nOriginal names: ${other.map((c) => `${nm(c)} is ${c}`).join("; ")}.` : "");
  };
  for (const b of meta.story ?? []) { // the story of the model comes first
    if (b.md !== undefined) { out.push(b.md, ""); continue; }
    const c = b.cell ?? {};
    for (const ch of (c.charts ?? []).filter((x) => x.step === b.chart)) out.push(`*${ch.title || "Chart"}*`, "", chartMd(ch), "");
    for (const m of [...(c.maps ?? []), ...(c.dists ?? [])].filter((x) => x.step === b.chart)) out.push(`*${m.title || "Picture"}: see the HTML version.*`, "");
  }
  if (meta.story?.length && cells.length) out.push("---", "", "# Runs and answers", "");
  for (const c of [...cells].map(normCell).reverse()) { // oldest first, as a report reads
    if (c.kind === "text") { out.push(fill(String(c.text ?? "")), ""); continue; }
    out.push(`## ${head(c)}`, "");
    if (c.title) out.push(`**${c.title}**`, "");
    if (c.question) out.push(`> ✦ ${c.question}${c.said ? ` (chosen: ${c.said})` : ""}`, "");
    if (c.answer?.before) {
      out.push(`*Answer ${KIND[c.answer.kind] ?? ""}, written by the language model:* ${c.answer.before}${c.answer.after ? ` ${c.answer.after}` : ""}`, "");
      if (c.answer.bad?.length) out.push(`⚠ Not in the result or the pipeline: ${c.answer.bad.join(", ")}.`, "");
      if (saysLeftOut(c.answer)) out.push(`*${LEFT_OUT}*`, "");
    }
    if (c.text) out.push(String(c.text), "");
    if (c.sources?.length) out.push(`Sources: ${webSources(c).map((x) => `[${x.title}](${x.url}) (${x.name})`).join("; ")}`, "");
    if (c.chain?.length) out.push("```", ...c.chain, "```", "");
    for (const s of c.answer?.steps ?? []) out.push(`*Step: ${stepToolName(s)} ${s.variable ?? ""}*`, "", "```", ...(s.lines ?? []), "```", "");
    if (c.errors) { out.push(...c.errors.map((e) => `- ❌ ${e}`), ""); continue; }
    for (const ch of c.charts ?? []) {
      out.push(`*Chart${ch.title ? `: ${ch.title}` : ""}* (${ch.cols.map(namesOf(ch)).join(", ")} against ${namesOf(ch)(ch.x)}; every ${Math.max(1, Math.ceil(ch.rows.length / 20))}th point)`, "");
      out.push(chartMd(ch), "");
    }
    if (c.scenarios?.length) { const t = scenarioTable(c); out.push(`*Scenarios compared with the base* (${c.scenarios.map((x) => `${x.title}: ${(x.variants ?? []).join(", ")}`).join("; ")})`, "", mdTable(t.columns, t.rows, t.num_rows), ""); }
    for (const [k, t] of Object.entries(c.tables ?? {})) out.push(`*${k}* · ${t.num_rows} rows`, "", mdTable(t.columns, t.rows, t.num_rows), "");
    for (const r of c.runbook ?? []) if (r.sample) out.push(`*${r.what === "input" ? "Before" : "After"} ${r.label}* · ${r.sample.num_rows} rows`, "", mdTable(r.sample.columns, r.sample.rows, r.sample.rows.length), "");
    if (c.fingerprint) out.push(`<sub>result ${String(c.fingerprint).slice(0, 24)}…</sub>`, "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}

// The pages on the internet an answer used.
function webSources(c) { return c.sources.filter((x) => /^https:\/\//.test(x.url)); }

// ------------------------------------------------------------ HTML
const COLORS = ["#2457c5", "#c2410c", "#2e9d5b", "#8a5cd1", "#b4231f", "#0e7490", "#a16207", "#be185d", "#4d7c0f"];

// One small line chart per variable (small multiples, one y-axis each).
function svgChart(x, ys, name, color) {
  const W = 260, H = 120, L = 44, B = 18, T = 16;
  const pts = x.map((v, i) => [v, ys[i]]).filter(([a, b]) => isNum(a) && isNum(b));
  if (pts.length < 2) return "";
  const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
  let y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const sx = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - 6);
  const sy = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const d = pts.map(([a, b], i) => `${i ? "L" : "M"}${sx(a).toFixed(1)},${sy(b).toFixed(1)}`).join("");
  const short = (v) => (Math.abs(v) >= 1e9 ? `${(v / 1e9).toPrecision(3)}G` : Math.abs(v) >= 1e6 ? `${(v / 1e6).toPrecision(3)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toPrecision(3)}k` : String(Number(v.toPrecision(3))));
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(name)}"><title>${esc(name)}</title><text x="${L}" y="11" class="t">${esc(name.length > 42 ? `${name.slice(0, 41)}…` : name)}</text>`
    + `<line x1="${L}" y1="${H - B}" x2="${W - 6}" y2="${H - B}" class="ax"/><text x="${L - 4}" y="${T + 4}" class="n" text-anchor="end">${short(y1)}</text><text x="${L - 4}" y="${H - B}" class="n" text-anchor="end">${short(y0)}</text>`
    + `<text x="${L}" y="${H - 4}" class="n">${fmtNum(x0)}</text><text x="${W - 6}" y="${H - 4}" class="n" text-anchor="end">${fmtNum(x1)}</text>`
    + `<path d="${d}" fill="none" stroke="${color}" stroke-width="2"/></svg>`;
}

function htmlTable(columns, rows, total) {
  const shown = rows.slice(0, MAX_ROWS);
  return `<table><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>${shown.map((r) => `<tr>${r.map((v) => `<td${isNum(v) ? ' class="r"' : ""}>${esc(fmtNum(v))}</td>`).join("")}</tr>`).join("")}</table>${(total ?? rows.length) > shown.length ? `<p class="m">${shown.length} of ${total ?? rows.length} rows shown.</p>` : ""}`;
}

// A chart or map as the page drew it (meta.pictures: {cell number: [{title, size, legend, svg, note, source}]};
// owner, 2026-12-22). legend and svg are markup of the page's own drawing code; the rest is text.
const PIC_SIZES = ["small", "medium", "full"];
const picture = (p) => `<figure class="p-${PIC_SIZES.includes(p.size) ? p.size : "medium"}"><figcaption>${esc(p.title)}</figcaption>${p.legend ?? ""}${p.svg ?? ""}${p.note ? `<p class="m">${esc(p.note)}</p>` : ""}${p.source ? `<p class="m">${esc(p.source)}</p>` : ""}</figure>`;
const PIC_CSS = () => `${REPORT_SVG_CSS}
.pics{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:12px;margin:8px 0}.pics figure{margin:0;min-width:0;border:1px solid #eceef1;border-radius:8px;padding:8px;background:#fff;color:#1d232b}.pics figcaption{font-weight:600;font-size:12px;margin-bottom:4px}
.p-small{grid-column:span 4}.p-medium{grid-column:span 6}.p-full{grid-column:span 12}@media (max-width:700px){.pics figure{grid-column:span 12}}
.pics svg{width:100%;height:auto;max-width:none;max-height:460px}.pics text{stroke:none}.pics .base{stroke:#dcdfe4}.pics .combosvg .grid,.pics .ygrid{stroke:#eceef1}.pics text.val{font-size:10px;fill:#1d232b}
.pics .cmp .sc0{stroke:#2457c5}.pics .cmp .sc1{stroke:#c2410c}.pics .cmp .sc2{stroke:#2e9d5b}.pics .cmp .sc3{stroke:#8a5cd1}.chlegend{margin:2px 0 4px}.pics .chlegend svg{width:26px;height:8px}`;

export function toHTML(cells, meta = {}) {
  const title = meta.title || "Quopt Studio notebook";
  const fill = meta.fill ?? ((t) => t);
  // The story of the model: html is markup of the page's own text code (story.js fillHTML), pictures as in the cells.
  const story = meta.story?.length ? `<article class="story">${meta.story.map((b) => (b.html !== undefined ? b.html : `<div class="pics">${(b.pictures ?? []).map(picture).join("")}</div>`)).join("\n")}</article>${cells.length ? `<h1 class="sep">Runs and answers</h1>` : ""}` : "";
  const body = story + [...cells].reverse().map((c) => {
    if (c.kind === "text") return `<section><p>${esc(fill(String(c.text ?? "")))}</p></section>`;
    const parts = [`<h2>${esc(head(c))}</h2>${c.title ? `<h3>${esc(c.title)}</h3>` : ""}`];
    if (c.question) parts.push(`<p class="q">✦ ${esc(c.question)}${c.said ? ` (chosen: ${esc(c.said)})` : ""}</p>`);
    if (c.answer?.before) parts.push(`<div class="a"><p class="m">Answer ${esc(KIND[c.answer.kind] ?? "")}, written by the language model</p><p>${esc(c.answer.before)}${c.answer.after ? ` ${esc(c.answer.after)}` : ""}</p>${c.answer.bad?.length ? `<p class="w">⚠ Not in the result or the pipeline: ${esc(c.answer.bad.join(", "))}.</p>` : ""}${saysLeftOut(c.answer) ? `<p class="m">${LEFT_OUT}</p>` : ""}</div>`);
    if (c.text) parts.push(`<p>${esc(c.text)}</p>`);
    if (c.sources?.length) parts.push(`<p class="m">Sources: ${webSources(c).map((x) => `<a href="${esc(x.url)}">${esc(x.title)}</a> (${esc(x.name)})`).join("; ")}</p>`);
    if (c.chain?.length) parts.push(`<details><summary>Causes computed from the model's equations</summary><pre>${esc(c.chain.join("\n"))}</pre></details>`);
    for (const s of c.answer?.steps ?? []) parts.push(`<details><summary>Step: ${esc(stepToolName(s))} ${esc(s.variable ?? "")}</summary><pre>${esc((s.lines ?? []).join("\n"))}</pre></details>`);
    if (c.errors) { parts.push(`<ul class="e">${c.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`); return `<section>${parts.join("")}</section>`; }
    const pics = meta.pictures?.[c.n];
    if (pics?.length) parts.push(`<div class="pics">${pics.map(picture).join("")}</div>`);
    else for (const ch of c.charts ?? []) {
      const xs = ch.rows.map((r) => r[0]);
      parts.push(`${ch.title ? `<p class="m">${esc(ch.title)}</p>` : ""}<div class="charts">${ch.cols.map((name, k) => {
        const lab = (ch.labels ?? []).find((l) => l[0] === name);
        return svgChart(xs, ch.rows.map((r) => r[k + 1]), lab?.[1] ? `${name} · ${lab[1]}` : name, COLORS[k % COLORS.length]);
      }).join("")}</div>`);
    }
    if (c.scenarios?.length) { const t = scenarioTable(c); parts.push(`<p class="m">Scenarios compared with the base (${esc(c.scenarios.map((x) => `${x.title}: ${(x.variants ?? []).join(", ")}`).join("; "))})</p>${htmlTable(t.columns, t.rows, t.num_rows)}`); }
    for (const [k, t] of Object.entries(c.tables ?? {})) parts.push(`<p class="m">${esc(k)} · ${t.num_rows} rows</p>${htmlTable(t.columns, t.rows, t.num_rows)}`);
    for (const r of c.runbook ?? []) if (r.sample) parts.push(`<details><summary>${r.what === "input" ? "Before" : "After"} ${esc(r.label)} · ${r.sample.num_rows} rows</summary>${htmlTable(r.sample.columns, r.sample.rows, r.sample.rows.length)}</details>`);
    if (c.fingerprint) parts.push(`<p class="m mono">result ${esc(String(c.fingerprint).slice(0, 24))}…</p>`);
    return `<section>${parts.join("")}</section>`;
  }).join("\n");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
body{font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d232b;background:#f4f5f7;margin:0;padding:24px}
main{max-width:1000px;margin:0 auto}
h1{font-size:22px;margin:0 0 4px}h2{font-size:12px;color:#66707c;font-weight:600;margin:0 0 4px}h3{font-size:15px;margin:0 0 8px}
section{background:#fff;border:1px solid #dcdfe4;border-radius:8px;padding:12px 14px;margin:12px 0;overflow-x:auto}
table{border-collapse:collapse;font-size:12px;margin:4px 0 8px}th,td{padding:3px 8px;border-bottom:1px solid #eceef1;text-align:left}th{color:#66707c;font-weight:600}td.r{text-align:right;font-variant-numeric:tabular-nums}
.m{color:#66707c;font-size:12px;margin:4px 0}.mono{font-family:ui-monospace,monospace}.q{font-style:italic}.a{border-left:3px solid #2457c5;padding-left:10px;margin:8px 0}.w{color:#a16207}.e{color:#b4231f}
pre{white-space:pre-wrap;font:12px/1.45 ui-monospace,monospace;background:#f6f8fd;border-radius:6px;padding:8px;margin:4px 0}
.charts{display:flex;flex-wrap:wrap;gap:8px}svg .t{font-size:11px;fill:#1d232b}svg .n{font-size:9px;fill:#66707c}svg .ax{stroke:#dcdfe4}
@media (prefers-color-scheme: dark){body{background:#16191e;color:#e6e8eb}section{background:#1f2329;border-color:#30353d}th,td{border-color:#30353d}svg .t{fill:#e6e8eb}svg .ax{stroke:#30353d}}
${meta.pictures ? PIC_CSS() : ""}
${story ? `.story{max-width:760px;margin:0 auto 32px;font-size:16px;line-height:1.6}.story h1{font-size:30px;line-height:1.2;margin:16px 0 8px}.story h2{font-size:21px;color:inherit;margin:28px 0 8px}.story h3{font-size:17px}.story .fig{font-weight:600}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}h1.sep{margin-top:24px}` : ""}
</style></head><body><main><h1>${esc(title)}</h1><p class="m">${meta.model ? `Model: ${esc(meta.model)}${meta.version ? ` (version ${esc(meta.version)})` : ""}. ` : ""}Exported ${esc(meta.at ?? new Date().toISOString().slice(0, 16).replace("T", " "))} from Quopt Studio. ${cells.length} cell(s), oldest first.</p>
${body}
</main></body></html>
`;
}

// ------------------------------------------------------------ report (out.report, A17)
// A written-up analysis as one self-contained HTML file or as Markdown:
// question, data (with licences and attribution), method, results (tables,
// charts with their text lines), conclusions, caveats and how to reproduce it.
// spec: the step's params; parts: [{caption, step, table?, svg?, legend?, text?}];
// meta: {model, version, at, sources: [{name, title, source, licence, attribution}], steps: [{label, title}], fingerprint}.
// Circles on a map and the kanban board, with the colours of the light theme (ws.css).
const PICTURE_CSS = `.mapsvg .maplabel{font-size:15.5px;fill:#1f2328;stroke:#fff;stroke-width:3.5;stroke-linejoin:round;paint-order:stroke}.mapframe{fill:none;stroke:#dcdfe4;stroke-width:1.5}.mapsvg .mapdot{fill:var(--mg);fill-opacity:.82;stroke:#fff;stroke-width:1.5}.maplegend i.dot{border-radius:50%;width:11px;height:11px;background:var(--mg)}.mg0{--mg:#1d232b}.mg1{--mg:#c2410c}.mg2{--mg:#2457c5}.mg3{--mg:#2e9d5b}.mg4{--mg:#8a5cd1}.mg5{--mg:#0e8a8f}.mapsizes{height:22px;width:auto}.mapsizes circle{fill:none;stroke:#5b6470;stroke-width:3}.kanban{display:grid;gap:4px;min-width:0}.kblane{font-weight:600;font-size:12.5px;margin-top:4px}.kbcols{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(150px,1fr);gap:8px;overflow-x:auto;min-width:0}.kbcol{background:#f6f8fd;border-radius:8px;padding:6px;min-width:0}.kbh{display:flex;justify-content:space-between;gap:6px;font-size:12px;color:#5b6470;margin-bottom:4px}.kbh span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kbh b{color:#1d232b;font-variant-numeric:tabular-nums}.kbcol ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}.kbcard{background:#fff;border:1px solid #dcdfe4;border-radius:6px;padding:4px 7px;height:66px;display:flex;flex-direction:column;justify-content:space-between;font-size:11.5px;line-height:1.3;min-width:0;margin:0}.kbcard b,.kbnote{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:none}.kbnote,.kbfoot{color:#5b6470}.kbmark{border-left:3px solid #8a5cd1}.kbcard progress{-webkit-appearance:none;appearance:none;display:block;width:100%;height:4px;border:0;border-radius:2px;background:#eceef1;overflow:hidden;flex:none}.kbcard progress::-webkit-progress-bar{background:#eceef1}.kbcard progress::-webkit-progress-value{background:#2457c5}.kbcard progress::-moz-progress-bar{background:#2457c5}.kbfoot{display:flex;gap:6px;white-space:nowrap;overflow:hidden}.kbfoot span{overflow:hidden;text-overflow:ellipsis}.kbamt{margin-left:auto;color:#1d232b;font-variant-numeric:tabular-nums;flex:none}.kblate{color:#b42323;font-weight:600}.kbbadge{color:#1d232b;font-weight:600}.kbroom{height:66px;margin:0}.kbslim{height:50px}.kbcard:not(:has(.kbnote)){height:50px}.kbmore{font-size:11px;color:#5b6470;min-height:15px;margin-top:2px}`;
const REPORT_SVG_CSS = `${PICTURE_CSS}svg{max-width:100%;height:auto}.minisvg,.mapsvg{width:100%;max-width:560px}.ln{fill:none;stroke:#00a080;stroke-width:2}.bm{fill:#00a080;opacity:.85}
.base,.ax line{stroke:#dcdfe4}text.ax,svg text{font-size:10px;fill:#66707c}.dotm{fill:#00a080;fill-opacity:.75}.med{stroke:#fff;stroke-width:2}.ref{stroke:#66707c;stroke-dasharray:3 3}
.end{fill:#00a080}.cross,.hov,.hidden{display:none}.reg{stroke:#fff;stroke-width:.6}.reg.none,.lg i.none{fill:#eceef1;background:#eceef1}
.lg{display:inline-flex;align-items:center;gap:4px;margin-right:12px;font-size:12px}.lg i{display:inline-block;width:14px;height:10px;border-radius:2px}
${[...Array(9).keys()].map((i) => `.mc${i}{fill:hsl(212 ${Math.round(45 + (25 * i) / 8)}% ${Math.round(92 - (60 * i) / 8)}%);background:hsl(212 ${Math.round(45 + (25 * i) / 8)}% ${Math.round(92 - (60 * i) / 8)}%)}`).join("")}
${EXPORT_CSS}`;

export function reportSections(spec = {}, meta = {}) {
  const research = (spec.template ?? "research") === "research";
  const S = [];
  if (spec.question) S.push({ id: "question", title: research ? "Question" : "Introduction", text: spec.question });
  if (research) {
    S.push({ id: "data", title: "Data", list: (meta.sources ?? []).map((d) => `${d.title || d.name}${d.source ? ` (${d.source})` : ""}${d.licence ? `. Licence: ${d.licence}` : ""}${d.attribution ? `. ${d.attribution}` : ""}${d.terms ? `. Terms: ${d.terms}` : ""}`) });
    S.push({ id: "method", title: "Method", list: (meta.steps ?? []).map((s) => `${s.label}: ${s.title}`) });
  }
  S.push({ id: "results", title: "Results", text: meta.run || "" }); // which run the figures are from
  if (spec.conclusions) S.push({ id: "conclusions", title: "Conclusions", text: spec.conclusions });
  if (research && spec.caveats) S.push({ id: "caveats", title: "Caveats", text: spec.caveats });
  if (research) S.push({ id: "reproduce", title: "How to reproduce", text: `Made with Quopt Studio from the model ${meta.model ?? ""}${meta.version ? ` (version ${meta.version})` : ""} on ${meta.at ?? ""}.${meta.fingerprint ? ` Result fingerprint ${String(meta.fingerprint).slice(0, 24)}.` : ""} Open the model file and run the pipeline to get the same numbers.` });
  return S;
}

const paras = (t) => String(t ?? "").split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join("");

export function toReport(spec = {}, parts = [], meta = {}) {
  const title = spec.title || "Report";
  const body = reportSections(spec, meta).map((s) => {
    if (s.id === "results") {
      const items = parts.map((p, i) => `<figure>${p.caption ? `<figcaption><b>${i + 1}.</b> ${esc(p.caption)}</figcaption>` : ""}${p.text ? `<p class="m">${esc(p.text)}</p>` : ""}${p.legend ?? ""}${p.svg ?? ""}${p.table ? htmlTable(p.table.columns, p.table.rows, p.table.num_rows) : ""}${p.error ? `<p class="e">${esc(p.error)}</p>` : ""}</figure>`).join("");
      return `<section><h2 class="s">${esc(s.title)}</h2>${s.text ? paras(s.text) : ""}${items || "<p class=\"m\">No results chosen.</p>"}</section>`;
    }
    return `<section><h2 class="s">${esc(s.title)}</h2>${s.text ? paras(s.text) : ""}${s.list ? (s.list.length ? `<ul>${s.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "<p class=\"m\">None.</p>") : ""}</section>`;
  }).join("\n");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d232b;background:#fff;margin:0;padding:32px}
main{max-width:860px;margin:0 auto}h1{font-size:26px;margin:0 0 4px}h2.s{font-size:18px;margin:24px 0 8px;border-bottom:1px solid #dcdfe4;padding-bottom:4px}
figure{margin:12px 0 20px}figcaption{font-weight:600;margin-bottom:4px}
table{border-collapse:collapse;font-size:13px;margin:4px 0 8px}th,td{padding:3px 8px;border-bottom:1px solid #eceef1;text-align:left}th{color:#66707c;font-weight:600}td.r{text-align:right;font-variant-numeric:tabular-nums}
.m{color:#66707c;font-size:13px;margin:4px 0}.e{color:#b4231f}
${REPORT_SVG_CSS}
@media print{body{padding:0}figure{break-inside:avoid}}
</style></head><body><main><h1>${esc(title)}</h1><p class="m">${meta.model ? `Model: ${esc(meta.model)}${meta.version ? ` (version ${esc(meta.version)})` : ""}. ` : ""}${esc(meta.at ?? "")}. To make a PDF, open this file and print it.</p>
${body}
</main></body></html>
`;
}

export function toReportMarkdown(spec = {}, parts = [], meta = {}) {
  const out = [`# ${spec.title || "Report"}`, "", `*${meta.model ? `Model: ${meta.model}${meta.version ? ` (version ${meta.version})` : ""}. ` : ""}${meta.at ?? ""}.*`, ""];
  for (const s of reportSections(spec, meta)) {
    out.push(`## ${s.title}`, "");
    if (s.id === "results") {
      if (s.text) out.push(s.text, "");
      parts.forEach((p, i) => {
        out.push(`**${i + 1}. ${p.caption ?? ""}**`, "");
        if (p.text) out.push(p.text, "");
        if (p.table) {
          const rows = p.table.rows.slice(0, MAX_ROWS);
          out.push(`| ${p.table.columns.map(mdCell).join(" | ")} |`, `|${p.table.columns.map(() => " --- ").join("|")}|`, ...rows.map((r) => `| ${r.map(mdCell).join(" | ")} |`), "");
          if (p.table.num_rows > rows.length) out.push(`*${rows.length} of ${p.table.num_rows} rows shown.*`, "");
        }
        if (p.error) out.push(`> ${p.error}`, "");
      });
      if (!parts.length) out.push("No results chosen.", "");
      continue;
    }
    if (s.text) out.push(s.text, "");
    if (s.list) out.push(...(s.list.length ? s.list.map((x) => `- ${x}`) : ["None."]), "");
  }
  return out.join("\n");
}

// ------------------------------------------------------------ dashboards (viz.dashboard, A19)
// The values a filter column takes in the table items, sorted.
export function filterValues(parts, column) {
  const vals = new Set();
  for (const p of parts) {
    const i = p.table?.columns.indexOf(column) ?? -1;
    if (i >= 0) for (const r of p.table.rows) if (r[i] !== null && r[i] !== undefined && r[i] !== "") vals.add(String(r[i]));
  }
  return [...vals].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}
// The items with a filter applied: {column: value}; a table with that column
// keeps the matching rows, other items are left as they are and say so.
export function filterParts(parts, filters = {}) {
  const on = Object.entries(filters).filter(([, v]) => v !== "" && v !== null && v !== undefined);
  if (!on.length) return parts;
  return parts.map((p) => {
    if (!p.table) return p.svg ? { ...p, note: "This chart shows all rows; filters apply to tables." } : p;
    const idx = on.map(([c, v]) => [p.table.columns.indexOf(c), String(v)]);
    if (idx.every(([i]) => i < 0)) return { ...p, note: "This table has none of the filter columns." };
    const rows = p.table.rows.filter((r) => idx.every(([i, v]) => i < 0 || String(r[i]) === v));
    return { ...p, table: { ...p.table, rows, num_rows: rows.length }, note: `Filtered: ${on.map(([c, v]) => `${c} = ${v}`).join(", ")}.` };
  });
}
// On a dashboard one chart fills its box, also a box wider than the 560px of a report (owner, 2026-12-22).
// --k (560px / the width of the box) keeps its text, points and lines the size they have at 560px. On paper it is never taller than a page.
const DASH_SVG_CSS = `figure{container-type:inline-size}@container (min-width:561px){figure>svg:is(.minisvg,.mapsvg):only-of-type{--k:tan(atan2(560px,100cqw));max-width:none}
figure>svg.minisvg:only-of-type text{font-size:calc(10px*var(--k))}figure>svg.heatsvg:only-of-type text.hv{font-size:calc(9px*var(--k))}
figure>svg.minisvg:only-of-type :is(.dotm,.pt){r:calc(2.5px*var(--k))}figure>svg.minisvg:only-of-type .end{r:calc(3px*var(--k))}figure>svg.minisvg:only-of-type :is(.pt,line){stroke-width:calc(1px*var(--k))}
figure>svg.minisvg:only-of-type :is(.ln,.med){stroke-width:calc(2px*var(--k))}}@media print{figure>svg:only-of-type{max-height:95vh}}`;
// A dashboard as one HTML file: the items on a grid, as the step lays them out.
export function toDashboard(spec = {}, parts = [], meta = {}) {
  const title = spec.title || "Dashboard", cols = Math.min(3, Math.max(1, Number(spec.columns ?? 2)));
  const items = parts.map((p, i) => {
    const w = Math.min(cols, Math.max(1, Number(spec.items?.[i]?.width ?? 1)));
    return `<figure class="w${w}">${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}${p.text ? `<p class="m">${esc(p.text)}</p>` : ""}${p.legend ?? ""}${p.svg ?? ""}${p.table ? htmlTable(p.table.columns, p.table.rows, p.table.num_rows) : ""}${p.note ? `<p class="m">${esc(p.note)}</p>` : ""}${p.error ? `<p class="e">${esc(p.error)}</p>` : ""}</figure>`;
  }).join("\n");
  const filt = Object.entries(meta.filters ?? {}).filter(([, v]) => v);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
body{font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d232b;background:#f6f7f9;margin:0;padding:24px}
h1{font-size:22px;margin:0 0 4px}.grid{display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:16px;margin-top:16px}
figure{margin:0;background:#fff;border:1px solid #dcdfe4;border-radius:10px;padding:12px;overflow:auto}figcaption{font-weight:600;margin-bottom:6px}
${[1, 2, 3].map((w) => `.w${w}{grid-column:span ${w}}`).join("")}
table{border-collapse:collapse;font-size:12px}th,td{padding:3px 8px;border-bottom:1px solid #eceef1;text-align:left}th{color:#66707c}td.r{text-align:right;font-variant-numeric:tabular-nums}
.m{color:#66707c;font-size:12px;margin:4px 0}.e{color:#b4231f}
${REPORT_SVG_CSS}
${DASH_SVG_CSS}
@media (max-width:760px){.grid{grid-template-columns:1fr}${[1, 2, 3].map((w) => `.w${w}`).join(",")}{grid-column:span 1}}
</style></head><body><h1>${esc(title)}</h1><p class="m">${meta.model ? `Model: ${esc(meta.model)}. ` : ""}${esc(meta.at ?? "")}${filt.length ? `. Filter: ${filt.map(([c, v]) => `${esc(c)} = ${esc(v)}`).join(", ")}` : ""}</p>
<div class="grid">
${items}
</div></body></html>
`;
}

// ------------------------------------------------------------ publication page (out.publish, A21)
const csvCell = (v) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (t) => [t.columns.map(csvCell).join(","), ...t.rows.map((r) => r.map(csvCell).join(","))].join("\n");
// spec: the step's params; parts: as for a report (with fullTable for include_data);
// meta: {model, version, at, description, sources, steps, fingerprint, tour: [{title, text}]}.
export function toPublication(spec = {}, parts = [], meta = {}) {
  const title = spec.title || meta.model || "Results", aud = spec.audience ?? "public";
  const items = parts.map((p, i) => `<figure>${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}${p.legend ?? ""}${p.svg ?? ""}${p.text ? `<p class="m">${esc(p.text)}</p>` : ""}${p.table ? htmlTable(p.table.columns, p.table.rows.slice(0, 20), p.table.num_rows) : ""}${p.error ? `<p class="e">${esc(p.error)}</p>` : ""}${spec.include_data && p.fullTable ? `<p class="m"><a download="${esc(`item-${i + 1}.csv`)}" href="data:text/csv;charset=utf-8,${encodeURIComponent(toCsv(p.fullTable))}">Download the data (CSV, ${p.fullTable.rows.length} rows)</a></p>` : ""}</figure>`).join("\n");
  const tour = spec.include_tour !== false && meta.tour?.length ? `<section><h2>A short tour</h2><ol>${meta.tour.map((s) => `<li><b>${esc(s.title)}</b> ${esc(s.text ?? "")}</li>`).join("")}</ol></section>` : "";
  const sources = (meta.sources ?? []).map((d) => `<li>${esc(d.title || d.name)}${d.source ? ` (${esc(d.source)})` : ""}${d.licence ? `. Licence: ${esc(d.licence)}` : ""}${d.attribution ? `. ${esc(d.attribution)}` : ""}${d.terms ? `. Terms: ${esc(d.terms)}` : ""}</li>`).join("");
  const method = aud !== "public" && meta.steps?.length ? `<section><h2>How this was computed</h2><ul>${meta.steps.map((s) => `<li>${esc(s.label)}: ${esc(s.title)}</li>`).join("")}</ul></section>` : "";
  const expert = aud === "experts" ? `<p class="m">Made with Quopt Studio from the model ${esc(meta.model ?? "")}${meta.version ? ` (version ${esc(meta.version)})` : ""}.${meta.fingerprint ? ` Result fingerprint ${esc(String(meta.fingerprint).slice(0, 24))}.` : ""} Open the model file and run it to get the same numbers.</p>` : "";
  const unc = spec.uncertainty ? `<section><h2>How certain is this?</h2>${String(spec.uncertainty).split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join("")}</section>` : "";
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
body{font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d232b;background:#fff;margin:0;padding:32px}
main{max-width:820px;margin:0 auto}h1{font-size:28px;margin:0 0 6px}h2{font-size:19px;margin:28px 0 8px}
figure{margin:16px 0 24px}figcaption{font-weight:600;margin-bottom:6px}
table{border-collapse:collapse;font-size:13px}th,td{padding:3px 8px;border-bottom:1px solid #eceef1;text-align:left}th{color:#66707c}td.r{text-align:right;font-variant-numeric:tabular-nums}
.m{color:#66707c;font-size:13px;margin:4px 0}.e{color:#b4231f}.lead{font-size:18px}
${REPORT_SVG_CSS}
</style></head><body><main><h1>${esc(title)}</h1>
${spec.summary ? `<p class="lead">${esc(spec.summary)}</p>` : meta.description ? `<p class="lead">${esc(meta.description)}</p>` : ""}
${items}
${unc}${tour}${method}
<section><h2>Sources</h2>${sources ? `<ul>${sources}</ul>` : "<p class=\"m\">No data sources named.</p>"}</section>
<p class="m">${esc(meta.at ?? "")}. Quopt Studio is experimental software: check the results before you rely on them.</p>${expert}
</main></body></html>
`;
}
