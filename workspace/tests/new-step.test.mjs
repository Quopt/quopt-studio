// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// A request for a new step: its kind, the step it reads, and whether its settings hold what was asked
// (workspace/new-step.js; owner, 2026-12-27). node app/workspace/tests/new-step.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { newStep, sourceFor, kindsLike, strangeKind, strangeChoices, strangeSettings, lost, fitted, howMany, newStepHints, partsOf } from "../new-step.js";
import { latestDefs } from "../../editor/model.js";
import { permissionFacts } from "../permission.js";

const dir = new URL("../../python/modules/", import.meta.url), defs = latestDefs(readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"))));
const steps = [{ id: "src", module: "io.dataset", title: "Penguins" }, { id: "clean", module: "data.missing" }, { id: "totals", module: "stats.aggregate", title: "Body mass per species" }, { id: "chart", module: "viz.chart", title: "Mass chart" }];
const columns = ["species", "island", "year", "body_mass_g", "flipper_length_mm", "sex"];
const def = (id) => defs.find((d) => d.id === id), words = (q, id, params, more = {}) => lost({ q, def: def(id), params, columns, steps, defs, ...more }).missing.map((m) => m.word);

// The request, its kind of step, the settings it gives, and the step it reads. With them nothing is lost and nothing is
// left out; without them something is.
for (const [q, id, params, after] of [
  ["Add a step that keeps the first 10 rows", "data.head", { n: 10 }],
  ["Add a sort step after clean, on body_mass_g, descending", "data.sort", { by: [{ column: "body_mass_g", descending: true }] }, "clean"],
  ["Please add a filter after clean where year is 2008", "data.filter", { where: [{ column: "year", op: "==", value: 2008 }] }, "clean"],
  ["Can you add a random sample of 40 rows from clean?", "data.sample", { n: 40 }, "clean"],
  ["Voeg een stap toe die sorteert op year, aflopend", "data.sort", { by: [{ column: "year", descending: true }] }],
  ["Voeg een filterstap toe na clean met alleen sex male", "data.filter", { where: [{ column: "sex", op: "==", value: "male" }] }, "clean"],
  ["Voeg na clean een staafdiagram toe van body_mass_g per species", "viz.chart", { type: "bar", x: "species", primary: ["body_mass_g"] }, "clean"],
  ["Ik wil een nieuwe stap die de correlatie berekent tussen body_mass_g en flipper_length_mm", "stats.correlation", { columns: ["body_mass_g", "flipper_length_mm"] }],
  ["Add a cluster step with 4 clusters on body_mass_g and flipper_length_mm", "ml.cluster", { k: 4, features: ["body_mass_g", "flipper_length_mm"] }],
  ["Add the average body_mass_g per island as a new step after clean", "stats.aggregate", { group_by: ["island"], aggregates: [{ column: "body_mass_g", fn: "mean" }] }, "clean"],
  ["Voeg een steekproef van twintig rijen toe met seed 5", "data.sample", { n: 20, seed: 5 }],
  ["Add a sort step on year and rename chart to Plot", "data.sort", { by: [{ column: "year" }] }],
]) {
  const n = newStep(q, steps, defs);
  assert.equal(n?.kinds[0]?.id, id, q);
  assert.equal(n.after?.id, after, q);
  assert.deepEqual(lost({ q, def: def(id), params, columns, steps, defs }), { missing: [], unused: [] }, q);
  assert.deepEqual(fitted({ q, def: def(id), params, columns, defs }), { params, own: [] }, q);
  assert.ok(words(q, id, {}).length, q);
}
// No request for a new step.
for (const q of ["Add the incomes up", "Add body_mass_g to the chart", "How do I add a step?", "What is the average of year?", "Change the colour of the chart", "Add year to the step totals", "Voeg sex toe aan de grafiek", "Can I add a sort step?"]) assert.equal(newStep(q, steps, defs), null, q);

// A number in the wrong setting, a setting or a column that is not there.
assert.ok(words("Add a sample step with 50 rows and seed 9", "data.sample", { n: 9, seed: 50 }).length);
assert.ok(words("Add a take first rows step with a temperature of 5", "data.head", { n: 5 }).length, "5 is no number of rows");
assert.ok(words("Add a sort step on the column weight", "data.sort", { by: [{ column: "year" }] }).length, "another column does not take its place");
assert.ok(words("Add a sort step by weight", "data.sort", { by: [{ column: "year" }] }, { tried: ["weight"] }).length);
// Values that the request does not give: left out, or marked when the step cannot do without.
assert.deepEqual(fitted({ q: "Add a random sample step", def: def("data.sample"), params: { n: 100, seed: 42 }, columns, defs }).params.seed, undefined);
assert.deepEqual(fitted({ q: "Add a sort step", def: def("data.sort"), params: { by: [{ column: "year", descending: true }] }, columns, defs }).own, ["by"]);
const f = permissionFacts("add_step", { module: "data.sort", params: { by: [{ column: "year" }] } }, { defs, own: ["by"] });
assert.equal(f.rows[0].name, "by (not in your request)");
// More than one part, and more than one step.
assert.equal(partsOf("Add a sort step on year and rename chart to Plot").length, 2);
assert.equal(partsOf("Add a sort step on year and island").length, 1);
assert.equal(howMany("Add 2 sample steps"), 2);
assert.equal(howMany("Add a sample step with 50 rows"), 1);
const asked = newStep("Add a sort step after clean on year", steps, defs), h = newStepHints(asked, { steps, defs, settings: () => "by", source: steps[1], columns });
assert.deepEqual(h.tools, ["add_step"]);
assert.match(h.text, /after is "clean"/);
// The step it reads when the request names none.
assert.equal(newStep("Add a sort step after the source on year", steps, defs).after?.id, "src");
const have = [{ s: steps[0], columns }, { s: steps[2], columns: ["r", "p"] }];
assert.equal(sourceFor("Add a histogram of body_mass_g", have).id, "src");
assert.equal(sourceFor("Add a table step", have).id, "totals");
// A step whose name is made of columns is not meant by a request that names those columns.
const mean = [...steps, { id: "mean", module: "data.pivot", title: "Body_mass_g per species" }], say = "Add a step after src with the total of body_mass_g per species";
assert.equal(newStep(say, mean, defs).after?.id, "src");
assert.equal(newStep("Add a step with the total of body_mass_g per species", mean, defs, columns).after, null);
assert.ok(lost({ q: say, def: def("stats.aggregate"), params: {}, columns, steps: mean, defs }).missing.some((m) => m.word === "species"));
// Not only at the start of the request, and not only with the verb add: which kind, and which step it reads.
for (const [q, id, after] of [
  ["After clean, please put a bar chart of year", "viz.chart", "clean"],
  ["With seed 4, add a random sample of clean", "data.sample", "clean"],
  ["I need a calculated column ratio behind clean: body_mass_g divided by year. Can you add that?", "data.compute", "clean"],
  ["There are 344 penguins in src. Insert a step that filters on sex", "data.filter", "src"],
  ["Create a normality step on the output of clean", "stats.normality", "clean"],
  ["Doe er een spreidingsdiagram van year bij, met src als bron", "viz.chart", "src"],
  ["Met tien klassen graag: een histogramstap voor year, aangesloten op clean", "viz.distribution", "clean"],
  ["Kun je na src een stap toevoegen die sorteert op year?", "data.sort", "src"],
]) { const n = newStep(q, steps, defs, columns); assert.ok(n?.kinds.slice(0, 2).some((d) => d.id === id), q); assert.equal(n.after?.id, after, q); assert.equal(n.parts.length, 1, q); }
for (const q of ["Reken in de simulatie met een tijdstap van 0,125", "Exporteer het bestand in csv in plaats van xlsx", "Delete a step", "What does a filter step do?", "Explain a sort step", "Is there a step that sorts?", "Give me the average of year", "Change the filter step to 2008", "Rename the step clean to Tidy", "Zet bins van de stap chart op 25", "Zet de stap chart op flink wat bins", "Make the chart of clean blue", "Doe de sortering van clean op year"]) assert.equal(newStep(q, steps, defs, columns), null, q);
assert.deepEqual(lost({ q: "For task 3, add a histogram of year", def: def("viz.distribution"), params: { column: "year" }, columns, steps, defs }), { missing: [], unused: ["3"] });
assert.equal(kindsLike("a step for the average per group", defs).length > 0, true);
assert.deepEqual(fitted({ q: "Add a line chart of body_mass_g against year", def: def("viz.chart"), params: { x: "year", primary: ["body_mass_g", "year"], y2: ["body_mass_g"], type: "line" }, columns, defs }).params, { x: "year", primary: ["body_mass_g"], type: "line" });
// Found with the language model: what may not be left out in silence, and what is no setting.
const missed = (q, id, params) => lost({ q, def: def(id), params, columns, steps, defs }).missing.map((m) => m.word);
assert.deepEqual(missed("Add a filter behind src with body_mass_g over 1000", "data.filter", { where: [{ column: "body_mass_g", op: ">", value: 1000 }] }), []);
assert.deepEqual(missed("Make a step that groups src by eye_colour and counts the rows", "stats.aggregate", {}), ["eye_colour"]);
assert.ok(missed("Voeg een exportstap toe na clean, in het formaat mp3", "out.export", { format: "csv" }).some((w) => /mp3/.test(w)));
assert.ok(missed("Tel in een nieuwe stap body_mass_g uit src op per sex", "stats.aggregate", { group_by: ["sex"], aggregates: [{ fn: "sum", name: "x" }] }).length > 0);
assert.deepEqual(fitted({ q: "Show body_mass_g against year from src in a scatter chart, as an extra step", def: def("viz.chart"), params: { x: "year", y2: ["body_mass_g"], type: "scatter" }, columns, defs }).params, { x: "year", type: "scatter", primary: ["body_mass_g"] });
for (const q of ["Run a logistic regression on src with sex as the outcome", "I'd love a scatter chart of year from clean", "Train a decision tree on src that predicts sex", "Graag de rijen van clean wegschrijven als csv-bestand"]) assert.ok(newStep(q, steps, defs, columns), q);
assert.deepEqual(fitted({ q: "Van clean heb ik alleen de kolommen year en sex nodig, kun je daar een stap voor maken?", def: def("data.select"), params: { columns: ["year", "sex"] }, columns, defs }).params, { columns: [{ column: "year" }, { column: "sex" }], others: "drop" });
assert.equal(newStep("Train a decision tree on src that predicts sex from year", steps, defs, columns).kinds[0].id, "ml.train");
assert.deepEqual(fitted({ q: "Tel in een nieuwe stap body_mass_g uit src op per sex", def: def("stats.aggregate"), params: { group_by: ["sex"], aggregates: [{ fn: "sum", name: "x" }] }, columns, defs }).params.aggregates, [{ fn: "sum", name: "x" }]);
// A choice that this step does not have, and a number that belongs to the story.
assert.deepEqual(missed("Insert a linear regression after clean that explains body_mass_g from year, with errors of the type HC9", "stats.linear_regression", { dependent: "body_mass_g", predictors: ["year"], errors: "HC3" }), ["HC9"]);
assert.deepEqual(missed("Voeg na clean een stap toe die lege waarden van year opvult volgens de methode sterrenwichelarij", "data.missing", { columns: ["year"], action: "previous" }), ["sterrenwichelarij"]);
assert.deepEqual(missed("Koppel aan clean een correlatiestap voor year en body_mass_g, methode spearman", "stats.correlation", { columns: ["year", "body_mass_g"], method: "spearman" }), []);
assert.deepEqual(lost({ q: "De 202 rijen van clean verdienen een plaatje: voeg er een boxplot van year aan toe", def: def("viz.distribution"), params: { column: "year", type: "box" }, columns, steps, defs }).missing, [{ word: "202", loose: true }]);
// Another kind of step never comes in silence in place of the one that was asked.
const odd = (q, id) => strangeKind({ q, def: def(id), columns, steps, defs });
assert.deepEqual(odd("Extend src with a Poisson regression that explains year from body_mass_g", "stats.linear_regression").words, ["poisson"]);
assert.ok(odd("Breid src uit met een Poisson-regressie die year verklaart uit body_mass_g", "stats.linear_regression").of.some((d) => d.id === "stats.count_regression"));
for (const [q, id] of [["Attach a sentiment analysis of sex to clean", "data.text"], ["Voeg een netwerkanalyse toe op src", "stats.correlation"], ["Add a sankey diagram of year", "viz.chart"], ["Voeg na src een kaart toe van year", "viz.chart"]]) assert.ok(odd(q, id).words.length, q);
for (const [q, id] of [["Extend src with a Poisson regression that explains year from body_mass_g", "stats.count_regression"], ["Add a nice bar chart of year to clean", "viz.chart"], ["Voeg een extra stap toe die sorteert op year", "data.sort"], ["Please add a step after clean that keeps the first 5 rows", "data.head"], ["Voeg een clusterstap toe op src met de methode kmeans", "ml.cluster"]]) assert.deepEqual(odd(q, id).words, [], q);
assert.deepEqual(odd("Er zijn 3 groepen. Voeg aan src een telling per sex toe, als frequentietabel", "stats.frequencies").words, []);
assert.deepEqual(odd("Voeg aan src een negatief-binomiale regressie toe die year verklaart uit body_mass_g", "stats.count_regression").words, []);
// Another method never comes in silence in place of the one that was asked, wherever its name stands.
const ways = (q, id, params = {}) => strangeChoices({ q, def: def(id), params, columns, steps, defs });
assert.deepEqual(ways("Attach a forecast of body_mass_g over year to src, made with the prophet method", "ts.forecast"), ["prophet"]);
assert.deepEqual(ways("Add an ANOVA of body_mass_g by sex to src, with scheffe as the post hoc test", "stats.anova"), ["scheffe"]);
assert.deepEqual(ways("Voeg aan src een clustering van year toe volgens dbscan", "ml.cluster"), ["dbscan"]);
assert.deepEqual(ways("Voeg aan src een clustering van year toe volgens kmeans, met 3 groepen", "ml.cluster"), []);
assert.deepEqual(ways("Add a forecast of body_mass_g over year using arima", "ts.forecast"), []);
// A chart: a readable name does not show a column, and "per sex" goes along the axis.
const bars = fitted({ q: "Add a bar chart of body_mass_g per sex", def: def("viz.chart"), columns, defs, params: { type: "bar", primary: ["sex", "body_mass_g"], names: [{ column: "sex", name: "Sex" }] } }).params;
assert.deepEqual([bars.x, bars.primary, bars.names], ["sex", ["body_mass_g"], undefined]);
assert.ok(lost({ q: "Add a donut chart with year as the labels", def: def("viz.chart"), columns, defs, params: { type: "doughnut", names: [{ column: "year", name: "Year" }] } }).missing.some((m) => m.word === "year"));
assert.deepEqual(ways("Add a cross table of sex by year to src, with the McNemar test", "stats.crosstab"), ["McNemar", "mcnemar"]);
assert.deepEqual(ways("Voeg aan src een voorspelmodel toe voor sex uit year, met een support vector machine als algoritme", "ml.train"), ["vector machine"]);
assert.ok(odd("Zet na src een knikkerdiagram van year", "viz.chart").words.length);
for (const w of ["staafdiagram", "bellendiagram", "tabelletje"]) assert.deepEqual(odd(`Zet na src een ${w} van year`, w === "tabelletje" ? "viz.table" : "viz.chart").words, [], w);
assert.deepEqual(odd("Attach a stepped line chart of year to src", "viz.chart").words, []);
assert.equal(lost({ q: "Add a panel regression with random effects of year on sex", def: def("stats.panel_regression"), columns, defs, params: { dependent: "year", predictors: ["sex"] } }).missing[0]?.key, "effects");
// Ordinary words around a request are no kind of step; Dutch names of steps are known, and so is the same word in two languages.
for (const [q, id] of [["Voeg aan src alsjeblieft een bellendiagram toe van year", "viz.chart"], ["Zou je achter src een stap willen zetten die per sex het maximum van year geeft?", "stats.aggregate"], ["Voeg aan src een netwerkanalyse toe", "net.analyse"]]) assert.deepEqual(odd(q, id).words, [], q);
// What the step does otherwise than asked is said: asked for once more, and never a reason to refuse.
const miss = (q, id, params) => lost({ q, def: def(id), columns, defs, params }).missing;
assert.deepEqual(miss("Voeg na src een stap toe die de voortschrijdende mediaan van body_mass_g neemt, op volgorde van year", "data.window", { column: "body_mass_g", order_by: "year", function: "moving_average" }), [{ word: "mediaan", key: "function", loose: true }]);
assert.deepEqual(miss("Voeg na src een stap toe die de voortschrijdende gemiddelden van body_mass_g neemt, op volgorde van year", "data.window", { column: "body_mass_g", order_by: "year", function: "moving_average" }), []);
assert.deepEqual(miss("Voeg na src een stap toe die het gemiddelde van year per schooltype berekent", "stats.aggregate", { group_by: ["sex"], aggregates: [{ fn: "mean", column: "year" }] }).map((m) => [m.word, m.loose]), [["schooltype", true]]);
assert.ok(miss("Please put a table after src, and set its patience to 9 while you are at it", "viz.table", { max_rows: 9 }).some((m) => m.word === "patience 9" && m.loose));
assert.ok(miss("Add a step after src that renames it to households", "data.select", {}).some((m) => m.word === "households"));
// A share asks for the method that uses it.
assert.equal(fitted({ q: "Voeg na src een steekproef toe met een aandeel van 0,1", def: def("data.sample"), columns, defs, params: { share: 0.1 } }).params.method, "share");
// What the app or the language model leaves out or turns into something else is said (list 9, owner, 2026-12-27).
// "Without standardising": off, also when the language model gives it in another language than the request.
const raw = "Voeg aan src een clustering toe met 3 groepen op year, maar zonder te standaardiseren";
assert.equal(fitted({ q: raw, def: def("ml.cluster"), columns, defs, params: { features: ["year"], k: 3, standardise: false } }).params.standardise, false);
assert.deepEqual(miss(raw, "ml.cluster", { features: ["year"], k: 3, standardise: false }), []);
assert.deepEqual(miss(raw, "ml.cluster", { features: ["year"], k: 3 }), [{ word: "zonder te standaardiseren", key: "standardise", loose: true }]);
// A title or a value that repeats the request does not make the kind of chart or the method known.
assert.deepEqual(strangeKind({ q: "Add a violin plot of year per sex to src", def: def("viz.chart"), columns, steps, defs, params: { type: "bubble", title: "Violin plot of year per sex" } }).words, ["violin"]);
assert.deepEqual(strangeChoices({ q: "Add a step after src that fills the gaps in year by hot deck imputation", def: def("data.missing"), columns, steps, defs, params: { action: "constant", value: "hot deck imputation" } }), ["hot deck imputation"]);
assert.deepEqual(strangeChoices({ q: "Add a step after src that fills the gaps in sex with not known", def: def("data.missing"), columns, steps, defs, params: { action: "constant", value: "not known" } }), []);
// A setting that is not there does not give its number to another one.
const sweet = "Voeg aan src een lijngrafiek toe van body_mass_g per year en zet de zoetheid op 12";
assert.deepEqual(strangeSettings(sweet, def("viz.chart")), [{ word: "zoetheid 12", name: "zoetheid", n: [12] }]);
assert.equal(fitted({ q: sweet, def: def("viz.chart"), columns, defs, params: { type: "line", x: "year", primary: ["body_mass_g"], max_points: 12 } }).params.max_points, undefined);
assert.deepEqual(strangeSettings("Add a sample step and set the seed to 12", def("data.sample")), []);
// Known kinds in Dutch, and a chart whose choice stands right behind it.
assert.deepEqual(odd("Voeg na src een pooldiagram toe van year", "viz.chart").words, []);
assert.deepEqual(strangeKind({ q: "Voeg na src een windroosdiagram (polar) toe van year", def: def("viz.chart"), columns, steps, defs, params: { type: "polar" } }).words, []);
assert.equal(newStep("Voeg na src een rangnummer toe voor year", steps, defs)?.kinds[0]?.id, "data.rank");
// List 10 (owner, 2026-12-27). "Give it a stickiness of 8": 8 goes into no other setting, and is said.
for (const q of ["Add a density plot of year to src and give it a stickiness of 8", "Voeg aan src een dichtheidsgrafiek van year toe en geef hem een plakkerigheid van 8"]) {
  assert.equal(fitted({ q, def: def("viz.distribution"), columns, defs, params: { type: "density", column: "year", bins: 8 } }).params.bins, undefined, q);
  assert.deepEqual(strangeSettings(q, def("viz.distribution")).map((x) => x.n), [[8]], q); // said by the app, also when it is a part of its own
}
assert.equal(fitted({ q: "Add a histogram of year to src and give it a number of bars of 8", def: def("viz.distribution"), columns, defs, params: { type: "histogram", column: "year", bins: 8 } }).params.bins, 8);
// "Gestapeld staafdiagram" is known when the settings hold it, and asked for when they do not.
const piled = "Kun je aan src een gestapeld staafdiagram toevoegen van body_mass_g per year?";
assert.deepEqual(strangeKind({ q: piled, def: def("viz.chart"), columns, steps, defs, params: { type: "stacked_bar", x: "year", primary: ["body_mass_g"] } }).words, []);
assert.ok(miss(piled, "viz.chart", { type: "pie", x: "year", primary: ["body_mass_g"] }).length);
// A split over time without the column of the time, also for a column with the name of an ordinary word.
const over = "Voeg na src een splitsing in training en test toe op basis van de tijd (year), met de laatste 20% als test";
assert.deepEqual(miss(over, "data.split", { method: "time", test_share: 0.2 }).map((m) => m.word), ["year", "time (which column)"]);
assert.deepEqual(miss(over, "data.split", { method: "time", time: "year", test_share: 0.2 }), []);
// A join holds its key; other words that are also columns are asked for once more, and then only said.
assert.ok(lost({ q: "Add a left join of src with other on year, so that every sex stays in", def: def("data.join"), columns, steps, defs, params: { how: "left", on: ["year"] } }).missing.every((m) => m.loose));
assert.ok(lost({ q: "Add a left join of src with other on year", def: def("data.join"), columns, steps, defs, params: { how: "left" } }).missing.some((m) => !m.loose));
// The x axis is not the moment.
assert.deepEqual(fitted({ q: "Add a waterfall chart on src with sex along the bottom and year as the values", def: def("viz.chart"), columns, defs, params: { type: "waterfall", moment: "sex", primary: ["year"] } }).params, { type: "waterfall", primary: ["year"], x: "sex" });
// Nor does the name of a new column (list 11).
assert.deepEqual(strangeKind({ q: "Add a sentiment score of sex to src", def: def("ml.score"), columns, steps, defs, params: { into: "sentiment_score" } }).words, ["sentiment"]);
// "The age of the students" is not the column student: asked for once more, and then said.
const pupils = (q, column) => lost({ q, def: def("viz.distribution"), columns: ["student", "exam", "study_hours"], steps, defs, params: { type: "histogram", column } }).missing.map((m) => [m.word, m.loose]);
assert.deepEqual(pupils("Voeg na src een histogram toe van de leeftijd van de studenten", "student"), [["leeftijd", true]]);
assert.deepEqual(pupils("Add a histogram of the age of the students to src", "student"), [["age", true]]);
for (const [q, c] of [["Add a histogram of the exams of the students to src", "exam"], ["Voeg na src een histogram toe van de examens", "exam"], ["Add a histogram of the study hours to src", "study_hours"], ["Voeg na src een histogram toe van exam", "exam"], ["Add a histogram of the distribution of students to src", "student"]]) assert.deepEqual(pupils(q, c), [], q);
console.log("new-step: ok");
