// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// Which statistic of which column a question asks for (calc-once.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { asksFigure, orderList, orderMessages, readOrder, doubles, chosen, findValue, filterWhere, filterText, leftOver, wordChoices, readWords, rowChoices, guessed, baseless } from "../calc-order.js";
import { aggregateParams, figuresOf } from "../calc-once.js";

const col = (name, values, extra = {}) => ({ name, label: "", number: values.every((v) => typeof v === "number"), values: [...new Set(values)], all: true, ...extra });
const cars = { id: "cars", title: "Cars", rows: 4, columns: [col("brand", ["Fiat", "BMW", "Volvo"]), col("fuel", ["petrol", "electric"]), col("build_year", [2015, 2018, 2021]), col("price", [5000, 20000, 41000]), col("price_new", [15000, 40000, 60000]), col("mileage", [10000, 90000])] };
const flats = { id: "flats", title: "Flats", rows: 3, columns: [col("street", ["Elm Street", "Main Street"]), col("rent", [800, 1200])] };
const order = (o) => ({ do: "mean", table: 1, column: "price", per: "", limits: [], where: [], pick: "all", n: 1, or: "", ...o });
const read = (o, q, s = [cars]) => readOrder(orderList(q, s), order(o), q);

test("which questions ask for a figure", () => {
  for (const q of ["What do these cars cost on average?", "how expensive is the Fiat", "Which car is the cheapest?", "And how many are electric?", "wat kosten deze auto's gemiddeld", "Hoe duur is de Fiat?", "In welke straat is de huur het hoogst?", "average rent please"]) assert.ok(asksFigure(q), q);
  for (const q of ["Make a chart of the price", "How do I add a column?", "how can I save this", "Hoe kan ik dit opslaan?", "Explain this model"]) assert.ok(!asksFigure(q), q);
});
test("the list holds the names, the kinds and the range, and stays short", () => {
  const list = orderList("What does a Volvo cost?", [cars, flats]), text = orderMessages(list, "What does a Volvo cost?")[1].content;
  assert.match(text, /Table 1: “Cars” \(4 rows\)/); assert.match(text, /- brand \(text: Volvo, Fiat, BMW\)/, "the value the question names comes first"); assert.match(text, /- price \(number, 5000 to 41000\)/);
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
