// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// Whether a change comes from the request (workspace/change-check.js; owner, 2026-12-27).
// node app/workspace/tests/change-check.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { notAsked, notNew, numbersSaid, sameSetting, strangeColumns, changeOfStep, asksWhether } from "../change-check.js";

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
// A new name that is not in the request, unless a name is to be thought of.
const name = (q, id, title) => notAsked({ q, tool: "rename_step", step: at(id), steps, set: { title }, def: def(at(id)), defs })?.what ?? null;
assert.equal(name("Could the step few get another name?", "few", "few"), "name");
assert.equal(name("Rename the step few", "few", "Shops at the top"), "name");
assert.equal(name("Rename the step few to Top shops", "few", "Top shops"), null);
assert.equal(name("Verzin een betere naam voor de stap few", "few", "Eerste winkels"), null);
// One word does not stand for two names in a list.
assert.equal(check("Paint the sizes of the step link red", "link", { columns: ["size_total", "size_mean"] })?.what, "setting");
assert.equal(check("Take turnover and staff in the step link", "link", { columns: ["turnover", "staff"] }), null);
// No new step for a request about a step that is there.
const byId = (id) => defs.find((d) => d.id === id && !d.deprecated);
assert.deepEqual(notNew("Paint the step few red", "viz.chart", steps, byId("viz.chart"))?.map((s) => s.id), ["few"]);
assert.equal(notNew("Add a chart after the step few", "viz.chart", steps, byId("viz.chart")), null);
assert.equal(notNew("Sort the step big by size", "data.sort", steps, byId("data.sort")), null);
// A request for a change of a step, whatever its verb; a question about it is none (owner, 2026-12-27).
const kind = (q) => changeOfStep(q, steps, defs)?.what ?? (asksWhether(q) ? "whether" : null);
for (const [want, list] of Object.entries({
  set: ["Start the step queue with seed 9", "Let the step queue go on until stop 800", "The warmup of the step queue ought to be 90", "Could you put save_every of the step queue at 2?", "Zou je stop van de stap queue op 700 willen zetten?", "Kun je n in de stap few 8 maken?", "De stap few moet n 12 hebben", "Voor de stap queue graag seed 4", "In the step few, use an n of 20", "Draw the step pic as a line"],
  rename: ["The step few should be called Top shops", "Doop de stap few om tot Kopgroep"],
  remove: ["The step few can go", "De stap few mag weg", "Discard the step few", "Kun je de stap few verwijderen?"],
  whether: ["Can I set n of the step few to 9?", "How do I delete the step pic?", "Kan ik de seed van de stap queue aanpassen?", "Hoe hernoem ik de stap few?", "Is it OK to remove the step pic?", "Is het mogelijk om de stap queue langer te laten lopen?"],
  null: ["What does the step queue do?", "Why is n 5 in the step few?", "How many shops are larger than 100?", "Use Germany: what was the inflation in 2020?", "Gebruik Duitsland: hoe hoog was de inflatie in 2020?", "Show me the settings of the step queue", "Can you explain the stop of the step queue?", "Kun je de warmup van de stap queue uitleggen?", "Laat de stap few zien", "The step queue stops at 600, is that right?", "Explain stop 600 in the step queue", "Show the first 10 rows of the step big", "Ik snap de stap queue met stop 600 niet", "Use the data of 2020"],
})) for (const q of list) assert.equal(String(kind(q)), want, q);
console.log("change check: what was not asked goes back to the person");
