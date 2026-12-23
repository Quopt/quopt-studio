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
// Going through the code of a code step line by line (owner, 2026-12-23): what the compute
// Worker kept (python/qstudio/steptrace.py) as a picture of one moment, and as facts for the
// assistant. Pure, no DOM; tested in Node: tests/code-steps.test.mjs.
// trace: {code, lines: [{line, part, nth, set: {name: {kind, text}}, since?, error?}], times, cut,
//         printed, error?: {line, text}, inputs: {name: table}, output?: table}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Every variable after line number `at` of the trace: {name: {kind, text, now}}; now: made or
// changed by that line. A function sees its own variables, the code outside its own.
export function varsAt(trace, at) {
  const here = trace.lines[at], out = {};
  if (!here) return out;
  for (let i = 0; i <= at; i++) {
    const l = trace.lines[i];
    if (l.part !== here.part) continue;
    for (const [k, v] of Object.entries(l.since ?? {})) { delete out[k]; out[k] = { ...v, now: false }; }
    for (const [k, v] of Object.entries(l.set ?? {})) { delete out[k]; out[k] = { ...v, now: i === at }; }
  }
  return out;
}

// Where to start: at the line that went wrong, else at the first.
export const startAt = (trace) => (trace.error && trace.lines.length ? trace.lines.length - 1 : 0);

// What the line did, in one sentence.
export function whatHappened(trace, at) {
  const l = trace.lines[at];
  if (!l) return trace.error ? "The code did not start." : "No line ran.";
  if (l.error) return `Line ${l.line} went wrong.`;
  const names = Object.keys(l.set ?? {}), turn = trace.times?.[l.line] > 1 ? ` (time ${l.nth} of ${trace.times[l.line]})` : "";
  return `Line ${l.line}${turn}${l.part ? `, in ${l.part}()` : ""} ${names.length ? `made or changed ${names.join(", ")}.` : "changed no variable."}`;
}

const table = (t) => `<div class="tblwrap" tabindex="0"><table class="prev"><tr>${t.schema.map((f) => `<th>${esc(f.name)}</th>`).join("")}</tr>${t.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(typeof v === "number" ? Number(v.toPrecision(8)) : v)}</td>`).join("")}</tr>`).join("")}</table></div>`;

export function traceHTML(trace, at) {
  const l = trace.lines[at], n = trace.lines.length, line = l?.line ?? trace.error?.line, bad = trace.error?.line;
  const vars = Object.entries(varsAt(trace, at)).reverse();
  return `<div class="codewalk" data-walk>
    <div class="row"><button type="button" data-walkto="${at - 1}"${at <= 0 ? " disabled" : ""}>← Back</button><button type="button" class="primary" data-walkto="${at + 1}"${at >= n - 1 ? " disabled" : ""}>Next line →</button>
      <span class="small muted">${n ? `Line ${at + 1} of ${n} that ran` : ""}</span><button type="button" data-walkto="end">Close</button></div>
    ${n > 1 ? `<input type="range" data-walkrange min="0" max="${n - 1}" value="${at}" aria-label="Which line that ran">` : ""}
    <ol class="codelines mono" aria-label="The code">${trace.code.split("\n").map((c, i) => `<li class="${i + 1 === line ? "here" : ""}${i + 1 === bad ? " bad" : ""}${!trace.times?.[i + 1] ? " off" : ""}"${i + 1 === line ? ` aria-current="step"` : ""}><code>${esc(c) || " "}</code></li>`).join("")}</ol>
    <p role="status"><b>${esc(whatHappened(trace, at))}</b></p>
    ${trace.error && (!l || l.error) ? `<div class="probbox small">${esc(trace.error.text)}</div>` : ""}
    ${vars.length ? `<table class="grid walkvars"><tr><th>Name</th><th>What it is</th><th>What is in it</th></tr>${vars.map(([k, v]) => `<tr class="${v.now ? "now" : ""}"><td class="mono">${esc(k)}</td><td>${esc(v.kind)}</td><td>${esc(v.text)}</td></tr>`).join("")}</table>` : ""}
    ${trace.printed ? `<div class="small"><b>Printed</b></div><pre class="small">${esc(trace.printed)}</pre>` : ""}
    ${Object.entries(trace.inputs ?? {}).map(([k, t]) => `<div class="small"><b>Goes in:</b> <span class="mono">${esc(k)}</span>, ${plural(t.num_rows, "row")}</div>${table(t)}`).join("")}
    ${trace.output ? `<div class="small"><b>Comes out:</b> <span class="mono">result</span>, ${plural(trace.output.num_rows, "row")}</div>${table(trace.output)}` : ""}
    ${trace.cut ? `<p class="small muted">A line that ran many times is shown only its first times.</p>` : ""}</div>`;
}

// The same for the assistant's tool: one short line per line that ran, the error first.
export function traceFacts(trace, limit = 40) {
  const src = trace.code.split("\n"), rows = trace.lines.length > limit ? [...trace.lines.slice(0, limit / 2), ...trace.lines.slice(-limit / 2)] : trace.lines;
  return {
    ...(trace.error ? { error: { ...trace.error, code: (src[(trace.error.line ?? 0) - 1] ?? "").trim() } } : { finished: true }),
    lines: rows.map((l) => `${l.line}${trace.times?.[l.line] > 1 ? ` (time ${l.nth} of ${trace.times[l.line]})` : ""}: ${(src[l.line - 1] ?? "").trim()}${l.since ? `${Object.entries(l.since).map(([k, v]) => ` | before it, after the whole loop: ${k} = ${v.kind}: ${v.text}`).join("")}` : ""}${Object.entries(l.set ?? {}).map(([k, v]) => ` | ${k} = ${v.kind}: ${v.text}`).join("")}${l.error ? ` | ${l.error}` : ""}`),
    lines_that_ran: trace.lines.length,
    never_ran: src.map((c, i) => [c.trim(), i + 1]).filter(([c, i]) => c && !c.startsWith("#") && !trace.times?.[i]).map(([, i]) => i),
    ...(trace.printed ? { printed: trace.printed } : {}),
    inputs: Object.fromEntries(Object.entries(trace.inputs ?? {}).map(([k, t]) => [k, { columns: t.schema.map((f) => `${f.name} (${f.type})`), num_rows: t.num_rows }])),
    ...(trace.output ? { output: { columns: trace.output.schema.map((f) => f.name), rows: trace.output.rows, num_rows: trace.output.num_rows } } : {}),
  };
}
