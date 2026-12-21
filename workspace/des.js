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
// Discrete event helpers for the page and the assistant (ROADMAP 7j, ADR-0034).
// Pure functions on the `structure` and `summary` outputs of sim.discrete_event.
// structure columns: kind, process, step, action, resource, amount, duration,
// next, probability, order, doc. Tests: tests/des.test.mjs.

const COLS = ["kind", "process", "step", "action", "resource", "amount", "duration", "next", "probability", "order", "doc"];
const obj = (r) => Object.fromEntries(COLS.map((c, i) => [c, r[i] ?? ""]));
const pct = (x) => `${Math.round(x * 100)}%`;
const num = (x) => (x === null || x === undefined || Number.isNaN(x) ? "?" : Math.abs(x) >= 100 ? Math.round(x).toLocaleString("en-US") : String(Math.round(x * 10) / 10));

// One process as a sentence per step: "seize desk, hold uniform(1, 3), release desk; with 30% go to see_nurse".
export function scriptText(rows, process) {
  const st = rows.map(obj).filter((r) => r.kind === "step" && r.process === process);
  return st.map((r) => {
    if (r.action === "seize") return `wait for ${r.amount && r.amount !== "1" ? `${r.amount} × ` : ""}${r.resource}`;
    if (r.action === "release") return `free ${r.resource}`;
    if (r.action === "hold") return `take ${r.duration}`;
    if (r.action === "branch") return `with ${pct(Number(r.probability))} go to ${r.next}`;
    if (r.action === "goto") return `go to ${r.next}`;
    return "leave";
  }).map((t, i) => `${st[i].step}: ${t}`).join("; ");
}

// The model in a few sentences, from its structure: arrivals, resources, scripts.
export function describeProcesses(rows, { timeUnit = "time unit" } = {}) {
  const all = rows.map(obj);
  const sources = all.filter((r) => r.kind === "source"), resources = all.filter((r) => r.kind === "resource");
  const procs = [...new Set(all.filter((r) => r.kind === "step").map((r) => r.process))];
  const text = `A discrete event model with ${procs.length} process(es), ${resources.length} resource(s) and ${sources.length} arrival stream(s); time in ${timeUnit}s. `
    + `Arrivals: ${sources.map((s) => `${s.process} every ${s.duration}${s.order || s.doc ? ` (${[s.order, s.doc].filter(Boolean).join("; ")})` : ""}`).join("; ")}. `
    + `Resources: ${resources.map((r) => `${r.process} × ${r.amount}`).join(", ")}.`;
  return { text, processes: procs.map((p) => ({ process: p, script: scriptText(rows, p) })), resources: resources.map((r) => ({ name: r.process, capacity: Number(r.amount) })) };
}

// The summary as facts: the busiest resource, the longest waits, the time in the system.
export function summaryFacts(columns, rows, { timeUnit = "time unit", entity = "entities" } = {}) {
  const ix = (c) => columns.indexOf(c);
  const res = rows.filter((r) => r[ix("kind")] === "resource"), procs = rows.filter((r) => r[ix("kind")] === "process");
  const busiest = [...res].sort((a, b) => b[ix("utilisation")] - a[ix("utilisation")])[0];
  const waits = [...res].filter((r) => r[ix("mean_wait")] !== null && !Number.isNaN(r[ix("mean_wait")])).sort((a, b) => b[ix("mean_wait")] - a[ix("mean_wait")]);
  const lines = [];
  for (const p of procs) lines.push(`${num(p[ix("count")])} ${entity} (${p[ix("name")]}) arrived; they spent on average ${num(p[ix("mean_time_in_system")])} ${timeUnit}s in the system (90% within ${num(p[ix("p90_time_in_system")])}), of which ${num(p[ix("mean_wait")])} waiting.`);
  if (busiest) lines.push(`The busiest resource is ${busiest[ix("name")]}: in use ${pct(busiest[ix("utilisation")])} of the time (capacity ${num(busiest[ix("capacity")])}).`);
  if (waits.length) lines.push(`The longest waits: ${waits.slice(0, 3).map((r) => `${r[ix("name")]} ${num(r[ix("mean_wait")])} on average, 90% within ${num(r[ix("p90_wait")])}, at most ${num(r[ix("max_queue")])} waiting`).join("; ")}.`);
  const over = res.filter((r) => r[ix("utilisation")] > 0.95);
  if (over.length) lines.push(`${over.map((r) => r[ix("name")]).join(", ")} ${over.length > 1 ? "are" : "is"} (nearly) always busy: the queue keeps growing, so a longer run gives longer waits.`);
  return lines;
}
