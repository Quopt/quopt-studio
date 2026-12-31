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
// node app/workspace/tests/branch.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCopyRequest, countryOf, branchesFor, downstream, copyBranch, planCopy } from "../branch.js";

// The request, in English and Dutch.
for (const [q, to, from] of [
  ["Add germany graphs the same way as the netherlands", "germany", "netherlands"],
  ["add Germany charts as for the Netherlands", "Germany", "Netherlands"],
  ["make the same charts for France as for the Netherlands.", "France", "Netherlands"],
  ["do the same for Spain as for NLD", "Spain", "NLD"],
  ["voeg grafieken voor Duitsland toe zoals voor Nederland", "Duitsland", "Nederland"],
  ["doe hetzelfde voor Italië als voor Nederland", "Italië", "Nederland"],
]) assert.deepEqual(parseCopyRequest(q), { to, from }, q);
for (const q of ["add a chart", "export to excel", "add germany graphs the same way as germany", "what is the unemployment rate in germany?"]) assert.equal(parseCopyRequest(q), null, q);
// The same form without two countries is another request (owner, 2026-12-27).
for (const q of ["voeg een tabel toe die net zo breed is als de grafiek", "voeg een kolom omzet toe als prijs keer aantal", "add a column ratio as mass divided by length", "show the residuals as a histogram", "make this chart as wide as the table", "toon de resultaten als tabel", "voeg een stap toe die de rijen sorteert zoals in de tabel van Nederland"]) assert.equal(parseCopyRequest(q), null, q);
assert.deepEqual(countryOf("the Netherlands"), { code: "NLD", name: "Netherlands" });
assert.deepEqual(countryOf("Duitsland"), { code: "DEU", name: "Germany" });
assert.deepEqual(countryOf("de"), { code: "DEU", name: "Germany" });
assert.deepEqual(countryOf("EL"), { code: "GRC", name: "Greece" });
assert.equal(countryOf("Atlantis"), null);

// The unemployment model: the Netherlands branch is the filter `nl` and the chart after it.
const m = JSON.parse(readFileSync(new URL("../../../test/fixtures/plain/unemployment_sdmx.qs", import.meta.url), "utf8"));
const p = m.pipeline;
assert.deepEqual(branchesFor(p, "NLD"), [{ step: "nl", index: 0, column: "ref_area" }]);
assert.deepEqual(downstream(p, "nl").map((s) => s.id), ["nl", "chart"]);
const plan = planCopy(p, "Add germany graphs the same way as the netherlands", ["NLD", "DEU", "FRA"]);
assert.equal(plan.ok, true);
const { steps, ids } = copyBranch(p, plan.branch.step, plan.from, plan.to);
assert.deepEqual(ids, { nl: "nl_deu", chart: "chart_deu" });
assert.deepEqual(steps[0].params.where, [{ column: "ref_area", op: "==", value: "DEU" }]);
assert.deepEqual(steps[0].inputs, p.steps.find((s) => s.id === "nl").inputs, "the copy reads from the same place");
assert.deepEqual(steps[1].inputs, { data: "nl_deu.data", labels: "titles.data" }, "the chart reads the copy; the labels stay shared");
assert.equal(steps[1].params.title, "Germany: unemployment rate by source");
assert.deepEqual(steps[1].params.primary, p.steps.find((s) => s.id === "chart").params.primary);
assert.equal(p.steps.find((s) => s.id === "nl").params.where[0].value, "NLD", "the original is not changed");
// Reasons instead of a wrong change.
assert.match(planCopy(p, "add Atlantis graphs the same way as the Netherlands").text, /could not tell which country “Atlantis”/);
assert.match(planCopy(p, "add Germany graphs the same way as France").text, /No step in the pipeline selects France/);
assert.match(planCopy(p, "add Japan graphs the same way as the Netherlands", ["NLD", "DEU"]).text, /Japan \(JPN\) is not in the data/);
const twice = { ...p, steps: [...p.steps, ...steps] };
assert.match(planCopy(twice, "add Germany graphs the same way as the Netherlands").text, /already has a step that selects Germany/);
console.log("branch tests passed");
