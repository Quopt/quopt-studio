// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// Which statistic of which column a question asks for (calc-once.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { numbersIn } from "../number-check.js";
import { wholeRow, isUnit, asksFigure, orderList, orderMessages, readOrder, doubles, chosen, findValue, filterWhere, filterText, leftOver, wordChoices, readWords, rowChoices, guessed, baseless, notInData, sameMessages, wordMessage, otherNamed, namesFigure, countedWord, strangeWords, cellsWith, figureName, aboutMessages, totalRow, vague, amounts, amountMessages, amountOf, ORDER_SCHEMA } from "../calc-order.js";
import { aggregateParams, figuresOf } from "../calc-once.js";

const col = (name, values, extra = {}) => ({ name, label: "", number: values.every((v) => typeof v === "number"), values: [...new Set(values)], all: true, ...extra });
const cars = { id: "cars", title: "Cars", rows: 4, columns: [col("brand", ["Fiat", "BMW", "Volvo"]), col("fuel", ["petrol", "electric"]), col("build_year", [2015, 2018, 2021]), col("price", [5000, 20000, 41000]), col("price_new", [15000, 40000, 60000]), col("mileage", [10000, 90000])] };
const flats = { id: "flats", title: "Flats", rows: 3, columns: [col("street", ["Elm Street", "Main Street"]), col("rent", [800, 1200])] };
const order = (o) => ({ do: "mean", table: 1, column: "price", per: "", limits: [], where: [], pick: "all", n: 1, or: "", ...o });
const read = (o, q, s = [cars]) => readOrder(orderList(q, s), order(o), q);

test("which questions ask for a figure", () => {
  for (const q of ["What do these cars cost on average?", "how expensive is the Fiat", "Which car is the cheapest?", "And how many are electric?", "wat kosten deze auto's gemiddeld", "Hoe duur is de Fiat?", "In welke straat is de huur het hoogst?", "average rent please", "Give me the price of the Fiat", "Give every region its total price", "Geef de prijs van de Fiat"]) assert.ok(asksFigure(q), q);
  for (const q of ["Make a chart of the price", "How do I add a column?", "how can I save this", "Hoe kan ik dit opslaan?", "Explain this model", "Give every customer an RFM score", "Please give each product a class", "Geef elke klant een RFM-score"]) assert.ok(!asksFigure(q), q);
});
test("the list holds the names, the kinds and the range, and stays short", () => {
  const list = orderList("What does a Volvo cost?", [cars, flats]), text = orderMessages(list, "What does a Volvo cost?")[1].content;
  assert.match(text, /Table 1: “Cars” \(4 rows\)/); assert.match(text, /- brand \(text: Volvo, Fiat, BMW\)/, "the value the question names comes first"); assert.match(text, /- price \(number, 5000 to 41000\)/);
  // a table that only feeds a chart is not offered for a figure, unless the question names it
  const drawn = { id: "d", title: "Chart only: cars and a line", rows: 9, columns: [col("price", [1, 2])] };
  assert.deepEqual(orderList("What does a Volvo cost?", [drawn, cars]).tables.map((t) => t.id), ["cars"]);
  assert.ok(orderList("What is the mean price in “Chart only: cars and a line”?", [drawn, cars]).tables.some((t) => t.id === "d"));
  const wide = { id: "w", title: "Wide", rows: 2, columns: Array.from({ length: 90 }, (_, i) => col(`v${i}`, [i, i + 1])).concat(col("target", [1, 2])) }, l = orderList("the mean of target", [wide]);
  assert.equal(l.tables[0].cols.length, 40); assert.equal(l.left, 51); assert.ok(l.tables[0].cols.some((c) => c.name === "target"));
});
test("an order that fits", () => {
  assert.deepEqual(read({}, "What do these cars cost on average?").calc, { source: "cars", columns: ["price"], stats: ["mean"], group: null, where: [], by: "mean" });
  assert.deepEqual(read({ do: "count", column: "", where: [{ column: "fuel", is: "=", value: "Electric" }] }, "How many are electric?").calc.where, [{ column: "fuel", is: "=", value: "electric" }]);
  const r = read({ do: "max", pick: "highest" }, "Which car is the most expensive?").calc;
  assert.equal(r.by, "row"); assert.deepEqual(r.top, { n: 1, rank: "highest" });
  assert.equal(read({ per: "brand", where: [{ column: "brand", is: "=", value: "Fiat" }], pick: "highest" }, "What does a Fiat cost on average?").calc.group, null, "one value is no group");
  assert.deepEqual(read({ do: "none" }, "Is this a good car?"), { none: true });
});
test("an order that does not fit says why", () => {
  assert.match(read({ column: "colour" }, "the mean colour").fault, /no column in the list; table 1 has brand/);
  assert.match(read({ column: "brand" }, "the average brand").fault, /holds texts/);
  assert.match(read({}, "What does the Fiat cost on average?").fault, /names “Fiat”.*brand/, "a name in the question that the order leaves out");
  assert.match(read({}, "What did cars cost on average in 2018?").fault, /names 2018|build_year/);
  assert.match(read({ where: [{ column: "build_year", is: ">", value: "2017" }] }, "What do newer cars cost on average?").fault, /2017 is not in the question/);
  assert.equal(read({ where: [{ column: "price", is: ">", value: "10000" }] }, "Hoeveel kosten auto's boven 10.000 euro gemiddeld?").fault, undefined, "a dot as the thousands mark");
  assert.match(read({}, "What is the median price?").fault, /asks for the median, not the mean/);
  assert.match(read({ limits: ["newer"] }, "What do newer cars cost?").fault, /limits names “newer”/);
  assert.ok(readOrder(orderList("What do newer cars cost?", [cars]), order({ limits: ["newer"] }), "What do newer cars cost?", true).calc, "heard, and written again");
  assert.match(read({ where: [{ column: "street", is: "=", value: "Elm Street" }] }, "price in Elm Street", [cars, flats]).fault, /columns of one table/);
});
test("a value in the wrong column goes to the only column that has it", () => {
  assert.deepEqual(read({ do: "count", column: "", where: [{ column: "brand", is: "=", value: "petrol" }] }, "How many run on petrol?").calc.where, [{ column: "fuel", is: "=", value: "petrol" }]);
  assert.equal(findValue(cars.columns[0], "volvo"), "Volvo"); assert.equal(findValue(cars.columns[0], "Audi"), null);
  assert.equal(findValue({ values: ["a"], all: false }, "Audi"), "Audi", "not every value is known: the calculation tells");
});
test("two columns that fit: ask; one that is named: do not", () => {
  const list = orderList("q", [cars]), two = { ...cars, columns: [col("starting_salary", [1, 2]), col("current_salary", [3, 4])] }, l2 = orderList("q", [two]), c = (column) => ({ source: "cars", columns: [column], stats: ["mean"], group: null, where: [] });
  assert.deepEqual(doubles(l2, c("current_salary"), null, "What is the average salary?"), ["starting_salary", "current_salary"]);
  assert.deepEqual(doubles(l2, c("current_salary"), null, "What is the average current salary?"), []);
  assert.deepEqual(doubles(list, c("price"), "mileage", "What is typical?"), ["price", "mileage"], "the model says another fits as well");
  assert.deepEqual(doubles(list, c("price"), null, "What is the average price?"), [], "the full name is said");
});
test("the most of a group is what it adds up to, not its highest single row (S, 2026-12-26)", () => {
  const sales = { id: "sales", title: "Sales", rows: 6, columns: [col("weekday", ["Mon", "Tue"]), col("units_sold", [10, 20, 90]), col("unit_price", [1.5, 2.5])] };
  const by = (q, o = {}, s = sales) => read({ do: "max", column: "units_sold", per: "weekday", pick: "highest", ...o }, q, [s]).calc;
  for (const q of ["On which day do we sell the most?", "On which weekday is the most sold?", "Op welke dag verkopen we het meest?", "Op welke dag wordt er het meest verkocht?"]) { const c = by(q); assert.deepEqual([c.by, c.stats, c.top.rank], ["sum", ["sum"], "highest"], q); }
  assert.equal(by("On which day do we sell the least?", { do: "min", pick: "lowest" }).by, "sum");
  for (const q of ["Which day has the highest units sold?", "On which day is the largest sale?", "Which day has the most?"]) assert.equal(by(q).by, "max", q);
  assert.equal(by("At which price do we earn the most?", { column: "unit_price" }).by, "max", "prices do not add up");
  assert.equal(by("On which day do we sell the most?", {}, { ...sales, columns: [...sales.columns, col("year", [2020, 2021])] }).by, "max", "one row per year: a stock may not add up");
});
test("two columns with the same figures need no question back", () => {
  const rows = [[0, 100, 100, 5], [1, 90, 90, 6]], names = ["time", "survivors", "living", "deaths"];
  const life = { id: "life", title: "Life table", rows: 2, records: { names, rows }, columns: [col("time", [0, 1]), { ...col("survivors", [100, 90]), label: "survivors at age x" }, { ...col("living", [100, 90]), label: "Everyone alive adds a year" }, { ...col("deaths", [5, 6]), label: "people alive who die" }] };
  const q = "How many are still alive at 1?", l = orderList(q, [life]), calc = { source: "life", columns: ["survivors"], stats: [], group: null, by: "value", where: [{ column: "time", is: "=", value: 1 }] };
  assert.deepEqual(otherNamed(l, calc, q), ["deaths"], "living has the same figures; deaths has not");
  assert.deepEqual(doubles(l, calc, "living", "How many are there?"), []); assert.deepEqual(doubles(l, calc, "deaths", "How many are there?"), ["survivors", "deaths"]);
});
test("the counted word that the table does not have", () => {
  assert.equal(countedWord("How many loaves were sold on Monday?", ["loaves"]), "loaves"); assert.equal(countedWord("Hoeveel broden zijn er verkocht?", ["broden"]), "broden");
  for (const q of ["How many items were sold?", "How many units did the loaves sell?", "What did the loaves cost?"]) assert.equal(countedWord(q, ["items", "loaves"]), null, q);
});
test("the answer to: which one do you mean", () => {
  const x = ["starting_salary", "current_salary"];
  for (const [a, i] of [["the first", 0], ["2", 1], ["the second one", 1], ["de tweede", 1], ["doe maar de eerste", 0], ["current", 1], ["I mean the starting salary", 0], ["the last one", 1], ["How many people work here in all of the departments?", -1], ["salary", -1], ["", -1]]) assert.equal(chosen(a, x), i, a);
});
test("the settings of the steps", () => {
  assert.deepEqual(filterWhere([{ column: "a", is: "=", value: "x" }, { column: "a", is: "=", value: "y" }, { column: "b", is: "not", value: 3 }]), [{ column: "a", op: "in", value: ["x", "y"] }, { column: "b", op: "!=", value: 3 }]);
  assert.equal(filterText([{ column: "a", is: "=", value: "x" }, { column: "b", is: ">", value: 3 }]), "a = x, b > 3");
  assert.deepEqual(aggregateParams({ columns: [], stats: ["count"], group: "g" }), { group_by: ["g"], aggregates: [{ fn: "count", name: "rows" }] });
  assert.equal(figuresOf({ columns: ["c"], stats: ["different"], group: null }, { schema: [{ name: "count_distinct_c" }, { name: "count_c" }, { name: "missing_c" }], rows: [[3, 9, 0]] })[0].stats.different, 3);
});
test("words of the question that the order leaves out", () => {
  const list = orderList("q", [cars]), calc = { source: "cars", columns: ["price"], stats: ["mean"], group: null, where: [], by: "mean" };
  assert.deepEqual(leftOver(list, calc, "What is the average price of a furnished car per month?"), ["furnished"], "asking, the statistic, the column, the table and the unit have their place");
  { // the unit of the column limits nothing; another unit does not go unseen (M asked "Which rows do you mean?", 2026-12-28)
    const birds = { ...cars, id: "birds", title: "Birds", columns: [col("body_mass_g", [3700, 3800]), { ...col("wing", [18, 19]), label: "Wing length [mm]" }] }, l = orderList("q", [birds]), of = (c) => ({ source: "birds", columns: [c], stats: ["mean"], group: null, where: [], by: "mean" });
    assert.deepEqual(leftOver(l, of("body_mass_g"), "What is the average body mass, in grams?"), []);
    assert.deepEqual(leftOver(l, of("body_mass_g"), "Wat is de gemiddelde body mass in gram?"), []);
    assert.deepEqual(leftOver(l, of("wing"), "What is the average wing in millimeters?"), []);
    assert.deepEqual(leftOver(l, of("body_mass_g"), "What is the average body mass in kilograms?"), ["kilograms"]);
    assert.ok(isUnit("kilograms") && isUnit("gram") && !isUnit("grade"));
    assert.deepEqual(leftOver(l, of("body_mass_g"), "On which island do these birds live?"), ["island"]);
    assert.deepEqual(leftOver(l, { source: "birds", columns: [], stats: ["count"], group: null, where: [{ column: "body_mass_g", is: ">", value: 3750 }], by: "count" }, "How many birds are above 3750 grams?"), []);
    assert.deepEqual(leftOver(l, { source: "birds", columns: [], stats: ["count"], group: null, where: [{ column: "body_mass_g", is: ">", value: 3750 }], by: "count" }, "Hoeveel birds wegen meer dan 3750 gram?"), []);
    assert.deepEqual(leftOver(l, of("wing"), "What does the average wing weigh?"), ["weigh"], "a length does not say what it weighs");
  }
  assert.deepEqual(leftOver(list, calc, "What is the average price after 2,015?"), ["2015"], "a number has no place yet; the word beside it needs none");
  assert.deepEqual(leftOver(list, { ...calc, where: [{ column: "build_year", is: ">", value: 2015 }] }, "What is the average price in 2015?"), []);
  const choices = wordChoices(list, calc);
  assert.ok(choices.some((x) => x.text === "fuel = petrol") && !choices.some((x) => x.text.startsWith("price")));
  const read = (...w) => readWords(calc, w.map((x) => x[0]), choices, { words: w.map(([word, means]) => ({ word, means })) });
  assert.deepEqual(read(["gasoline", "petrol"]).add, [{ column: "fuel", is: "=", value: "petrol" }], "the value alone will do");
  assert.deepEqual(read(["gasoline", "fuel = petrol"]).add, [{ column: "fuel", is: "=", value: "petrol" }]);
  assert.deepEqual(read(["red", "other limit"], ["cost", "what is calculated"]).unknown, ["red"]);
  assert.deepEqual(read(["red", "a colour"]).unclear, ["red"], "said under the answer");
  assert.deepEqual(rowChoices(list, calc).map((f) => f.value), ["petrol", "electric", "Fiat", "BMW", "Volvo"]);
});
test("a value that is not in the table, a fuller column name, a short value after its column", () => {
  assert.equal(read({ where: [{ column: "brand", is: "=", value: "Audi" }] }, "What does an Audi cost on average?").missing, "Audi");
  const t = { id: "t", title: "Water", rows: 3, columns: [col("supply", ["Lambeth", "Vauxhall"]), col("name", ["x", "y"]), col("deaths", [98, 1263]), col("deaths_per_10000", [38, 315])] };
  assert.match(read({ do: "value", column: "deaths", where: [{ column: "supply", is: "=", value: "Lambeth" }] }, "What is deaths per 10000 for supply Lambeth?", [t]).fault, /names the column deaths_per_10000/);
  assert.match(read({ column: "deaths" }, "What is the mean of deaths for name x?", [t]).fault, /names “x”/);
});
test("which one, and a comparison that is in the filter", () => {
  assert.ok(asksFigure("At which branch do they borrow the most?") && asksFigure("In welke maand viel de meeste regen?"));
  assert.match(read({ do: "sum", pick: "highest" }, "Which car is the most popular?").fault, /asks which one/);
  assert.ok(read({ do: "mean", pick: "highest" }, "What is the average price?").calc, "highest without a group says nothing there");
  assert.deepEqual(leftOver(orderList("q", [cars]), { source: "cars", columns: [], stats: ["count"], group: null, where: [{ column: "price", is: ">", value: 9000 }], by: "count" }, "How many cars are dearer than 9000?"), []);
});
test("values the model made up: from a superlative left out, from another word checked", () => {
  const list = orderList("q", [cars]), calc = (v) => ({ source: "cars", columns: ["price"], stats: ["mean"], group: "brand", where: [{ column: "fuel", is: "=", value: v }], by: "mean", top: { n: 1, rank: "highest" } });
  const q = "Which brand is the dearest on average?", a = calc("petrol"), g = guessed(list, a, { limits: ["dearest"] }, q);
  assert.equal(g[0].word, "dearest"); assert.deepEqual(baseless(list, a, g), a.where);
  const p = "Which brand is dearest among the gasoline ones?", b = calc("petrol"), h = guessed(list, b, { limits: ["gasoline"] }, p);
  assert.equal(h[0].word, "gasoline"); assert.deepEqual(baseless(list, b, h), []);
  assert.deepEqual(guessed(list, calc("petrol"), { limits: ["petrol"] }, "Which petrol car is dearest?"), []);
});
test("what the model is about, an exclusion, the longest, and a name in another table", () => {
  const sim = { id: "sim", title: "Run", rows: 3, columns: [col("time", [0, 1, 2]), col("infected", [1, 9, 4])] }, list = orderList("q", [sim]), calc = { source: "sim", columns: ["infected"], stats: [], group: null, where: [], by: "row", top: { n: 1, rank: "highest" } };
  assert.deepEqual(leftOver(list, calc, "What was the largest number of infected in the epidemic?"), ["epidemic"]);
  list.about = "An epidemic in a town";
  assert.deepEqual(leftOver(list, calc, "What was the largest number of infected in the epidemic?"), []);
  list.about = "An epidemic in Oslo"; assert.deepEqual(leftOver(list, calc, "What was the largest number of infected in Oslo?"), ["oslo"], "a name is never known this way");
  assert.deepEqual(leftOver(Object.assign(orderList("q", [cars]), { about: "Furnished cars" }), { ...calc, source: "cars", columns: ["price"] }, "the furnished one"), ["furnished"], "a table with kinds of rows: still asked");
  const w = { source: "cars", columns: ["price"], stats: ["mean"], group: null, where: [{ column: "fuel", is: "=", value: "petrol" }], by: "mean" }, choices = wordChoices(orderList("q", [cars]), w), out = { words: [{ word: "electric", means: "fuel = electric" }] };
  assert.deepEqual(readWords(w, ["electric"], choices, out, "the petrol cars, not the electric cars").unknown, []);
  assert.deepEqual(readWords(w, ["electric"], choices, out, "the petrol and electric cars").unknown, ["electric"]);
  const a = { id: "a", title: "Share", rows: 2, columns: [col("rank", [1, 2]), col("pct", [40, 50])] }, b = { id: "b", title: "Sorted", rows: 2, columns: [col("county", ["Oslo - Oslove", "Bergen"]), col("pct", [40, 50])] };
  assert.match(read({ column: "pct", table: 1 }, "What is the mean pct in Oslo?", [a, b]).fault, /names “oslo”, which stands in table 2 \(column county\)/);
});
test("rows or what a column adds up to, every value of a column, a kind that is asked for, and endings (2026-12-24)", () => {
  const loans = { id: "loans", title: "Library loans", rows: 3, columns: [col("title", ["A", "B", "C"]), col("reader", ["children", "adults"]), col("year", [2023, 2024]), col("loans", [88, 64, 41]), col("fine", [1.25, 2])] }, list = orderList("q", [loans]);
  const calc = { source: "loans", columns: [], stats: ["count"], group: null, where: [], by: "count" }, cols = amounts(list, calc);
  assert.deepEqual(cols.map((c) => c.name), ["loans"], "no year and no amount of money");
  assert.deepEqual(amounts(list, { ...calc, by: "sum" }), []);
  assert.match(amountMessages(list, calc, cols, "How many were borrowed?")[1].content, /- rows: .*\n- loans: .*\n- none of these/);
  assert.equal(amountOf(cols, { count: "loans" }).name, "loans"); assert.equal(amountOf(cols, { count: "rows" }), null); assert.equal(amountOf(cols, null), null);
  const both = [{ column: "reader", is: "=", value: "children" }, { column: "reader", is: "=", value: "adults" }];
  assert.deepEqual(read({ column: "loans", where: both }, "What is the average number of loans?", [loans]).calc.where, [], "all kinds are no filter");
  assert.match(read({ do: "count", column: "reader" }, "Which reader borrows the most?", [loans]).fault, /asks which reader/);
  assert.match(read({ do: "value", column: "reader", pick: "highest" }, "Which reader borrows the most?", [loans]).fault, /per is reader/);
  const rode = { source: "k", columns: ["n"], stats: ["sum"], group: null, where: [{ column: "kleur", is: "=", value: "rood" }], by: "sum" }, k = orderList("q", [{ id: "k", title: "K", rows: 4, columns: [col("kleur", ["rood", "zwart"]), col("n", [1, 2])] }]);
  assert.deepEqual(guessed(k, rode, { limits: ["rode"] }, "Hoeveel rode zijn er verkocht?"), [], "rode is rood in a Dutch question");
  assert.equal(ORDER_SCHEMA.properties.n.default, 1);
});
test("a moment of a run, a mean nobody asked for, a row that says what a name is, a question about nothing (2026-12-24)", () => {
  const sim = { id: "sim", title: "Run", rows: 4, columns: [col("time", [0, 1, 2, 3]), col("water", [10, 40, 30, 20])] }, k = { id: "k", title: "Constants", rows: 2, columns: [col("name", ["saving_rate", "growth"]), col("value", [0.2, 0.03]), col("doc", ["Share of output saved", "Growth of the population"])], records: { names: ["name", "value", "doc"], rows: [["saving_rate", 0.2, "Share of output saved"], ["growth", 0.03, "Growth of the population"]] } };
  const at = (q, o = {}) => read({ do: "value", column: "water", ...o }, q, [sim]);
  assert.deepEqual(at("How much water is there at the end of the run?").calc.where, [{ column: "time", is: "=", value: 3 }]);
  assert.deepEqual(at("How much water was there at the start?", { where: [{ column: "time", is: "=", value: "0" }] }).calc.where, [{ column: "time", is: "=", value: 0 }]);
  assert.match(at("What is the water?", { do: "mean" }).fault, /does not ask for an average/); assert.ok(at("What is the water on average?", { do: "mean" }).calc);
  const q = "what is the share of output saved", list = orderList(q, [k]), calc = { source: "k", columns: ["value"], stats: [], group: null, where: [{ column: "name", is: "=", value: "saving_rate" }], by: "value" };
  assert.match(orderMessages(list, q)[1].content, /a row with words of the question: name = saving_rate, value = 0.2/);
  assert.deepEqual(guessed(list, calc, { limits: ["share", "saved"] }, q), []); assert.deepEqual(leftOver(list, calc, q), []);
  assert.ok(vague("how much is it") && vague("What is the value?") && !vague("How much is the water?"));
});
test("a column with a name of one letter is named", () => {
  const t = { id: "t", title: "Run", rows: 2, columns: [col("c", [1, 2]), col("value", [3, 4])] }, list = orderList("q", [t]);
  assert.ok(!vague("What is the [C] at the end of the run?", list)); assert.ok(vague("What is the value?", list));
});
test("a limit in the words of the table is a condition", () => {
  assert.match(read({ do: "max", limits: ["petrol"], pick: "highest" }, "What is the highest price of the gasoline ones?").fault, /limits names “petrol”, which stands in the column fuel/);
});
test("a total row, words the model does not have (2026-12-24)", () => {
  const rows = [["Adelie", 152], ["Gentoo", 124], ["Chinstrap", 68], ["(total)", 344]];
  const t = { id: "count.table", title: "Penguins per species", rows: 4, columns: [col("species", rows.map((r) => r[0])), col("count", rows.map((r) => r[1]))], records: { names: ["species", "count"], rows } };
  const r = (q, o) => read({ do: "sum", column: "count", ...o }, q, [t]).calc;
  assert.deepEqual([r("What is the total count?").by, r("What is the total count?").where], ["value", [{ column: "species", is: "=", value: "(total)" }]]);
  assert.deepEqual(r("What is the average count?", { do: "mean" }).where, [{ column: "species", is: "not", value: "(total)" }]);
  assert.equal(totalRow({ source: { records: { names: ["a", "b"], rows: [["x", 6], ["y", 1], ["z", 2], ["w", 3]] } } }, "b"), null, "a figure that happens to be the sum of the others");
  const list = orderList("q", [t]);
  assert.deepEqual(notInData(list, "What was the score of the final?"), ["score", "final"]);
  assert.deepEqual(notInData(list, "How many penguins are there?"), []); assert.deepEqual(notInData(list, "how much is it"), []); assert.deepEqual(notInData(list, "How much did they do?", ["did"]), []);
});
test("the end of a run, a kind that is named, columns of another table (2026-12-25)", () => {
  const sim = { id: "sim", title: "Run", rows: 4, columns: [col("time", [0, 1, 2, 3]), col("water", [10, 40, 30, 20]), col("total_caught", [0, 5, 9, 12])] }, at = (q, o = {}) => read({ do: "max", column: "water", pick: "highest", ...o }, q, [sim]).calc;
  assert.deepEqual([at("What is the water at the end of the run?").by, at("What is the water at the end of the run?").where], ["value", [{ column: "time", is: "=", value: 3 }]]);
  assert.equal(at("What is the highest water at the end of the run?").by, "row", "the highest is asked");
  assert.deepEqual(at("How much was caught in total after 3 years?", { do: "sum", column: "total_caught", pick: "all", where: [{ column: "time", is: ">", value: "3" }] }).where, [{ column: "time", is: "=", value: 3 }], "nothing lies beyond the last moment");
  const rows = [["new", 1, 5], ["new", 2, 6], ["new", 3, 7], ["loyal", 1, 1], ["loyal", 2, 2], ["loyal", 3, 4]], kinds = { id: "k", title: "Month by month", rows: 6, columns: [col("state", ["new", "loyal"]), col("period", [1, 2, 3]), col("people", [5, 6, 7, 1, 2, 4])], records: { names: ["state", "period", "people"], rows } };
  const last = (o) => read({ do: "value", column: "people", ...o }, "What is the value of loyal at the last period?", [kinds]).calc;
  assert.deepEqual(last({ where: [{ column: "state", is: "=", value: "loyal" }] }).where, [{ column: "state", is: "=", value: "loyal" }, { column: "period", is: "=", value: 3 }]);
  assert.deepEqual(read({ do: "sum", column: "people" }, "How many people after 2 period", [kinds]).calc.where, [{ column: "period", is: "=", value: 2 }]);
  const m = { id: "m", title: "Metrics", rows: 4, columns: [col("set", ["train", "test"]), col("metric", ["accuracy", "recall"]), col("value", [1, 0.95, 0.9, 0.8])] };
  assert.deepEqual(read({ column: "value", per: "set", pick: "highest", where: [{ column: "metric", is: "=", value: "accuracy" }] }, "what's the accuracy on the test set, not the training set", [m]).calc.where, [{ column: "metric", is: "=", value: "accuracy" }, { column: "set", is: "=", value: "test" }]);
  const near = { id: "near", title: "Nearest", rows: 2, columns: [col("shop_no", [1, 2]), col("nearest_km", [3, 8])] }, shops = { id: "shops", title: "Shops", rows: 2, columns: [col("shop", ["Rotterdam", "Leiden"]), col("lon", [4.4, 4.5])] };
  assert.match(read({ do: "value", column: "lon", where: [{ column: "shop", is: "=", value: "Rotterdam" }] }, "What is nearest km for shop Rotterdam?", [shops, near]).fault, /nearest_km, which stands in table 2/);
  assert.deepEqual(read({ do: "value", column: "shop", where: [{ column: "shop", is: "=", value: "Leiden" }] }, "What is a good recipe for Leiden?", [shops]), { none: true });
  assert.equal(read({ do: "count", column: "brand" }, "How many kinds of brands are there?").calc.by, "different");
});
test("words that need no question back, and those that do (2026-12-25)", () => {
  const list = orderList("q", [cars]), calc = { source: "cars", columns: ["price"], stats: ["mean"], group: null, where: [], by: "mean" };
  assert.deepEqual(leftOver(list, { ...calc, where: [{ column: "mileage", is: ">", value: 73.7 }] }, "How many cars have a mileage above 73.7?"), []);
  assert.deepEqual(leftOver(list, calc, "What is the average milleage in this table (x 1000 euros)?"), [], "a slip and a unit");
  assert.deepEqual(leftOver(list, calc, "What is the average price in the north?"), ["north"], "another word is no slip");
  const read1 = (role, q, w) => readWords(calc, [w], [], { words: [{ word: w, means: role }] }, q);
  assert.deepEqual(read1("what is calculated", "What is deaths per 10000 for Lambeth?", "10000").unknown, ["10000"], "a rate the table does not hold");
  assert.deepEqual(read1("what is calculated", "What do 10000 cost?", "10000").unknown, []);
  const q = { id: "q", title: "Queues", rows: 2, columns: [col("name", ["a", "b"]), col("mean_queue", [1, 2]), col("max_queue", [8, 19])] }, ql = orderList("q", [q]);
  assert.deepEqual(doubles(ql, { source: "q", columns: ["max_queue"], by: "row", top: { rank: "highest" }, where: [] }, null, "What was the longest queue at b?"), []);
  assert.deepEqual(doubles(ql, { source: "q", columns: ["mean_queue"], by: "value", where: [] }, null, "What was the queue at b?"), ["mean_queue", "max_queue"]);
});
test("how many at a moment, a row by its name, a column by its label, two moments (2026-12-25)", () => {
  const lab = (c, label) => ({ ...c, label });
  const series = { id: "series", title: "Year by year", rows: 4, columns: [col("period", [0, 1, 2, 3]), col("year_1", [1000, 0, 5, 6]), col("graduated", [0, 10, 40, 78])] }, matrix = { id: "matrix", title: "Year by year", rows: 2, columns: [col("from", ["year_1", "graduated"]), col("year_1", [0.1, 0]), col("graduated", [0, 1])] }, s = [series, matrix];
  const count = (q, o = {}) => read({ do: "count", column: "graduated", table: 2, ...o }, q, s).calc;
  assert.deepEqual([count("How many are graduated at the end?").source, count("How many are graduated at the end?").by, count("How many are graduated at the end?").where], ["series", "value", [{ column: "period", is: "=", value: 3 }]]);
  assert.deepEqual(count("How many are year 1 at the start?").where, [{ column: "period", is: "=", value: 0 }]);
  assert.deepEqual(count("how many are gradduated after 2 period").where, [{ column: "period", is: "=", value: 2 }]);
  assert.equal(count("How many rows are there?").by, "count", "a plain count stays one");
  const rows = [["new", 1, 5], ["new", 2, 6], ["new", 3, 7], ["loyal", 1, 1], ["loyal", 2, 2], ["loyal", 3, 4]], kinds = { id: "k", title: "Month by month", rows: 6, columns: [col("state", ["new", "loyal"]), col("period", [1, 2, 3]), col("value", [5, 6, 7, 1, 2, 4])], records: { names: ["state", "period", "value"], rows } };
  const sum = (q) => read({ do: "sum", column: "value", where: [{ column: "state", is: "=", value: "loyal" }] }, q, [kinds]).calc;
  assert.equal(sum("How many are loyal at the end?").by, "value"); assert.equal(sum("What is the total of loyal at the end?").by, "sum");
  const k = { id: "k", title: "Constants", rows: 3, columns: [col("name", ["mean_strength", "sensitivity", "z"]), col("value", [150, 0.95, 3]), col("doc", ["Mean strength (kN)", "Chance a sick person tests positive", "Other"])] };
  assert.deepEqual(read({ do: "value", column: "mean_strength" }, "How big is the mean strength?", [k]).calc, { source: "k", columns: ["value"], stats: [], group: null, where: [{ column: "name", is: "=", value: "mean_strength" }], by: "value" });
  assert.deepEqual(read({ do: "value", column: "value", where: [{ column: "name", is: "=", value: "sensitivity" }, { column: "value", is: "=", value: "0.95" }] }, "what is the chaance a sick person tests positive", [k]).calc.where, [{ column: "name", is: "=", value: "sensitivity" }]);
  const sim = { id: "sim", title: "sim", rows: 4, columns: [col("time", [0, 10, 30, 40]), lab(col("balance_high", [0, 5, 9, 20]), "Balance at the high rate [€]"), lab(col("deposited", [0, 1, 3, 4]), "Money deposited [€]")] };
  assert.deepEqual(read({ do: "value", column: "balance_high" }, "What is the money deposited at the end of the run?", [sim]).calc.columns, ["deposited"]);
  assert.deepEqual(read({ do: "value", column: "deposited", where: [{ column: "name", is: "=", value: "deposited" }] }, "What is the money deposited at the end of the run?", [sim]).calc.where, [{ column: "time", is: "=", value: 40 }], "a condition that only names the column");
  const two = (q) => read({ do: "value", column: "deposited", where: [{ column: "time", is: "=", value: "30" }] }, q, [sim]);
  assert.deepEqual(two("How much is deposited at year 30, and how much at the end?").also.where, [{ column: "time", is: "=", value: 40 }]);
  assert.equal(two("How much is deposited at year 30?").also, undefined);
  const list = orderList("q", [sim]);
  assert.ok(!vague("What is the [time] at the start?", list)); assert.deepEqual(notInData(list, "How many goals were deposited?", ["goals"]), ["goals"]);
});
test("a table by its name, a constant by its description, which of all kinds (2026-12-25)", () => {
  const res = { id: "resources", title: "Resources", rows: 3, columns: [col("name", ["till", "belt", "door"]), col("capacity", [1, 2, 3])] }, proc = { id: "processes", title: "Processes", rows: 11, columns: [col("step", ["a", "b"]), ...Array.from({ length: 45 }, (_, i) => col(`rows_${i}`, [1, 2]))] };
  const count = (q, table = 1) => { const list = orderList(q, [proc, res]); return readOrder(list, { do: "count", table, column: "", per: "", limits: [], where: [], pick: "all", n: 1, or: "" }, q); };
  for (const q of ["How many rows does the table “resources” have?", "How many rows does “Resources” have?", "how many rows does the resources table have", "Hoeveel rijen heeft de tabel “resources”?", "How many rows does the table “resorces” have?"]) assert.equal(count(q).calc?.source, "resources", q);
  assert.match(count("How many rows does the table “clients” have?").fault, /no table “clients”/);
  assert.equal(count("How many rows are there?").calc.source, "processes");
  const k = { id: "k", title: "Constants", rows: 3, columns: [col("name", ["ultimate", "v", "tau"]), col("value", [200, 0.9, 20]), col("doc", ["Ultimately recoverable oil (Gbarrel)", "Accelerator: investment per euro", "Time constant of an open cup"])], records: { names: ["name", "value", "doc"], rows: [["ultimate", 200, "Ultimately recoverable oil (Gbarrel)"], ["v", 0.9, "Accelerator: investment per euro"], ["tau", 20, "Time constant of an open cup"]] } };
  const where = (q, w = [], o = {}) => read({ do: "value", column: "value", where: w, ...o }, q, [k]).calc?.where;
  assert.deepEqual(where("What is the ultimately recoverable oil in this model?"), [{ column: "name", is: "=", value: "ultimate" }]);
  assert.deepEqual(where("what is the acccelerator in this model", [{ column: "name", is: "=", value: "tau" }], { per: "name" }), [{ column: "name", is: "=", value: "v" }]);
  assert.deepEqual(where("What is the time constant of an open cup?", [{ column: "name", is: "=", value: "tau" }, { column: "value", is: "=", value: "20" }, { column: "doc", is: "=", value: "Time constant of an open cup" }]).filter((f) => f.column === "value"), [], "the figure itself is no condition");
  assert.deepEqual(where("What is the shoe size?"), [], "a row that does not say it is not chosen");
  const r = { id: "r", title: "Income", rows: 4, columns: [col("level", ["country", "town"]), col("income", [1, 2, 3, 4])] };
  const which = (q) => read({ do: "mean", column: "income", per: "level", pick: "highest", where: [{ column: "level", is: "=", value: "country" }] }, q, [r]).calc;
  assert.deepEqual([which("Which level has the highest average income?").group, which("Which level has the highest average income?").where], ["level", []]);
});
test("a figure for words that stand nowhere: which words, and what is asked about them (owner, 2026-12-25)", () => {
  const sim = { id: "sim", title: "sim", rows: 3, records: { names: ["time", "rabbits", "foxes"], rows: [[0, 3, 1], [1, 4, 2], [2, 5, 3.4567]] }, columns: [col("time", [0, 1, 2]), col("rabbits", [3, 4, 5], { label: "Rabbits in the field" }), col("foxes", [1, 2, 3.4567], { label: "Foxes around the field" })] };
  const go = (q) => { const list = orderList(q, [sim]), calc = readOrder(list, order({ do: "value", column: "foxes", where: [{ column: "time", is: "=", value: "2" }], limits: ["end"] }), q).calc; return [list, calc, strangeWords(list, calc, q, leftOver(list, calc, q))]; };
  const owls = "How many owls are there at the end?", [list, calc, words] = go(owls);
  assert.deepEqual(words, ["owls"]); assert.deepEqual(strangeWords(list, calc, owls, ["owls"], ["Owls"]), []);
  assert.deepEqual(go("How many foxes are there at the end?")[2], []);
  assert.deepEqual(go("How many foxes roam around at the end?")[2], ["roam"]);
  assert.ok(namesFigure(list, calc, "How many foxes roam around at the end?") && !namesFigure(list, calc, owls));
  assert.equal(figureName(list, calc), "foxes (Foxes around the field)");
  assert.match(aboutMessages(list, calc, ["owls", "live"], owls)[1].content, /figure of: foxes \(Foxes around the field\)\.\nThe question has “owls”, “live”, which/);
  // the rows it counts are named, or a town that is there would make "live" another thing; the moment of a run is not
  assert.ok(!/only where/.test(aboutMessages(list, calc, words, owls)[1].content));
  const count = { source: "cars", columns: [], stats: ["count"], where: [{ column: "brand", is: "=", value: "Fiat" }] }, lc = orderList("q", [cars]);
  assert.match(aboutMessages(lc, count, ["vehicles"], "How many vehicles are Fiats?")[1].content, /figure of: how many rows the table “Cars” has where brand = Fiat\. A row is, for example: brand Fiat, fuel petrol,/);
  assert.match(aboutMessages(lc, { ...count, columns: ["price"], stats: ["mean"] }, ["wage"], "q")[1].content, /figure of: price in the table “Cars”, only where brand = Fiat\./);
  assert.equal(figureName(lc, count), "", "a condition is not what is counted");
  // a row with its name and a text says what the figure is
  const k = { id: "k", title: "Constants", rows: 2, columns: [col("name", ["start_fuel", "g"]), col("value", [9000, 9.81]), col("doc", ["Fuel at launch (kg)", "Gravity"])], records: { names: ["name", "value", "doc"], rows: [["start_fuel", 9000, "Fuel at launch (kg)"], ["g", 9.81, "Gravity"]] } };
  const q = "How much propellant is there?", l = orderList(q, [k]), c = { source: "k", by: "value", columns: ["value"], stats: [], where: [{ column: "name", is: "=", value: "start_fuel" }] };
  assert.equal(figureName(l, c), "start_fuel: Fuel at launch (kg)");
});
test("a unit of the figure and a slip in the word for a statistic are not strange (owner, 2026-12-25)", () => {
  const t = { id: "t", title: "Table", rows: 2, columns: [col("capacity_gw", [1, 2]), col("mean_mass_g", [3, 4]), col("level", [1, 2], { label: "Level [mg/l]" })] };
  const go = (q, column) => { const list = orderList(q, [t]); return strangeWords(list, { source: "t", columns: [column], stats: ["mean"], where: [] }, q); };
  assert.deepEqual(go("How many gigawatts were there?", "capacity_gw"), []);
  assert.deepEqual(go("How many grams is it?", "capacity_gw"), ["grams"], "not the unit of this figure");
  assert.deepEqual(go("Hoeveel gram is het?", "mean_mass_g"), []); assert.deepEqual(go("How many milligrams of owls?", "level"), ["owls"]);
  assert.deepEqual(go("what is the aveerage level", "level"), []); assert.deepEqual(go("How large is the standard deviation of the level?", "level").filter((w) => /standard|deviation/.test(w)), []);
});
test("“most” names no thing that the data could lack, and a weighted mean is not a plain one (2027-01-01)", () => {
  const t = { id: "t", title: "Penguins", rows: 2, columns: [col("island", ["Biscoe", "Dream"]), col("count", [168, 124])] };
  const go = (q) => strangeWords(orderList(q, [t]), { source: "t", columns: ["count"], stats: [], where: [], by: "value" }, q);
  assert.deepEqual(go("Which island has the most penguins?"), []); assert.deepEqual(go("Welk eiland heeft de meeste penguins?").filter((w) => /mee?st/.test(w)), []);
  assert.deepEqual(go("Which island has the most owls?"), ["owls"]); assert.deepEqual(go("How many forest penguins are there?"), ["forest"]);
  const all = { id: "nl", title: "The Netherlands", rows: 3, columns: [col("income", [1, 2, 3])] }, one = { id: "w", title: "Country, weighted", rows: 1, columns: [col("income", [2.5])] };
  const r = (o, q) => read({ column: "income", ...o }, q, [all, one]);
  assert.match(r({ do: "mean" }, "What is the mean income, weighted by households?").fault, /weighted mean/); assert.match(r({ do: "mean" }, "Wat is het gemiddelde income, gewogen naar huishoudens?").fault, /weighted mean/);
  assert.equal(r({ do: "value", table: 2 }, "What is the mean income, weighted by households?").calc.source, "w");
  assert.deepEqual(r({ do: "value", table: 2, where: [{ column: "income", is: "=", value: "2.5" }] }, "What is the mean income, weighted by households?").calc.where, [], "the figure itself, in a table of one row, limits nothing");
  for (const q of ["What is the plain average income, not weighted?", "What is the unweighted mean income?", "What is the mean income?"]) assert.ok(r({ do: "mean" }, q).calc, q);
});
test("a total is not steered to a setting with one row (owner, 2027-01-01)", () => {
  const table = (id, names, rows) => ({ id, title: id, rows: rows.length, records: { names, rows }, columns: names.map((n, j) => col(n, [...new Set(rows.map((r) => r[j]))])) });
  const firms = table("firms", ["node", "backlog_cost"], [["shop", 1], ["factory", 1]]), chain = table("chain", ["node", "time", "cost"], [["shop", 1, 5], ["shop", 2, 6], ["factory", 1, 700], ["factory", 2, 86]]);
  const go = (o, q) => read({ table: 2, column: "cost", where: [{ column: "node", is: "=", value: "factory" }], limits: ["factory"], ...o }, q, [firms, chain]);
  const r = go({ do: "sum" }, "how much did the factory's stock and backlog cost it over the whole game");
  assert.deepEqual([r.calc?.source, r.calc?.columns, r.calc?.stats], ["chain", ["cost"], ["sum"]], r.fault);
  assert.match(go({ do: "value" }, "What is the backlog cost of the factory?").fault, /names the column backlog_cost/, "one figure: the setting is meant");
  assert.match(go({ do: "sum", where: [], limits: [] }, "What is the total backlog cost?").fault, /names the column backlog_cost/, "all firms: there is something to add up");
});
test("which cell a number of a written answer comes from (owner, 2026-12-25)", () => {
  const t = { id: "sim", title: "sim", rows: 3, columns: [col("time", [0, 1, 2]), col("a_first", [5, 3.4567, 1]), col("a_second", [4, 2, 3.4567])], records: { names: ["time", "a_first", "a_second"], rows: [[0, 5, 4], [1, 3.4567, 2], [2, 1, 3.4567]] } };
  const [top, next] = cellsWith(orderList("q", [t]), numbersIn("3.46")[0], "The pressure, a_second at the end, is 3.46.");
  assert.deepEqual([top.calc.columns, top.calc.where, top.sure], [["a_second"], [{ column: "time", is: "=", value: 2 }], true]); assert.deepEqual(next.calc.columns, ["a_first"]);
  assert.equal(cellsWith(orderList("q", [t]), numbersIn("It is 3.457.")[0], "").length, 2, "3.457 is not only 3457"); assert.equal(cellsWith(orderList("q", [t]), numbersIn("346%")[0], "").length, 2);
  assert.deepEqual(cellsWith(orderList("q", [t]), numbersIn("99")[0], ""), []);
});
test("can a word mean a value: asked with the other values (owner, 2026-12-25)", () => {
  const many = { id: "m", title: "Many", rows: 30, columns: [col("town", Array.from({ length: 30 }, (_, i) => `Town ${i}`))] }, l = orderList("q", [cars, many]);
  const ask = (source, word, column, value) => sameMessages(l, { source }, word, { column, value })[1].content;
  assert.match(ask("cars", "petrol-driven", "fuel", "petrol"), /^A table has a column “fuel” with: .*petrol.*\.\nCan a person who says “petrol-driven” mean “petrol” in that column,/);
  const long = ask("m", "x", "town", "Town 25"); assert.match(long, /Town 0, .*Town 25, …\./); assert.equal(long.match(/with: (.*), …/)[1].split(", ").length, 12, "a long column is cut, the value itself stays");
});
test("the question names another number column than the order (2026-12-26)", () => {
  const t = { id: "gardens", title: "Gardens", rows: 2, columns: [col("crop", ["potatoes", "beans"]), col("yield_kg", [84, 22]), col("water_litre", [410, 260]), col("rent", [95, 60], { label: "Rent [€/year]" }), col("year", [2024, 2025])] };
  const go = (q, column, more = {}) => { const list = orderList(q, [t]); list.title = more.title; return otherNamed(list, { source: "gardens", columns: [column], stats: ["sum"], by: "sum", where: more.where ?? [], group: more.group ?? null }, q); };
  assert.deepEqual(go("How much water did the spuds get in total?", "yield_kg"), ["water_litre"]);
  assert.deepEqual(go("How many litres did the potatoes get?", "yield_kg"), ["water_litre"], "by its unit");
  assert.deepEqual(go("How many euros is it?", "yield_kg"), ["rent"], "by the unit in its readable name");
  assert.deepEqual(go("How much water did the potatoes get?", "water_litre"), []);
  assert.deepEqual(go("What was the yield per litre of water?", "yield_kg"), [], "the column of the order is named as well");
  assert.deepEqual(go("How many potatoes were harvested in total?", "yield_kg"), []);
  assert.deepEqual(go("How many were harvested with more than 300 litres of water?", "yield_kg", { where: [{ column: "water_litre", is: ">", value: 300 }] }), [], "it is a condition");
  assert.deepEqual(go("How high is the water?", "yield_kg", { title: "Water in the garden" }), [], "what the whole model is about");
  assert.deepEqual(go("How many rent?", "yield_kg", { title: "Rent and yield" }), ["rent"], "a name in full counts also when the title has it");
  assert.deepEqual(go("What was the yield in total after 60 litres?", "yield_kg"), []);
  assert.deepEqual(go("How much came off after 60 litres?", "yield_kg"), [], "a unit behind a number is a limit");
  assert.deepEqual(go("How much was it in the last year?", "yield_kg"), [], "a moment is no figure");
});
test("a new question is not the choice that was asked for, and a count in words limits nothing", () => {
  assert.equal(chosen("Welk type is Utrecht?", ["provincie = Groningen", "provincie = Utrecht"]), -1);
  assert.equal(chosen("Utrecht", ["provincie = Groningen", "provincie = Utrecht"]), 1);
  const q = "Welke drie merken zijn het duurst?", three = read({ do: "max", per: "brand", pick: "highest", n: 3 }, q);
  assert.equal(three.calc.top.n, 3); assert.ok(!leftOver(orderList(q, [cars]), three.calc, q).includes("drie"));
  assert.ok(leftOver(orderList(q, [cars]), { ...three.calc, top: { ...three.calc.top, n: 2 } }, q).includes("drie"));
});
test("a column named with its label, as the list shows it", () => {
  assert.deepEqual(read({ column: "price = Price [EUR]" }, "What do these cars cost on average?").calc.columns, ["price"]);
});
test("a no about a word is asked once more in other words (2026-12-26)", () => {
  const list = orderList("q", [cars]), calc = { source: "cars", columns: ["price"], stats: ["mean"], where: [] };
  assert.match(wordMessage(list, calc, "wage", "q")[1].content, /\nThe word “wage” stands nowhere in the data\. Can “wage” be/);
});
test("which kind a named row is: the text in its row", () => {
  const go = (q, o) => readOrder(orderList(q, [cars]), order(o), q), fiat = { do: "value", column: "fuel", where: [{ column: "brand", is: "=", value: "Fiat" }] };
  const r = go("Which fuel is the Fiat?", fiat);
  assert.deepEqual([r.calc?.by, r.calc?.columns, r.calc?.where.map((f) => f.value)], ["value", ["fuel"], ["Fiat"]], r.fault);
  assert.ok(go("Welke fuel is de Fiat?", fiat).calc);
  assert.match(go("Which brand is sold most?", { do: "value", column: "brand", where: [] }).fault, /not how many rows/);
  assert.match(go("Which fuel has the highest price?", { ...fiat }).fault, /not how many rows/, "a row the question does not name");
});
test("rows per kind: the kind itself as the column, and a kind left from the question before", () => {
  const go = (q, o) => readOrder(orderList(q, [cars]), order(o), q);
  const most = go("Which fuel has the most cars?", { do: "count", column: "fuel", per: "fuel", pick: "highest" });
  assert.deepEqual([most.calc?.by, most.calc?.group, most.calc?.top?.rank], ["count", "fuel", "highest"], most.fault);
  const each = go("How many cars are there per fuel?", { do: "count", column: "", per: "fuel", where: [{ column: "fuel", is: "=", value: "petrol" }] });
  assert.deepEqual([each.calc?.group, each.calc?.where], ["fuel", []], each.fault);
});
test("an empty field written as two quotes is empty, and a name in quotes is the name", () => {
  const go = (q, o) => readOrder(orderList(q, [cars]), order(o), q);
  const n = go("How many cars are electric?", { do: "count", column: '""', per: '""', or: "''", where: [{ column: '"fuel"', is: "=", value: "electric" }] });
  assert.deepEqual([n.calc?.by, n.calc?.group, n.calc?.where], ["count", null, [{ column: "fuel", is: "=", value: "electric" }]], n.fault);
});
test("one other vowel in a long word: the same word in a sister language", () => {
  const birds = { id: "penguins", title: "Palmer penguins", rows: 344, columns: [col("species", ["Adelie", "Gentoo"]), col("body_mass_g", [3000, 4000])] }, calc = { source: "penguins", columns: [], stats: ["count"], group: "species", where: [], by: "count" };
  for (const q of ["Hoeveel pinguïns zijn er?", "Hoeveel pinguins zijn er?"]) assert.deepEqual(leftOver(orderList(q, [birds]), calc, q), [], q);
  assert.deepEqual(leftOver(orderList("How many puffins are there?", [birds]), calc, "How many puffins are there?"), ["puffins"]);
});
test("one row, and the question names none of its figures: all of them", () => {
  const week = { id: "week.data", title: "Average working week, hours", rows: 1, columns: [col("now", [32.0445]), col("longer", [0])] }, calc = { source: "week.data", columns: ["longer"], stats: [], group: null, where: [], by: "value" };
  const all = (q, c = calc, s = week) => wholeRow(orderList(q, [s]), c, q);
  assert.deepEqual(all("What is the average working week?"), ["now", "longer"]);
  assert.deepEqual(all("What is the average working week now?", { ...calc, columns: ["now"] }), []);
  assert.deepEqual(all("How much longer is the working week?"), []);
  assert.deepEqual(all("What is the average working week?", calc, { ...week, rows: 2 }), []);
  assert.deepEqual(all("What is the average working week?", { ...calc, by: "mean", stats: ["mean"] }), ["now", "longer"]);
  assert.deepEqual(all("What is the average working week?", { ...calc, by: "count", stats: ["count"] }), []);
});
test("a total that finds one setting points at the figure the question names (owner, 2027-01-01)", () => {
  const nodes = ["factory", "retailer"], rec = (names, rows) => ({ records: { names, rows } });
  const firms = { id: "firms.data", title: "Firms", rows: 2, columns: [col("node", nodes), col("holding_cost", [0.5]), col("backlog_cost", [1])], ...rec(["node", "holding_cost", "backlog_cost"], [["factory", 0.5, 1], ["retailer", 0.5, 1]]) };
  const played = { id: "chain.summary", title: "52 weeks of the beer game", rows: 2, again: [col("supplier", nodes)], columns: [col("cost", [786, 292])], ...rec(["supplier", "cost"], [["factory", 786], ["retailer", 292]]) };
  const order = (column, per) => ({ do: "sum", table: 1, column, per, limits: ["factory"], where: [{ column: "node", is: "=", value: "factory" }], pick: "none", n: 1, or: "" });
  const ask = (q, column, per, list = [firms, played]) => readOrder(orderList(q, list), order(column, per), q);
  const q = "how much did the factory's stock and backlog cost it over the whole game";
  for (const per of ["node", ""]) assert.match(ask(q, "holding_cost", per).fault, /use cost of table 2 \(“52 weeks of the beer game”, where supplier = factory\)/);
  const open = { ...played, id: "open.summary", title: "The same chain, when everyone sees the sales" };
  assert.doesNotMatch(ask(q, "holding_cost", "node", [firms, open, played]).fault, /table 2/); // the title with the words of the question
  const again = readOrder(orderList(q, [firms, played, { ...open, columns: [col("supplier", nodes), ...open.columns], again: [] }]), { ...order("cost", "supplier"), table: 2, where: [{ column: "supplier", is: "=", value: "factory" }] }, q); // a column that the list leaves out
  assert.deepEqual([again.calc?.source, again.calc?.columns, again.calc?.where?.[0]?.column], ["chain.summary", ["cost"], "supplier"], again.fault);
  assert.equal(ask("what is the total holding cost of the factory", "holding_cost", "").fault, undefined); // named in full
  assert.equal(ask(q, "holding_cost", "", [firms]).fault, undefined); // no other table to point at
});
