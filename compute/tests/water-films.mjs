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
// For the tests of the water (water.test.mjs, and the full films of the regression test): an example, and its film.
import { readFileSync } from "node:fs";
import { simulation } from "../water-logic.js";
import * as W from "../../workspace/water.js";

export const wasm = (file) => new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL(`../${file}`, import.meta.url)))).exports;
export const BUILDS = ["water.wasm", "water-plain.wasm"].filter((f) => WebAssembly.validate(readFileSync(new URL(`../${f}`, import.meta.url))));
export const grid = (file, nx, ny, dx) => { const e = wasm(file), n = e.init(nx, ny, dx), f = (k) => new Float32Array(e.memory.buffer, e.ptr(k), n); return { e, n, Z: f(0), H: f(1), U: f(2), V: f(3), N: f(4) }; };
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const example = async (name) => { const model = JSON.parse(readFileSync(new URL(`../../../models/advanced/${name}.qs`, import.meta.url), "utf8")), land = model.data.landscape.landscape; return { model, land, layers: await W.unpackLayers(land.layers), settings: Object.fromEntries(model.data.settings.embedded.rows) }; };
export async function film({ land, layers, settings }, frames = land.frames, file = BUILDS[0]) {
  const sim = simulation({ ...land, layers }, settings, wasm(file)), n = land.nx * land.ny, deepest = new Uint16Array(2 * n), first = new Uint16Array(n), series = [];
  let start = null, picture = null;
  for (let k = 0; k <= frames; k++) { while (!sim.tick(k)); picture = sim.picture(k); start ??= picture.water; series.push(W.measure(land, layers, picture, k, start, deepest, first)); }
  return { series, picture, deepest, first };
}
