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
// What drives the water in the 3D water block (ADR-0047): tide, surge, waves and wind on a coast, a
// gap in a dike, rain on a valley. Per kind of landscape: setup() prepares the grid from the settings,
// force(t) sets the water levels, the wind and the rain at second t. The step sim.water_over_land
// (sim_water_over_land.py) gives the same figures per moment as a table; a test compares the two.
// The water itself is calculated by water.c. Pure (no DOM), used by water-worker.js and the tests.

const HOUR = 3600, TIDE = 12.42, HIGH = 6; // high water after 6 hours
const highTide = (p, h) => p.tide * Math.cos((2 * Math.PI * (h - HIGH)) / TIDE);

export const LOGIC = {
  coast: {
    tick: 4,
    setup({ L, Z, N, n }, p) {
      for (let i = 0; i < n; i++) { N[i] = L.mask[i] ? 0.03 : 0.045; if (L.shore?.[i]) Z[i] += p.sea_wall; } // the wall raises the shore above the ground
    },
    level: (p, t) => p.sea_level_rise + p.surge + highTide(p, t / HOUR),
    // The highest water level of the waves on the shore: 0.33 x breaking height - 0.14 m, measured at Majuro
    // (Merrifield and others, 2014). About half is steady; the rest comes in slow swings, here three sine waves.
    push: (p) => Math.max(0, 0.33 * p.waves - 0.14),
    force({ e }, p, t) {
      const level = this.level(p, t), run = Math.min(1, t / (2 * HOUR)) * this.push(p), w = 2 * Math.PI * t;
      const swing = Math.sin(w / 173) + 0.7 * Math.sin(w / 118 + 1) + 0.5 * Math.sin(w / 241 + 2);
      e.level(1, level + run * (0.52 + 0.248 * swing)); e.level(2, level + run * 0.09 * Math.sin(w / 140)); e.forcing(0, 0, 0); // 1: the open sea, 2: behind the reef
    },
  },
  breach: {
    tick: 60,
    setup(m, p) {
      const { L, R, Z, N, n } = m;
      N.fill(0.05, 0, n);
      for (const i of L.river) N[i] = 0.025;
      m.gap = R.gap.slice(0, Math.max(1, Math.round(p.gap_width / R.cell_m))); // columns of cells through the dike, from the middle outwards
      m.crest = new Map(m.gap.flat().map((i) => [i, Z[i]]));
    },
    level(p, t) { const h = t / HOUR, x = (h - HIGH) / (18 + p.wind * 0.3); return 0.35 + highTide(p, h) + p.sea_level_rise + 0.0033 * p.wind ** 2 * (Math.abs(x) < 1 ? Math.cos((Math.PI * x) / 2) ** 2 : 0); },
    // The gap grows as in the formula of Verheij and Van der Knaap for clay dikes: fast, then slower, full width
    // after 12 hours. It is closed in one hour, after the chosen number of hours.
    open: (p, h) => (h < 0 ? 0 : Math.min(1, 0.15 + (0.85 * Math.log10(1 + 0.785 * Math.min(h, p.closed_after))) / Math.log10(1 + 0.785 * 12))),
    shut: (p, h) => (h < p.closed_after ? 1 : Math.max(0, 1 - (h - p.closed_after))),
    force(m, p, t) {
      const { e, R, Z } = m, h = t / HOUR - HIGH, wind = p.wind * Math.max(0.25, Math.cos(Math.min(1.3, Math.abs(h) / 30))), drag = (1.25 * 0.0025 * wind * wind) / 1000;
      e.level(1, this.level(p, t)); e.forcing(0, drag * 0.707, drag * 0.707); // wind from the north-west
      const wide = (this.open(p, h) * p.gap_width) / R.cell_m, deep = Math.min(1, Math.max(0, h) / 0.5 + 0.3) * this.shut(p, h);
      m.gap.forEach((column, k) => { const o = Math.min(1, Math.max(0, wide - k)) * deep; for (const i of column) { const top = m.crest.get(i); Z[i] = top + (Math.min(top, R.sill) - top) * o; } });
    },
  },
  valley: {
    tick: 300,
    setup(m, p) {
      const { L, R, H, N, S, F, RF, n, nx, dx } = m;
      m.streams = [];
      for (let i = 0; i < n; i++) {
        const out = L.mask[i], upper = Math.floor(i / nx) >= R.border;
        N[i] = p.roughness; RF[i] = out ? 0 : upper ? 1.12 : 0.934; // more rain on the upper part
        S[i] = out ? 0 : ((p.soil_room / 1000) * (upper ? R.room_upper : R.room_lower) * L.soil_room[i]) / 125; F[i] = p.soaking / 1000 / HOUR;
        if (L.start_depth[i] && !out) { m.streams.push(i); H[i] = (L.start_depth[i] / 1000) * (p.roughness / 0.08) ** 0.6; }
      }
      m.spring = (R.base_flow * this.tick) / m.streams.length / (dx * dx); // the normal flow comes up in every stream cell
    },
    // Rain over its duration, as in July 2021: 45% in the first half, 55% in the second, most of it in one long burst.
    shape: (x) => (x < 0.45 ? 0.95 : x < 0.5 ? 0.5 : x < 0.85 ? 1.39 : 0.4),
    rain(p, h) { return h < p.duration ? (p.rain / p.duration) * this.shape(h / p.duration) : 0; }, // mm per hour
    force(m, p, t) {
      for (const i of m.streams) m.H[i] += m.spring;
      m.e.level(1, m.R.outlet); m.e.level(7, -9999); m.e.forcing(this.rain(p, t / HOUR) / 1000 / HOUR, 0, 0);
    },
  },
};

// Calculates a landscape step by step: next(k) goes to picture k and gives its water, the flow through the gauge
// and the level outside. land: {kind, nx, ny, cell_m, hours, frames, layers, rules}; wasm: the exports of water.c.
export function simulation(land, p, wasm) {
  const { nx, ny, cell_m: dx, layers: L, rules: R = {} } = land, n = wasm.init(nx, ny, dx), b = wasm.memory.buffer, f = (k) => new Float32Array(b, wasm.ptr(k), n), rule = LOGIC[land.kind];
  const m = { e: wasm, L, R, n, nx, dx, Z: f(0), H: f(1), U: f(2), V: f(3), N: f(4), S: f(5), F: f(6), RF: f(10) }, edge = new Uint8Array(b, wasm.ptr(9), n);
  for (let i = 0; i < n; i++) { m.Z[i] = L.ground[i]; edge[i] = L.mask[i]; }
  rule.setup(m, p); rule.force(m, p, 0);
  if (L.river) { const level = rule.level(p, 0); for (const i of L.river) m.H[i] = Math.max(0, level - m.Z[i]); }
  if (R.gauge) wasm.gauge(...R.gauge);
  const dt = (land.hours * HOUR) / land.frames;
  let t = 0, through = 0;
  return {
    // One tick of the calculation; true when picture k is reached.
    tick(k) { const end = k * dt; if (t >= end - 1e-6) return true; const to = Math.min(end, t + rule.tick); rule.force(m, p, t); wasm.run(to, 1e6); t = to; return t >= end - 1e-6; },
    picture(k) {
      wasm.stats();
      const water = new Uint16Array(n * 2); // per cell: depth in cm, speed in cm/s
      for (let i = 0; i < n; i++) { water[2 * i] = Math.min(65535, m.H[i] * 100 + 0.5); water[2 * i + 1] = Math.min(65535, Math.hypot(m.U[i], m.V[i]) * 100); }
      let flow = null;
      if (R.gauge) { const total = wasm.passed(0); flow = k ? (-(total - through) * dx) / dt : R.base_flow; through = total; }
      return { water, flow, level: rule.level ? rule.level(p, t) : null, rained: wasm.stat(1), soaked: wasm.stat(2) };
    },
  };
}
