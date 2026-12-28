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
// How long a run will take, before it starts (A56): from the number of rows and how fast
// each step type went on this computer before. Shown only when it is more than a minute;
// it never holds a run back. Pure; tested in tests/run-estimate.test.mjs.

export const TELL_FROM = 60; // seconds

// Seconds per million rows for a step type this computer has not run yet, in the browser.
const USUAL = 3;
const HEAVY = {
  "ml.train": 30, "ml.tune": 200, "ml.explain": 30, "ml.cluster": 20, "ml.anomaly": 25, "stats.survival": 10, "stats.ideal_points": 40, "psy.thurstonian_irt": 3000, "psy.irt": 10,
  "stats.quantile_regression": 12, "io.excel_source": 90, "io.json_source": 20, "io.odata_source": 20, "io.stat_file_source": 40, "out.export": 40, "data.event_gaps": 12, "data.dedupe": 10,
};
const LEARN_FROM = 20000; // rows: below this a step's time says little about its speed

// {seconds, steps: [{id, seconds}]}, or null when the number of rows of a source is not known.
// rowsOf(step): the rows a source gives; shares: {step id: rows out per row in} of an earlier run.
export function estimateRun(steps, rowsOf, rates = {}, shares = {}) {
  const rows = {}, out = [];
  for (const s of steps) {
    const from = [...new Set(Object.values(s.inputs ?? {}).map((r) => String(r).split(".")[0]))];
    const n = from.length ? from.reduce((a, id) => a + (rows[id] ?? 0), 0) : rowsOf(s);
    if (!from.length && !Number.isFinite(n)) return null;
    rows[s.id] = n * (from.length ? shares[s.id] ?? 1 : 1);
    out.push({ id: s.id, seconds: (n / 1e6) * (rates[s.module] ?? HEAVY[s.module] ?? USUAL) });
  }
  return { seconds: out.reduce((a, s) => a + s.seconds, 0), steps: out };
}

// The speeds with what a finished run adds: half the old figure, half the new one.
export function learnRates(rates, reportSteps) {
  const next = { ...rates };
  for (const s of reportSteps ?? []) {
    const n = Math.max(s.rows_in ?? 0, s.rows_out ?? 0);
    if (n < LEARN_FROM || !(s.seconds >= 0)) continue;
    const now = (s.seconds / n) * 1e6;
    next[s.module] = Number((s.module in rates ? (rates[s.module] + now) / 2 : now).toPrecision(3));
  }
  return next;
}

export function sharesOf(reportSteps) {
  return Object.fromEntries((reportSteps ?? []).filter((s) => s.rows_in > 0).map((s) => [s.id, s.rows_out / s.rows_in]));
}

export function durationText(seconds) {
  if (seconds < 90) return "about a minute";
  if (seconds < 5400) return `about ${Math.round(seconds / 60)} minutes`;
  const h = seconds / 3600;
  return `about ${h < 10 ? Number(h.toFixed(1)) : Math.round(h)} hours`;
}
