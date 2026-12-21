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
// Run page plan (ROADMAP 7d): the stops a step-by-step run passes.
// Pure functions, tested in tests/run-plan.test.mjs.
//
// A stop runs the pipeline up to and including one step. A simulation step
// with a time window (World3) gets one stop per checkpoint year, so a run can
// be followed and paused in time; the last stop is the full window.

export const CHECKPOINT_EVERY = 25;

export function planStops(steps, findDef, every = CHECKPOINT_EVERY) {
  const stops = [];
  steps.forEach((s, i) => {
    const def = findDef(s.module, s.version);
    const props = def?.params?.properties ?? {};
    const isSim = def?.kind === "simulation" && "year_min" in props && "year_max" in props;
    if (!isSim) { stops.push({ key: s.id, index: i, step: s.id }); return; }
    const y0 = Number(s.params?.year_min ?? props.year_min.default);
    const y1 = Number(s.params?.year_max ?? props.year_max.default);
    const years = [];
    for (let y = Math.ceil((y0 + 1e-9) / every) * every; y < y1; y += every) if (y > y0) years.push(y);
    years.push(y1);
    for (const y of years) stops.push({ key: `${s.id}@${y}`, index: i, step: s.id, year: y, from: y0, to: y1 });
  });
  return stops;
}

// The workflow for one stop: the steps up to the stop's step; a simulation
// stop ends at its year. The model's own pipeline is never changed.
export function stopWorkflow(wf, stop) {
  const out = JSON.parse(JSON.stringify({ ...wf, steps: wf.steps.slice(0, stop.index + 1) }));
  if (stop.year !== undefined) {
    const s = out.steps[stop.index];
    s.params = { ...(s.params ?? {}), year_max: stop.year };
  }
  out.id = `${wf.id ?? "run"}-to-${stop.key}`;
  return out;
}

// Main-thread frame gaps (Nerd view): the longest gap in the last second.
export function maxGap(times, now, windowMs = 1000) {
  let max = 0;
  for (let i = 1; i < times.length; i += 1) if (times[i] >= now - windowMs) max = Math.max(max, times[i] - times[i - 1]);
  return max;
}
