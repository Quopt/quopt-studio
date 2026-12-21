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
// The why-analysis of results computed from other data (owner, 2026-12-21; ADR-0026):
// the tools explain_contribution, explain_prediction and explain_spread each run
// one explain step (stats.explain_contribution, stats.explain_prediction, ml.explain,
// sim.explain_spread) on a step result, in a small pipeline of that step and the
// steps it reads. This file plans those steps; ws.js runs them in a Worker. The app
// computes every number, the language model only tells them. Pure, no DOM.

const ref = (v) => String(v ?? "").split(".")[0];

// The explain pipeline: the steps `refs` read (and what they read, back to the
// data), in pipeline order, and the explain step after them.
export function explainPipeline(pipeline, step) {
  const all = pipeline?.steps ?? [], byId = new Map(all.map((s) => [s.id, s]));
  const need = new Set();
  const walk = (id) => { if (need.has(id) || !byId.has(id)) return; need.add(id); for (const v of Object.values(byId.get(id).inputs ?? {})) walk(ref(v)); };
  for (const v of Object.values(step.inputs ?? {})) walk(ref(v));
  const steps = JSON.parse(JSON.stringify(all.filter((s) => need.has(s.id))));
  steps.push(step);
  return { ...JSON.parse(JSON.stringify({ ...pipeline, steps: [] })), id: "explain", title: step.title ?? "Explain", steps };
}

const REGRESSION = /^stats\.(linear|logistic|count|panel|quantile|iv|choice)_regression$/;
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ""));

// explain_contribution on step st (its output `output`): the explain step, with
// defaults from the step itself: a data.compute column is split over the inputs of
// its expression; a stats.aggregate result over its groups (one group column: the
// share of every group; two: the first tells the periods apart, the second the parts).
export function contributionStep(st, output, args = {}) {
  const p = { value: args.value, parts: args.parts, by: args.by, from: args.from, to: args.to, weight: args.weight, where: args.where };
  if (st.module === "data.compute" && !args.value) Object.assign(p, { expr: st.params?.expr, name: st.params?.name });
  if (st.module === "stats.aggregate") {
    const g = st.params?.group_by ?? [], a = (st.params?.aggregates ?? [])[0];
    if (!p.value && a) p.value = a.name || (a.column ? `${a.fn}_${a.column}` : a.fn);
    if (!p.parts && !p.by) Object.assign(p, g.length >= 2 ? { by: g[0], parts: g[1] } : { parts: g[0] });
  }
  if (!p.expr && !p.value) throw new Error("value: name the number column to explain (read_result shows the columns)");
  return { id: "explain", title: `Contributions: ${st.id}`, module: "stats.explain_contribution", inputs: { data: `${st.id}.${output}` }, params: clean(p) };
}

// explain_prediction on step st: a regression (coefficients and the data it was
// fitted on), a forecast (ts.forecast: trend + season + rest) or a trained model
// (ml.train: ml.explain's permutation importance). season: the forecast's season.
export function predictionStep(st, args = {}, season = 0) {
  const base = { id: "explain", title: `Prediction: ${st.id}` };
  if (REGRESSION.test(st.module)) {
    const link = st.module === "stats.logistic_regression" ? ((st.params?.link ?? "logit") === "logit" ? "logit" : "identity")
      : st.module === "stats.count_regression" ? "log" : "identity";
    if (args.row == null && !args.by) throw new Error("give row (a row of the data, from 1) or by with from and to (two groups to compare)");
    return { ...base, module: "stats.explain_prediction", inputs: { coefficients: `${st.id}.coefficients`, data: st.inputs?.data },
      params: clean({ row: args.row, by: args.by, from: args.from, to: args.to, where: args.where, link }) };
  }
  if (st.module === "ts.forecast") {
    return { ...base, module: "stats.explain_prediction", inputs: { forecast: `${st.id}.forecast` },
      params: clean({ period: args.period, where: args.where, time: st.params?.time, value: st.params?.value, season: Number(st.params?.season) || season || 0 }) };
  }
  if (/^ml\./.test(st.module) && st.inputs?.data) {
    return { ...base, module: "ml.explain", inputs: { model: `${st.id}.model`, data: st.inputs.data }, params: {} };
  }
  throw new Error(`explain_prediction works on a regression, ts.forecast or ml.train step, not on ${st.module}`);
}

// explain_spread on step st: the runs (or Monte Carlo's correlations) and the outcome.
export function spreadStep(st, args = {}) {
  const out = args.output || args.variable;
  const base = { id: "explain", title: `Spread: ${st.id}`, module: "sim.explain_spread" };
  if (st.module === "sim.monte_carlo") return { ...base, inputs: { runs: `${st.id}.sensitivity` }, params: clean({ output: out || (st.params?.outputs ?? [])[0] }) };
  if (st.module === "sim.sensitivity") return { ...base, inputs: { runs: `${st.id}.runs` }, params: clean({ output: out || st.params?.output }) };
  if (st.module === "sim.experiment_design") return { ...base, inputs: { runs: `${st.id}.results` }, params: clean({ output: out || (st.params?.responses ?? [])[0] }) };
  throw new Error(`explain_spread works on a sim.monte_carlo, sim.sensitivity or sim.experiment_design step, or on the scenarios; not on ${st.module}`);
}
export const SPREAD_MODULES = ["sim.sensitivity", "sim.monte_carlo", "sim.experiment_design"];

// The scenarios ranked by how far they move one variable from the base, with
// what each changes: rows of scenarioTable() (variable, scenario, at, base, value,
// difference %), scenarios [{title, name, variants}], variants {name: {of, changes}}.
export function scenarioSpread(rows, variable, scenarios = [], variants = {}) {
  const lc = (s) => String(s ?? "").toLowerCase();
  const mine = rows.filter((r) => lc(r[0]) === lc(variable) && typeof r[3] === "number" && typeof r[4] === "number");
  if (!mine.length) return null;
  const diff = mine.map((r) => ({ scenario: r[1], at: r[2], base: r[3], value: r[4], change: r[4] - r[3], pct: r[5] }));
  const tot = diff.reduce((a, d) => a + Math.abs(d.change), 0);
  diff.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const what = (title) => {
    const sc = scenarios.find((s) => (s.title ?? s.name) === title);
    return (sc?.variants ?? []).map((vn) => { const v = variants[vn]; return v ? `${vn}: ${(v.changes ?? []).slice(0, 3).map((ch) => `${ch.column} ${ch.was} → ${ch.value}`).join(", ")}` : vn; }).join("; ");
  };
  const lines = [`${variable} at ${diff[0].at}: base ${r4(diff[0].base)}. The scenarios, the one that moves it most first (difference from the base, and its share of all differences):`];
  for (const d of diff) lines.push(`- ${d.scenario}: ${r4(d.value)} (${d.change >= 0 ? "+" : ""}${r4(d.change)}${d.pct != null ? `, ${d.pct > 0 ? "+" : ""}${d.pct}%` : ""}), ${tot ? Math.round(Math.abs(d.change) / tot * 100) : 0}% of all differences${what(d.scenario) ? `; it changes ${what(d.scenario)}` : ""}`);
  return { text: lines.join("\n"), table: { columns: ["scenario", "base", "value", "difference", "difference %", "share %"], rows: diff.map((d) => [d.scenario, r4(d.base), r4(d.value), r4(d.change), d.pct, tot ? Math.round(Math.abs(d.change) / tot * 1000) / 10 : null]), num_rows: diff.length } };
}

// A result table of the Worker as a tool table: {columns, rows, num_rows}.
export function toolTable(t, limit = 30) {
  if (!t?.schema) return null;
  const rows = (t.rows ?? []).slice(0, limit).map((r) => r.map((v) => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v)));
  return { columns: t.schema.map((f) => f.name), rows, num_rows: t.num_rows ?? t.rows?.length ?? rows.length };
}

// The lines of ml.explain's importance table.
export function importanceText(t, step) {
  const tab = toolTable(t, 15);
  if (!tab?.rows.length) return `ml.explain found no features for ${step}.`;
  const [f, imp, sd] = ["feature", "importance", "sd"].map((c) => tab.columns.indexOf(c));
  return [`Permutation importance of the model of ${step}: how much its score (R² or accuracy) drops when one feature is shuffled, largest first:`,
    ...tab.rows.map((r) => `- ${r[f]}: ${r[imp]}${sd >= 0 && r[sd] != null ? ` (± ${r[sd]})` : ""}`)].join("\n");
}
