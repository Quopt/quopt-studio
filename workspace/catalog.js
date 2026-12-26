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
// The step catalogue for people (owner, 2026-12-19): every module in a
// category a person understands, and a search over title, id, aliases,
// category and description that also takes a question ("which regression
// analyses are there?"). Words of other languages map to the English words
// of the catalogue through the phrase packs (locales, `steps`), so this file
// stays language-neutral (ADR-0035).
import { PACKS } from "../locales/index.js";

// In display order. A module belongs to the first category whose rule fits.
export const CATEGORIES = [
  { id: "get", title: "Get data", text: "Read files, web APIs, statistical offices and the data in the model", fits: (id) => id.startsWith("io.") },
  { id: "prepare", title: "Clean and prepare", text: "Types, new columns, filters, missing values, recoding, dates, text, weights",
    fits: (id) => ["data.cast", "data.compute", "data.filter", "data.missing", "data.recode", "data.text", "data.dates", "data.validate", "data.select", "data.sort", "data.distinct", "data.sample", "data.head", "data.bin", "data.rank", "data.weight", "data.window", "data.split", "stats.outliers", "data.dedupe", "data.rules", "data.event_gaps"].includes(id) },
  { id: "combine", title: "Combine and reshape", text: "Join, stack, pivot, group and summarise, SQL", fits: (id) => id.startsWith("data.") || id === "stats.aggregate" },
  { id: "harmonise", title: "Compare and harmonise sources", text: "Units, frequency, reference period, age groups, seasonal adjustment", fits: (id) => id.startsWith("harm.") },
  { id: "describe", title: "Describe and count", text: "Summary statistics, frequencies, crosstabs, survey estimates, indices",
    fits: (id) => ["stats.describe", "stats.frequencies", "stats.crosstab", "stats.survey_estimate", "stats.index", "stats.composite_index", "stats.normality", "stats.small_area", "stats.basket", "stats.explain_contribution"].includes(id) },
  { id: "test", title: "Test differences and relations", text: "t-tests, ANOVA, non-parametric tests, correlations, comparing scenarios",
    fits: (id) => ["stats.t_test", "stats.anova", "stats.nonparametric", "stats.correlation", "stats.correlation_large", "stats.scenario_compare"].includes(id) },
  { id: "regression", title: "Regression and causal effects", text: "Linear, logistic, count, panel, multilevel, quantile and IV regression; causal designs; survival",
    fits: (id) => /regression|mixed_model|causal_effect|heckman|survival|event_history|stats\.pca|stats\.explain_prediction/.test(id) },
  { id: "time", title: "Time series and forecasts", text: "Trends, seasons, forecasts, backtests, lead and lag, VAR", fits: (id) => id.startsWith("ts.") },
  { id: "ml", title: "Machine learning", text: "Train, tune, evaluate and explain models; clusters and anomalies", fits: (id) => id.startsWith("ml.") || id === "text.terms" },
  { id: "psy", title: "Tests and questionnaires", text: "Scoring, item analysis, reliability, norms, IRT, factor analysis", fits: (id) => id.startsWith("psy.") || id === "stats.reliability" },
  { id: "politics", title: "Elections and politics", text: "Seat allocation, coalitions and power, conjoint experiments, ideal points",
    fits: (id) => ["stats.seat_allocation", "stats.coalitions", "stats.conjoint", "stats.ideal_points"].includes(id) },
  { id: "simulate", title: "Simulation and optimisation", text: "System dynamics, agents, queues, Monte Carlo, sensitivity, calibration, linear programming, World3",
    fits: (id) => id.startsWith("sim.") || id.startsWith("opt.") || id.startsWith("world3.") },
  { id: "places", title: "Places and networks", text: "Locations, distances, maps and network analysis", fits: (id) => id.startsWith("geo.") || id.startsWith("net.") || id === "viz.map" },
  { id: "show", title: "Charts, reports and export", text: "Charts, tables, dashboards, reports, publishing and export", fits: (id) => id.startsWith("viz.") || id.startsWith("out.") },
  { id: "code", title: "Your own code", text: "Python written by you or by the assistant", fits: (id) => id.startsWith("code.") },
  { id: "other", title: "Other", text: "", fits: () => true },
];
export const categoryOf = (id) => CATEGORIES.find((c) => c.fits(String(id))) ?? CATEGORIES.at(-1);

const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const fragRe = (f) => new RegExp(`^(?:${norm(f).replace(/\*/g, "\\w*")})$`); // pack fragments are patterns; * ends a prefix
// {concept: [patterns]} and stop words from every pack.
const CONCEPTS = PACKS.flatMap((p) => Object.entries(p.steps?.concepts ?? {}).map(([k, fs]) => [k, fs.map(fragRe)]));
const STOP = new Set(PACKS.flatMap((p) => p.steps?.stop ?? []).map(norm));

// The search words of a query: concepts in English, other words as typed (at least three letters).
export function queryWords(q) {
  const out = [];
  for (const w of norm(q).split(/[^a-z0-9_.-]+/).filter(Boolean)) {
    if (STOP.has(w)) continue;
    const hit = CONCEPTS.filter(([, rs]) => rs.some((r) => r.test(w))).map(([k]) => k);
    if (hit.length) out.push(...hit.flatMap((k) => k.split(" ")));
    else if (w.length >= 3) out.push(w);
  }
  return [...new Set(out)];
}
const stem = (w) => (w.length > 5 ? w.slice(0, Math.max(4, w.length - 3)) : w);

// Modules ranked for a query; [] for an empty query. Each: {def, score, category}.
export function searchSteps(defs, q, { limit = 50 } = {}) {
  const words = queryWords(q);
  if (!words.length) return [];
  const out = [];
  for (const d of defs) {
    const cat = categoryOf(d.id);
    const fields = [[norm(d.title), 5], [norm((d.aliases ?? []).join(" ")), 4], [norm(d.id).replace(/[._]/g, " "), 4], [norm(`${cat.title} ${cat.text}`), 2], [norm(`${d.summary ?? ""} ${d.description}`), 1]];
    let score = 0, all = true;
    for (const w of words) {
      const s = stem(w);
      const re = new RegExp(`(^|[^a-z0-9])${s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")}`);
      const got = fields.reduce((a, [f, wt]) => a + (re.test(f) ? wt : 0), 0);
      if (!got) all = false;
      score += got;
    }
    if (score) out.push({ def: d, score: score + (all ? 3 * words.length : 0), category: cat });
  }
  return out.sort((a, b) => b.score - a.score || String(a.def.title).localeCompare(String(b.def.title))).slice(0, limit);
}

// The catalogue in categories: [{category, defs}] in display order, empty categories left out.
export function grouped(defs) {
  const by = new Map(CATEGORIES.map((c) => [c.id, []]));
  for (const d of defs) by.get(categoryOf(d.id).id).push(d);
  return CATEGORIES.map((c) => ({ category: c, defs: by.get(c.id).sort((a, b) => String(a.title || a.id).localeCompare(String(b.title || b.id))) })).filter((g) => g.defs.length);
}
