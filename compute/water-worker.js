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
// Worker of the 3D water block (ADR-0047): calculates one landscape with one set of settings and sends every
// picture as soon as it is there. In: {land} once, then {id, settings} per calculation; a newer one stops the
// older. Out: {id, k, water, flow, level, rained, soaked} or {id, error}.
import { simulation } from "./water-logic.js";

let land = null, newest = 0, program = null;
// The fast build uses relaxed SIMD; a browser without it gets the build with plain SIMD.
async function load() {
  let failed = "";
  for (const file of ["water.wasm", "water-plain.wasm"]) {
    const r = await fetch(new URL(file, import.meta.url));
    if (!r.ok) { failed = `HTTP ${r.status} for ${file}`; continue; }
    const bytes = await r.arrayBuffer();
    if (WebAssembly.validate(bytes)) return WebAssembly.compile(bytes);
    failed = "this browser is too old for it (no WebAssembly SIMD)";
  }
  throw new Error(failed);
}
const breathe = () => new Promise((r) => setTimeout(r));

self.onmessage = async ({ data }) => {
  if (data.land) { land = data.land; return; }
  const { id, settings } = data;
  newest = id;
  try {
    program ??= load().catch((e) => { program = null; throw e; });
    const sim = simulation(land, settings, (await WebAssembly.instantiate(await program)).exports);
    let last = performance.now();
    for (let k = 0; k <= land.frames; k++) {
      while (!sim.tick(k)) if (performance.now() - last > 60) { await breathe(); last = performance.now(); if (id !== newest) return; }
      const p = sim.picture(k);
      postMessage({ id, k, ...p }, [p.water.buffer]);
    }
  } catch (e) { postMessage({ id, error: e.message }); }
};
