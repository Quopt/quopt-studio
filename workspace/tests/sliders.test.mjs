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
// The sliders of the notebook (ADR-0040): what they are bound to, choices, keeping and editing.
//   node app/workspace/tests/sliders.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { slidersOf, checkSliders, snap, moved, withChoices, shown, keepChoices, addSlider, editSlider, deleteSlider, targets, startOf, noteAt, said } from "../sliders.js";
import { parseModel, checkModel, serializeModel, scenarioModel } from "../model-file.js";
import { fillText, parseRef } from "../story.js";

const model = () => ({ qs_model: "1.0", id: "m", title: "M", data: { knobs: { title: "Knobs", embedded: { columns: ["name", "value"], rows: [["a", 0], ["b", 10], ["c", "x"]] } }, live: { source: "https://example.org/x.csv" } },
  pipeline: { id: "p", steps: [{ id: "sum", module: "data.compute", version: "1.0.0", params: { name: "y", expr: "1", k: 2 } }] }, notebook: {} });
const cell = (a) => ({ data: "knobs", row: { name: a }, column: "value" });

// ---- made, checked, left out
let m = model();
assert.deepEqual(addSlider(m, { label: "First knob", cell: cell("a"), min: "-2", max: 4, step: 0.5, unit: "hours" }), { slider: "first_knob", sliders: 1 });
addSlider(m, { id: "k", label: "K", param: { step: "sum", name: "k" }, min: 0, max: 10, step: 1 });
assert.deepEqual(slidersOf(m).map((s) => s.start), [0, 2]);
for (const [p, why] of [[{ label: "x", cell: cell("c"), min: 0, max: 1, step: 1 }, /not one number/], [{ label: "x", cell: cell("b"), min: 0, max: 1, step: 1 }, /the model has 10/], [{ label: "x", cell: { ...cell("a"), data: "live" }, min: 0, max: 1, step: 1 }, /not one number/],
  [{ label: "x", cell: { data: "knobs", row: {}, column: "value" }, min: 0, max: 1, step: 1 }, /not one number/], [{ label: "x", param: { step: "sum", name: "expr" }, min: 0, max: 1, step: 1 }, /not a number/], [{ label: "x", cell: cell("a"), min: 1, max: 0, step: 1 }, /min below max/],
  [{ label: "x", cell: cell("a"), param: { step: "sum", name: "k" }, min: 0, max: 1, step: 1 }, /either/], [{ label: "x", cell: cell("a"), min: 0, max: 1, step: 1, note: "{{a.b | eval 1}}" }, /not known/]]) assert.throws(() => addSlider(m, p), why);
m.notebook.sliders.push({ id: "k", label: "again", cell: cell("a"), min: 0, max: 1, step: 1 }, { id: "bad" });
assert.equal(checkSliders(m).length, 2); assert.equal(slidersOf(m).length, 2);
m.notebook.sliders.length = 2;
assert.deepEqual(checkSliders({ notebook: { sliders: {} } }), ["notebook.sliders must be a list; it is ignored"]);
assert.deepEqual(checkSliders({}), []); assert.deepEqual(slidersOf({}), []);

// ---- values
const [a, k] = slidersOf(m);
assert.equal(snap(a, 1.3), 1.5); assert.equal(snap(a, 99), 4); assert.equal(snap(a, -99), -2); assert.equal(snap(a, 0), 0);
assert.equal(snap({ min: 0, max: 1, step: 0.1, start: 0 }, 0.3), 0.3);
assert.throws(() => snap(a, "x"), /give a number/); assert.throws(() => snap(a, null), /give a number/);
assert.equal(shown(a, 1), "+1 hours"); assert.equal(shown(a, -1.5), "−1.5 hours"); assert.equal(shown({ start: 0, min: 0, step: 5, unit: "%" }, 50), "50%"); assert.equal(shown(k, 3), "3");

// ---- the texts: one that comes only with a choice, and words at the ends and the start
{ const t = model(); addSlider(t, { id: "a", label: "A", cell: cell("a"), min: -2, max: 4, step: 1, unit: "hours", note: "Now.", note_moved: "Then.", min_text: "less", start_text: "as now", max_text: "more" });
  const [s] = slidersOf(t); assert.equal(noteAt(s, 0), "Now."); assert.equal(noteAt(s, 1), "Now. Then."); assert.equal(noteAt({ start: 0 }, 1), "");
  assert.deepEqual([-2, 0, 1, 4].map((v) => said(s, v)), ["−2 hours, less", "0 hours, as now", "+1 hours", "+4 hours, more"]);
  editSlider(t, "a", { note_moved: "", max_text: "" }); assert.deepEqual([t.notebook.sliders[0].note_moved, t.notebook.sliders[0].max_text, t.notebook.sliders[0].start_text], [undefined, undefined, "as now"]);
  assert.throws(() => editSlider(t, "a", { note_moved: "{{a.b | eval 1}}" }), /not known/); t.notebook.sliders[0].start_text = 3; assert.match(checkSliders(t)[0], /start_text that is not a text/); }

// ---- a choice changes a copy, never the model
const before = JSON.stringify(m), c = withChoices(m, { first_knob: 1.5, k: 7 });
assert.equal(c.data.knobs.embedded.rows[0][1], 1.5); assert.equal(c.pipeline.steps[0].params.k, 7);
assert.equal(JSON.stringify(m), before);
assert.deepEqual(moved(m, { first_knob: 0, k: 7, gone: 1 }), { k: 7 });
assert.ok(withChoices(m, {}).data.knobs === m.data.knobs);

// ---- kept as a scenario it gives the same table as the choice
assert.throws(() => keepChoices(m, {}, "Mine"), /at its start/); assert.throws(() => keepChoices(m, { k: 7 }, "Mine"), /setting of a step/); assert.throws(() => keepChoices(m, { first_knob: 1 }, " "), /a name/);
const kept = keepChoices(m, { first_knob: 1.5 }, "My choice 1");
assert.deepEqual([kept.scenario, kept.variants], ["my_choice_1", ["my_choice_1"]]);
assert.deepEqual(scenarioModel(m, "my_choice_1").data.knobs.embedded, withChoices(m, { first_knob: 1.5 }).data.knobs.embedded);
assert.throws(() => keepChoices(m, { first_knob: 1 }, "My choice 1"), /already/);

// ---- editing
editSlider(m, "k", { label: "New", to: 1, unit: "x" }); assert.equal(m.notebook.sliders[0].label, "New");
editSlider(m, "k", { unit: "" }); assert.equal(m.notebook.sliders[0].unit, undefined);
assert.throws(() => editSlider(m, "k", { max: 1 }), /the model has 2/); assert.throws(() => editSlider(m, "zz", {}), /no slider/);
assert.ok(targets(m).some((t) => t.cell?.row.name === "b" && t.value === 10) && targets(m).some((t) => t.param?.name === "k") && !targets(m).some((t) => t.cell?.data === "live"));
deleteSlider(m, "k"); deleteSlider(m, "first_knob"); assert.equal(m.notebook.sliders, undefined);

// ---- figures with the choices
const T = (v) => ({ "r.data": { columns: ["y"], rows: [[v]] } }), ctx = { tables: (sc, mine) => T(mine ? 2 : 1) };
assert.equal(fillText("{{r.y}} {{r.y | choices}}", ctx), "1 2");
assert.throws(() => parseRef("r.y | choices | scenario a"), /do not go together/);

// ---- the example, through save and open
const text = readFileSync(new URL("../../../models/institutes/cbs-work-in-2050.qs", import.meta.url), "utf8"), work = parseModel(text).model;
assert.deepEqual(checkModel(work), []); assert.equal(slidersOf(work).length, 5);
assert.deepEqual(parseModel(serializeModel(work)).model.notebook.sliders, work.notebook.sliders);
assert.equal(startOf(work, work.notebook.sliders[0]), 0);
console.log("sliders: bindings, values, choices, keeping, editing and figures ok");
