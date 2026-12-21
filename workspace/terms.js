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
// Clickable terms in answers (ROADMAP A11, 7s): key terms become buttons that
// open their explanation from the step pages (7r) in a popup, without a new
// notebook cell. The words per language are in the phrase packs (terms);
// here only where each term is explained: a module's page (by module id) and a section.

export const TERM_PAGES = {
  stock: ["sim.system_dynamics", /^stocks and flows/i],
  flow: ["sim.system_dynamics", /^stocks and flows/i],
  feedback_loop: ["sim.system_dynamics", /^feedback$/i],
  reinforcing_loop: ["sim.system_dynamics", /^feedback$/i],
  balancing_loop: ["sim.system_dynamics", /^feedback$/i],
  delay: ["sim.system_dynamics", /^delays/i],
  lookup_table: ["sim.system_dynamics", /^lookup tables/i],
  loop_dominance: ["sim.system_dynamics", /^loop dominance/i],
  turning_point: ["world3.explain", /turning point/i],
  mean: ["stats.describe", /^the mean/i],
  standard_deviation: ["stats.describe", /^the standard deviation/i],
  median: ["stats.aggregate", /^mean versus median/i],
  weighted_mean: ["stats.aggregate", /^weighted means/i],
  ecological_fallacy: ["stats.aggregate", /ecological fallacy/i],
  simpsons_paradox: ["stats.crosstab", /simpson/i],
  valid_percent: ["stats.frequencies", /valid percent/i],
  cumulative_percent: ["stats.frequencies", /^cumulative percent/i],
  missing_value: ["data.filter", /^missing values/i],
  join: ["data.join", /^the kinds of join/i],
  key: ["data.join", /^the key$/i],
  long_format: ["data.pivot", /^long versus wide/i],
  utilisation: ["sim.discrete_event", /^utilisation/i],
  warm_up: ["sim.discrete_event", /^warm-up/i],
  sdmx: ["io.sdmx_source", /^what sdmx is/i],
  dataflow: ["io.sdmx_source", /^dataflows/i],
  definition_difference: ["io.sdmx_source", /^same word, different number/i],
  small_multiples: ["viz.chart", /small multiples/i],
  random_sample: ["data.sample", /^random sampling/i],
};
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Matchers from the phrase packs: {id: [phrase, ...]} per pack, longest first.
export function termMatcher(packs) {
  const pairs = [];
  for (const p of packs) for (const [id, words] of Object.entries(p?.terms ?? {})) if (TERM_PAGES[id]) for (const w of words) pairs.push([w.toLowerCase(), id]);
  pairs.sort((a, b) => b[0].length - a[0].length);
  const byWord = new Map(pairs);
  const re = pairs.length ? new RegExp(`(?<![\\p{L}\\p{N}&#;])(${pairs.map(([w]) => escRe(w)).join("|")})(?![\\p{L}\\p{N}])`, "giu") : null;
  return { re, idOf: (w) => byWord.get(w.toLowerCase()) };
}
// Wrap the first use of each term in escaped text with a button; `used` spans the whole answer.
export function linkTerms(escaped, matcher, used = new Set()) {
  if (!matcher?.re || !escaped) return escaped;
  return escaped.replace(matcher.re, (w) => {
    const id = matcher.idOf(w);
    if (!id || used.has(id)) return w;
    used.add(id);
    return `<button type="button" class="term" data-term="${id}" aria-haspopup="dialog" title="What is this? Opens the explanation">${w}</button>`;
  });
}
// The explanation of a term: {id, module, section, text} from the pages (id -> markdown); mdSections from markdown.js.
export function termExplanation(id, pages, mdSections) {
  const where = TERM_PAGES[id];
  if (!where) return null;
  const md = pages[where[0]];
  const sec = md ? mdSections(md).find((s) => where[1].test(s.title)) : null;
  if (!sec) return { id, module: where[0], section: null, text: "" };
  return { id, module: where[0], section: sec.title, text: sec.text };
}
