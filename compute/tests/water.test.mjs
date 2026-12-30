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
// The water of the 3D water block (ADR-0047): node --test app/compute/tests/water.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulation } from "../water-logic.js";
import * as W from "../../workspace/water.js";
import { triangles, houseShape } from "../../workspace/water-view.js";
import { addStoryBlock, editStoryBlock, calcRefusal, checkStory } from "../../workspace/story.js";

const wasm = (file) => new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL(`../${file}`, import.meta.url)))).exports;
const BUILDS = ["water.wasm", "water-plain.wasm"].filter((f) => WebAssembly.validate(readFileSync(new URL(`../${f}`, import.meta.url))));
const grid = (file, nx, ny, dx) => { const e = wasm(file), n = e.init(nx, ny, dx), f = (k) => new Float32Array(e.memory.buffer, e.ptr(k), n); return { e, n, Z: f(0), H: f(1), U: f(2), V: f(3), N: f(4) }; };
const sum = (a) => a.reduce((x, y) => x + y, 0);
export const example = async (name) => { const model = JSON.parse(readFileSync(new URL(`../../../models/advanced/${name}.qs`, import.meta.url), "utf8")), land = model.data.landscape.landscape; return { model, land, layers: await W.unpackLayers(land.layers), settings: Object.fromEntries(model.data.settings.embedded.rows) }; };
export async function film({ land, layers, settings }, frames = land.frames, file = BUILDS[0]) {
  const sim = simulation({ ...land, layers }, settings, wasm(file)), n = land.nx * land.ny, deepest = new Uint16Array(2 * n), first = new Uint16Array(n), series = [];
  let start = null, picture = null;
  for (let k = 0; k <= frames; k++) { while (!sim.tick(k)); picture = sim.picture(k); start ??= picture.water; series.push(W.measure(land, layers, picture, k, start, deepest, first)); }
  return { series, picture, deepest, first };
}

test("a dam break is as deep as the exact answer, and no water is lost", () => {
  for (const file of BUILDS) {
    const L = 1000, m = grid(file, L, 6, 1), c = Math.sqrt(9.81 * 5), t = 30;
    for (let i = 0; i < m.n; i++) m.H[i] = i % L < 500 ? 5 : 0;
    const before = sum(m.H);
    m.e.run(t, 1e6);
    let off = 0;
    for (let p = 0; p < L; p++) { const x = p + 0.5 - 500; off += Math.abs(m.H[p + 3 * L] - (x < -c * t ? 5 : x > 2 * c * t ? 0 : (2 * c - x / t) ** 2 / (9 * 9.81))); }
    assert.ok(off / L < 0.02, `${file}: ${off / L} m off`);
    assert.ok(Math.abs(sum(m.H) / before - 1) < 1e-5);
  }
});
test("a lake over an uneven bed stays still", () => {
  const m = grid(BUILDS[0], 80, 60, 10);
  for (let i = 0; i < m.n; i++) { m.Z[i] = ((i * 7919) % 300) / 100; m.H[i] = Math.max(0, 2 - m.Z[i]); m.N[i] = 0.03; }
  m.e.run(3600, 1e6);
  assert.ok(Math.max(...m.U.map(Math.abs), ...m.V.map(Math.abs)) < 1e-3);
});
test("Majuro: a higher sea floods more land, a wall helps, and both builds agree", async () => {
  const x = await example("sea-level-majuro"), land = async (s, file) => (await film({ ...x, settings: { ...x.settings, tide: 1.1, surge: 0.5, ...s } }, 50, file)).series.at(-1).area; // the first two and a half hours
  const now = await land({ sea_level_rise: 0.5 }), later = await land({ sea_level_rise: 1.5 }), walled = await land({ sea_level_rise: 1.5, sea_wall: 4 });
  assert.ok(later > now + 0.2 && walled < later, `${now}, ${later}, ${walled} km²`);
  if (BUILDS[1]) assert.ok(Math.abs((await land({ sea_level_rise: 1.5 }, BUILDS[1])) - later) < 0.02 * later);
});
test("the examples have a sound landscape, and start with the right water", async () => {
  for (const name of ["sea-level-majuro", "dike-breach-rotterdam", "flash-flood-geul"]) {
    const x = await example(name), b = x.model.notebook.story.find((s) => s.type === "water");
    assert.equal(W.waterBlockProblem(b, x.model), ""); assert.deepEqual(checkStory(x.model), []); assert.equal(calcRefusal(x.model), null);
    assert.equal(W.layersProblem(x.land, x.layers), "");
    assert.ok(W.placesOf(x.model.data.landscape).every((p) => p.x < x.land.nx && p.y < x.land.ny));
    for (const p of b.presets) for (const [k, v] of Object.entries(p.values)) { const s = x.model.notebook.sliders.find((y) => y.id === k); assert.ok(s && v >= s.min && v <= s.max, `${p.label}: ${k}`); }
    const { series, picture } = await film(x, 2);
    assert.equal(series[0].area, 0);
    if (x.land.kind === "valley") { assert.ok(Math.abs(series[2].flow - 3.3) < 3, `about the normal flow, not ${series[2].flow}`); const c = x.land.close_up, l = await W.unpackLayers(c.layers); assert.equal(W.layersProblem(c, l), ""); assert.ok(houseShape(l.houses).length > 1000); }
    assert.ok(picture.water.some((v) => v > 0));
    const facts = W.waterFacts({ land: x.land, layers: x.layers, settings: x.settings, series, at: 1, close: null, mode: 0, playing: false, title: "x" });
    assert.ok(facts.calculated.includes("still") && facts.notice.includes("educational") && JSON.stringify(facts).length < 4000);
  }
});
test("a landscape or a block that is wrong is named", async () => {
  const { model } = await example("sea-level-majuro"), b = model.notebook.story.find((s) => s.type === "water"), change = (f) => { const m = structuredClone(model); f(m.data.landscape.landscape); return W.waterBlockProblem(b, m); };
  assert.match(change((l) => { l.nx = 0; }), /without nx/); assert.match(change((l) => { l.kind = "lava"; }), /kind “lava”/); assert.match(change((l) => { delete l.layers.mask; }), /without the layer 'mask'/);
  assert.match(change((l) => { l.kind = "breach"; l.layers.river = "x"; }), /rules\.gap/);
  assert.match(W.waterBlockProblem({ ...b, step: "settings" }, model), /no step of the type Water over land/); assert.match(W.waterBlockProblem({ ...b, landscape: "nowhere" }, model), /not in the model/);
  assert.match(W.layersProblem({ nx: 3, ny: 3 }, { ground: new Float32Array(8) }), /8 squares, not 9/);
  assert.throws(() => addStoryBlock(model, { type: "water" }), /has a water film already/);
  const n = model.notebook.story.indexOf(b) + 1;
  assert.deepEqual(editStoryBlock(model, n, { presets: "High: tide=1.1, surge=0.5\nLow: tide=0.2" }).presets, [{ label: "High", values: { tide: 1.1, surge: 0.5 } }, { label: "Low", values: { tide: 0.2 } }]);
  assert.throws(() => W.asPresets("High: tide"), /write a preset as/); assert.equal(W.presetLines(model.notebook.story[n - 1].presets), "High: tide=1.1, surge=0.5\nLow: tide=0.2");
  model.notebook.story.splice(n - 1, 1);
  assert.equal(addStoryBlock(model, { type: "water" }).landscape, "landscape");
});
test("roofs are filled, also with a corner that goes in", () => {
  const L = [[0, 0], [4, 0], [4, 4], [2, 4], [2, 2], [0, 2]], t = triangles(L); let area = 0;
  for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [L[t[i]], L[t[i + 1]], L[t[i + 2]]]; area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }
  assert.equal(area, 12);
});
