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
// Tests of tour-edit.js: steps that explain, show a page, ask or run, added,
// changed, moved and removed; what model-file.js accepts.
import assert from "node:assert/strict";
import { addTourStep, editTourStep, deleteTourStep, moveTourStep, TOUR_PAGES, aboutOf, objectOf } from "../tour-edit.js";
import { checkModel } from "../model-file.js";

const m = { qs_model: "1.0", id: "t", title: "Epidemic", version: 1, data: {}, pipeline: { id: "p", steps: [] }, analyses: [{ id: "a", pipeline: { steps: [] } }], notebook: { cells: [] } };

// A model without a tour gets one; the first step only explains.
let r = addTourStep(m, { title: "Welcome", text: "What this model is about." });
assert.equal(r.n, 1);
assert.equal(m.notebook.tour.title, "Epidemic: a tour");
assert.equal(m.notebook.tour.steps[0].action, undefined);
// A goto step, after step 1; the # is optional.
r = addTourStep(m, { after: 1, title: "Equations are data", action: "goto", goto: "pipeline" });
assert.deepEqual([r.n, m.notebook.tour.steps[1].goto, m.notebook.tour.steps[1].action], [2, "#pipeline", "goto"]);
assert.throws(() => addTourStep(m, { title: "x", action: "goto", goto: "#nowhere" }), /goto is a page/);
assert.throws(() => addTourStep(m, { title: "x", action: "ask" }), /needs the question/);
assert.throws(() => addTourStep(m, { title: "" }), /needs a title/);
assert.throws(() => addTourStep(m, { title: "x", after: 9 }), /after is a step number/);
// An ask step at the start, a run step at the end.
addTourStep(m, { after: 0, title: "Ask", action: "ask", ask: "What does this model do?" });
addTourStep(m, { title: "Run it", action: "run" });
assert.deepEqual(m.notebook.tour.steps.map((s) => s.action ?? "text"), ["ask", "text", "goto", "run"]);
// Change: goto becomes text (goto removed), text becomes ask.
editTourStep(m, 3, { action: "text" });
assert.equal(m.notebook.tour.steps[2].goto, undefined);
editTourStep(m, 2, { action: "ask", ask: "Why?", title: "Why" });
assert.deepEqual([m.notebook.tour.steps[1].action, m.notebook.tour.steps[1].ask, m.notebook.tour.steps[1].title], ["ask", "Why?", "Why"]);
editTourStep(m, 2, { goto: "#scenarios" }); // a page alone makes it a goto step
assert.deepEqual([m.notebook.tour.steps[1].action, m.notebook.tour.steps[1].goto, m.notebook.tour.steps[1].ask], ["goto", "#scenarios", undefined]);
assert.throws(() => editTourStep(m, 7, { title: "x" }), /no tour step 7/);
// What a question is about: the model unless chosen.
assert.deepEqual(m.notebook.tour.steps[0].object, { type: "model" });
r = editTourStep(m, 1, { about: "chart:infected" });
assert.deepEqual([m.notebook.tour.steps[0].object, r.about], [{ type: "chart", variable: "infected" }, "chart:infected"]);
assert.deepEqual(objectOf("step:sim"), { type: "step", id: "sim" });
assert.equal(aboutOf({ type: "dominance" }), "dominance");
assert.throws(() => objectOf("somewhere"), /about is model/);
// Move and delete.
moveTourStep(m, 4, 1);
assert.equal(m.notebook.tour.steps[0].title, "Run it");
assert.equal(deleteTourStep(m, 1).steps, 3);
assert.deepEqual(checkModel(m).filter((e) => /tour/.test(e)), []);
for (let i = 3; i >= 1; i--) deleteTourStep(m, 1);
assert.equal(m.notebook.tour, undefined); // the last step gone: no tour
assert.ok(TOUR_PAGES.every((p) => /^#[a-z]+$/.test(p)));
console.log("tour-edit: text, goto, ask and run steps added, changed, moved and removed; the model file stays valid");
