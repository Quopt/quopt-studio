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
// node app/workspace/tests/web-question.test.mjs — which questions ask for the internet, and which
// tools go first (owner, 2026-12-25). No language model.
import assert from "node:assert/strict";
import { webQuestion } from "../web-question.js";

const table = (columns, rows) => ({ embedded: { columns, rows } });
const penguins = { data: { penguins: table(["species", "body_mass_g", "island"], [["Adelie", 3700, "Dream"]]) }, pipeline: { steps: [{ id: "flip", title: "Flipper length" }] } };
const shop = { data: { sales: table(["channel", "orders", "price"], [["online", 12, 3], ["shop", 8, 4]]) } };
const pendulum = { data: { constants: table(["name", "value"], [["g", 9.81], ["length", 1]]), equations: table(["name", "equation"], [["angular_velocity", "x"]]) } };

const first = (q, m = penguins) => webQuestion(q, m)?.tools[0] ?? null;
for (const [q, tool] of [
  ["Search the internet for photosynthesis", "search_reference"], ["What does Wikipedia say about the Gini coefficient?", "search_reference"],
  ["look up on the web what a standard deviation is", "search_reference"], ["What can you find online about the bicycle?", "search_reference"],
  ["What can you find about gravity?", "search_reference"], ["search the web for Florence Nightingale", "search_reference"],
  ["Look up on Wikidata: the population of Iceland", "check_fact"], ["Look up the definition of unemployment rate at Eurostat", "look_up_term"],
  ["Does the publication with doi 10.1038/171737a0 exist?", "check_paper"], ["Is https://doi.org/10.1038/171737a0 a real paper?", "check_paper"],
  ["Find a scientific article about sleep and memory", "check_paper"],
  ["Zoek op internet naar de waterkringloop", "search_reference"], ["Wat kun je vinden over zwaartekracht?", "search_reference"], ["Wat zegt Wikipedia over Rembrandt?", "search_reference"],
  ["Vind een wetenschappelijk artikel over slaap", "check_paper"], ["Zoek de betekenis van inflatie op bij Eurostat", "look_up_term"], ["Zoek op wat fotosynthese is", "search_reference"],
]) assert.equal(first(q), tool, q);
assert.equal(first("What can you find about gravity?", pendulum), "search_reference");
assert.ok(webQuestion("Search the internet for photosynthesis", penguins).sure && !webQuestion("What can you find about gravity?", penguins).sure);

// About the model, its data or a statistics office: the internet is not asked.
for (const [q, m] of [
  ["What can you find about the species?", penguins], ["What can you find about the data?", penguins], ["Look up the length", pendulum], ["Find the step flip", penguins],
  ["How many orders were online?", shop], ["Find how many orders came in online", shop], ["Find the price of the online orders", shop], ["What is the average price?", shop],
  ["What share of people uses the internet?", penguins], ["Find the internet users per country", penguins], ["Look up unemployment statistics", penguins], ["Find a table of Eurostat about unemployment", penguins],
  ["Look it up", penguins], ["What does this model do?", penguins], ["Hoeveel bestellingen waren online?", shop], ["Wat kun je vinden over de soort species?", penguins], ["Zoek de hoogste prijs", shop],
]) assert.equal(webQuestion(q, m), null, q);
// It names the internet and something of the model: the language model chooses from all tools.
assert.ok(webQuestion("Search the internet for the body mass of a penguin", penguins).known);
console.log("web questions: all checks passed");
