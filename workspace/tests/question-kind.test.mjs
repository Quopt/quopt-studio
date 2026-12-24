// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// What a typed question is (question-kind.js): plain, calculate or build.
import assert from "node:assert/strict";
import { questionKind } from "../question-kind.js";

const tables = { sales: { columns: ["product", "revenue", "order_no"], rows: [["tea", 120, 501], ["bread", 80, 502], ["milk", 95, 503]] } };
const is = (kind, list) => { for (const q of list) { const k = questionKind(q, tables); assert.equal(k.kind, kind, `${q}: ${k.why}`); assert.ok(k.why); } };
is("plain", ["Which columns does this table have?", "How many rows are in the table?", "What is the revenue of milk?", "Give me the revenue of tea", "Show the first 5 rows",
  "Welke kolommen heeft deze tabel?", "Hoeveel rijen zijn er?", "Geef me de revenue van milk", "Toon de eerste 5 rijen", "What is this table about?", "Which product belongs to order 502?"]);
is("calculate", ["What is the average revenue?", "Calculate the standard deviation of revenue", "Bereken de standaardafwijking van revenue", "Wat is het gemiddelde van revenue?"]);
is("build", ["Make a report of the revenue per month", "Maak een rapport van de omzet per maand", "Remove the duplicates", "Haal de dubbele klanten eruit", "Which customers paid twice?", "Welke klanten betaalden te laat?",
  "Forecast the revenue", "Is there a trend in the revenue?", "What is the difference in revenue between tea and bread?", "We have two files. Which rows are in both?", ""]);
assert.equal(questionKind("What is the revenue of milk?", {}).kind, "build", "without the data it is in doubt");
console.log("question-kind tests passed");
