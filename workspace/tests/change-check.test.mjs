// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// Whether a change comes from the request (workspace/change-check.js; owner, 2026-12-27).
// node app/workspace/tests/change-check.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { notAsked, numbersSaid, sameSetting, strangeColumns } from "../change-check.js";

const dir = new URL("../../python/modules/", import.meta.url), defs = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
const S = (id, module, title, params = {}) => ({ id, module, title, params, inputs: {} });
const steps = [
  S("src", "io.embedded_source", "Sales per shop", { data: "sales" }),
  S("big", "data.filter", "Large shops", { where: [{ column: "size", op: ">", value: 100 }] }),
  S("order", "data.sort", "Best shop first", { by: [{ column: "turnover", descending: true }] }),
  S("few", "data.head", "Start of the list", { n: 5 }),
  S("queue", "sim.discrete_event", "Till simulation", { stop: 600, warmup: 60, seed: 3, save_every: 5, time_unit: "minute" }),
  S("pic", "viz.chart", "Turnover chart", { x: "shop", primary: ["turnover"], type: "column", title: "Turnover" }),
  S("link", "stats.correlation", "Size and turnover", { method: "pearson", columns: ["size", "turnover"] }),
  S("out", "out.export", "File for the office", { format: "xlsx", filename: "shops" }),
];
const at = (id) => steps.find((s) => s.id === id), def = (s) => defs.find((d) => d.id === s.module && !d.deprecated);
const check = (q, id, set = null, before = "", tool = set ? "set_params" : "remove_step") => notAsked({ q, before, tool, step: at(id), steps, set: set ?? {}, was: at(id).params, def: def(at(id)), defs });

// What was asked goes on to the approval prompt.
for (const [q, id, set, before] of [
  ["Let the till run until 720", "queue", { stop: 720 }],
  ["Laat de kassasimulatie 8 uur duren, stop dus na 480 minuten", "queue", { stop: 480 }],
  ["Run the queue step for 8 hours", "queue", { stop: 480 }],
  ["Verdubbel de seed van stap queue", "queue", { seed: 6 }],
  ["Verhoog de warmup van de stap queue met 30", "queue", { warmup: 90 }],
  ["No warmup in the queue step", "queue", { warmup: 0 }],
  ["Geef de simulatie twaalf als seed", "queue", { seed: 12 }],
  ["Show ten rows in the step few", "few", { n: 10 }],
  ["Neem in stap few de eerste 25 rijen", "few", { n: 25 }],
  ["Alleen winkels groter dan 250 in de stap big", "big", { where: [{ column: "size", op: ">", value: 250 }] }],
  ["Sort the order step by size", "order", { by: [{ column: "size", descending: false }] }],
  ["Maak van de grafiek een lijngrafiek", "pic", { type: "line" }],
  ["Turn the chart into horizontal bars", "pic", { type: "bar" }],
  ["Zet als titel boven de grafiek: Omzet per winkel", "pic", { title: "Omzet per winkel" }],
  ["Write a better title for the chart", "pic", { title: "How much each shop sells" }],
  ["Gebruik kendall bij de correlatie", "link", { method: "kendall" }],
  ["Export the file as csv", "out", { format: "csv" }],
  ["Noem het bestand van stap out winkels2026", "out", { filename: "winkels2026" }],
  ["Verander 5 in 8 bij de stap few", "few", { n: 8 }],
  ["Pictures with 3 colours less, title Winkels", "pic", { title: "Winkels" }],
  ["Change the seed to 9", "queue", { seed: 9 }],
  ["Nee, maak er 700 van", "queue", { stop: 700 }, "Zet stop van de stap queue op 650"],
  ["In csv please", "out", { format: "csv" }, "Change the format of the step out"],
]) assert.equal(check(q, id, set, before ?? ""), null, `${q}: ${JSON.stringify(check(q, id, set, before ?? ""))}`);

// What was not asked goes back to the person.
for (const [q, id, set, what] of [
  ["Give the queue step a long warmup", "queue", { warmup: 200 }, "value"],
  ["Zet de seed van stap queue op iets anders", "queue", { seed: 42 }, "value"],
  ["Laat stap few wat meer rijen zien", "few", { n: 20 }, "value"],
  ["Set the brightness of the step queue to 7", "queue", { warmup: 7 }, "setting"],
  ["Zet de helderheid van de stap queue op 7", "queue", { save_every: 7 }, "setting"],
  ["Zet seed van de stap regen op 5", "queue", { seed: 5 }, "step"],
  ["Change n in the snow step to 12", "few", { n: 12 }, "step"],
  ["Use a magic method for the correlation", "link", { method: "spearman" }, "value"],
  ["Only shops that are quite large in the step big", "big", { where: [{ column: "size", op: ">", value: 500 }] }, "value"],
  ["Set n of the step few to 12", "queue", { seed: 12 }, "step"],
]) assert.equal(check(q, id, set)?.what, what, `${q}: ${JSON.stringify(check(q, id, set))}`);
assert.equal(check("Set the brightness of the step queue to 7", "queue", { warmup: 7 }, "Change the warmup of the step queue")?.what, "setting", "a request that names a step does not borrow the setting of the one before");
for (const [q, id, what] of [["Remove the chart", "pic", null], ["Gooi de correlatie eruit", "link", null], ["Gooi de correlatie eruit", "few", "step"], ["Delete the regression", "link", "step"], ["Haal de voorspelling weg", "pic", "step"], ["Delete the step big, not order", "big", null], ["Verwijder de stap Large shops", "big", null], ["Verwijder de stap Large shops", "order", "step"]]) assert.equal(check(q, id)?.what ?? null, what, `${q} ${id}`);

assert.deepEqual([check("Delete the step big", "pic").named, check("Delete the snow", "pic").named], [true, false]);
assert.equal(check("Remove it again", "pic", null, "Change the title of the step pic"), null);
for (const q of ["Remove it again", "Rename the snow step"]) assert.equal(check(q, "order", null, "Change the step big, Large shops")?.what, "step", `${q}: the step of the request before, not one that shares a word`);
assert.ok(numbersSaid("0,25 of -3 of twaalf of 10 %").filter((n) => [0.25, -3, 12, 0.1].includes(n)).length >= 4);
assert.ok(sameSetting({}, undefined, {}) && sameSetting([], undefined, {}) && sameSetting(1, undefined, { default: 1 }) && !sameSetting(0, 1, {}) && !sameSetting([], ["a"], {}));
assert.deepEqual(strangeColumns(def(at("order")), { by: [{ column: "colour" }, { column: "size" }] }, ["size", "turnover"]), ["colour"]);
assert.deepEqual(strangeColumns(def(at("pic")), { title: "colour", x: "size" }, ["size"]), []);
console.log("change check: what was not asked goes back to the person");
