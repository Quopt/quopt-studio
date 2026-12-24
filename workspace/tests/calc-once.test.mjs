// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// Which statistic of which column a question asks for (calc-once.js).
import assert from "node:assert/strict";
import { calculation, asksToCalculate, aggregateParams, figuresOf } from "../calc-once.js";

const col = (name, number = false) => ({ name, number });
const sales = { id: "sales", title: "Sales per shop", columns: [col("shop"), col("region"), col("unit_price", true), col("revenue", true)] };
const leden = { id: "leden", title: "Leden", columns: [col("naam"), col("leeftijd", true), col("woonplaats")] };
const huur = { id: "huur", title: "Huurwoningen", columns: [col("type_woning"), col("kamers", true), col("huur_per_maand", true)] };
const is = (q, want, src = [sales, leden], last = null) => { const { source, columns, stats, group } = calculation(q, src, last); assert.deepEqual([source, columns, stats, group ?? null], want, q); };
is("Calculate the standard deviation of revenue", ["sales", ["revenue"], ["std"], null]);
is("What is the average price per region?", ["sales", ["unit_price"], ["mean"], "region"]);
is("the average revenue and unit price per region", ["sales", ["revenue", "unit_price"], ["mean"], "region"]);
is("Bereken naast het gemiddelde ook de stdev van leeftijd", ["leden", ["leeftijd"], ["mean", "std"], null]);
is("Geef me de mediaan van de leeftijden van de leden", ["leden", ["leeftijd"], ["median"], null]);
is("gemiddelde huur per maand", ["huur", ["huur_per_maand"], ["mean"], null], [huur]); // "per maand" belongs to the name
is("wat is het minimum aantal kamers per type woning", ["huur", ["kamers"], ["min"], "type_woning"], [huur]);
is("and the variance?", ["sales", ["revenue"], ["variance"], null], [sales], { source: "sales", columns: ["revenue"] });
// A word without a place: the question asks for more, and it goes on as it always did.
for (const q of ["average revenue of shop North", "Which shop has the highest revenue?", "Total revenue in 2024", "Make a chart of the average revenue", "Forecast the total revenue", "Is the average revenue rising?", "What is the revenue of tea?", "Waarom is de gemiddelde leeftijd zo hoog?"]) assert.ok(calculation(q, [sales, leden]).none, q);
// No column named: never a silent choice between columns or tables.
assert.equal(calculation("Bereken de standaardafwijking", [sales, leden]).ask, "column");
assert.equal(calculation("Calculate the mean", [sales]).ask, "column");
is("Bereken de standaardafwijking", ["leden", ["leeftijd"], ["std"], null], [leden]);
assert.ok(calculation("the mean revenue", [sales, { ...sales, id: "copy", title: "Copy" }]).none, "the same column in two tables");
assert.ok(asksToCalculate("Bereken de som") && asksToCalculate("Please calculate the sum") && !asksToCalculate("What is the sum?"));

assert.deepEqual(aggregateParams({ columns: ["x"], stats: ["mean", "variance"], group: "g" }), { group_by: ["g"], aggregates: [{ fn: "mean", column: "x" }, { fn: "std", column: "x" }, { fn: "count", column: "x" }, { fn: "missing", column: "x" }] });
assert.deepEqual(figuresOf({ columns: ["x"], stats: ["variance"], group: null }, { schema: [{ name: "std_x" }, { name: "count_x" }, { name: "missing_x" }], rows: [[3, 4, 1]] }), [{ column: "x", stats: { variance: 9 }, count: 4, missing: 1 }]);
console.log("calc-once tests passed");
