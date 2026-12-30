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
// The step types the app knows: their definition files (steps/<name>/step.json), read at the
// start. A busy or slow server can refuse one of the many requests, so every file is tried a
// few times with a short pause; a file that still fails is named, never left out in silence.
// Pure functions, tested in tests/step-types.test.mjs.

const PAUSES = [300, 900, 1800]; // ms between the tries
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function retrying(fn, pauses = PAUSES) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) { if (i >= pauses.length) throw e; }
    await wait(pauses[i]);
  }
}

// The name of a step type: its folder, steps/viz_chart/step.json is viz_chart.
export const nameOfFile = (file) => file.split("/").at(-2);
// The id of the step type in a file, for a file that could not be read: viz_chart is viz.chart; the explain and World3 files are named without their group.
export function typeOfFile(file) {
  const name = nameOfFile(file);
  if (name === "world3_model") return "sim.world3";
  return /^(des|sd|world3)_/.test(name) ? `sim.${name}` : name.replace("_", ".");
}

// files: the definition files; get(file) -> its JSON; have: Map file -> definition, what an
// earlier try loaded. Gives { byFile: Map file -> definition, in the order of files,
// failed: [{ id, file, error }] }.
export async function loadStepTypes(files, get, have = new Map(), pauses = PAUSES) {
  const failed = [];
  const defs = await Promise.all(files.map((f) => have.get(f) ?? retrying(() => get(f), pauses).catch((e) => { failed.push({ id: typeOfFile(f), file: f, error: e.message }); return null; })));
  return { byFile: new Map(files.map((f, i) => [f, defs[i]]).filter(([, d]) => d)), failed };
}

export const ALL_TYPES = "*"; // the list of definition files itself did not load

export function notLoadedText(failed) {
  if (failed[0].id === ALL_TYPES) return `The step types could not be loaded (${failed[0].error}). No step can run until they are loaded.`;
  const n = failed.length, ids = failed.slice(0, 8).map((f) => f.id).join(", ") + (n > 8 ? ` and ${n - 8} more` : "");
  return `${n === 1 ? "This step type" : `${n} step types`} could not be loaded: ${ids} (${failed[0].error}). Steps of ${n === 1 ? "this type" : "these types"} cannot run until ${n === 1 ? "it is" : "they are"} loaded.`;
}
