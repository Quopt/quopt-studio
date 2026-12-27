// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// Two different things in one question (one-question.js): asked for one at a time. In doubt it is one question.
import assert from "node:assert/strict";
import { twoQuestions } from "../one-question.js";

for (const q of ["How many penguins are on Biscoe and what is the mean weight on Dream?",
  "How many penguins are there? And what is their mean weight?",
  "What is the highest price and what is the lowest price?",
  "How many men and how many women are there?",
  "How many bikes were rented in 2020, and how many in 2021?",
  "How many penguins are there? And on Biscoe?",
  "Which island has the most penguins, how many males are there?",
  "What does this model do and how many steps does it have?",
  "Tell me how many penguins there are and which island is the largest",
  "How many loaves were sold on Monday and also what was the revenue on Sunday?",
  "Hoeveel pinguïns zijn er en wat is het gemiddelde gewicht?",
  "Hoeveel mannen zijn er en hoeveel vrouwen?",
  "Wat is de hoogste prijs? En wat is de omzet per maand?",
  "What is the unemployment rate now and what will it be in 2030?",
  "Welke stad heeft de meeste inwoners en hoeveel inwoners heeft Utrecht?",
  "What is the average price and give me the total revenue"]) assert.ok(twoQuestions(q), `two things: ${q}`);
for (const q of ["How much water is in the bath at minute 30, and how much at the end?",
  "Which island has the most penguins and how many are there?",
  "Which island has the most penguins and how many penguins are there?",
  "What is the average price and how is it calculated?",
  "What is the mean and the standard deviation of price?",
  "What is the difference between how many men and how many women there are?",
  "What types of customers do we have, going by how often they visit and what they spend?",
  "How does the price depend on how much rain falls and how many tourists come?",
  "When it rains, how many bikes are rented?",
  "Our customers left. Which ones should we call?",
  "How many cars are red and have four doors?",
  "What is a stock and what does that mean?",
  "In 2020, how many bikes were rented and returned?",
  "Welk eiland heeft de meeste pinguïns en hoeveel zijn het er?",
  "Hoeveel auto's zijn rood en hebben vier deuren?",
  "Wat is het verschil tussen hoeveel mannen en hoeveel vrouwen er zijn?",
  "What is the highest price and which car has it?",
  "What is the total of “500 beams: how often? and how many?”",
  "How many penguins are there, please? Thanks",
  "Hoeveel klanten zijn er in Den Haag en Ede?",
  "What is the mean weight for Biscoe and Dream?",
  "1",
  "Which month had the highest sales, and what was the figure?",
  "What do R0 and beta mean, and what are their values?",
  "Who are the top five customers and what did they buy?",
  "Is there a link between income and how many children people have?",
  "How many customers who bought bread also bought butter?"]) assert.equal(twoQuestions(q), null, `one thing: ${q}`);
assert.equal(twoQuestions("How many penguins are on Biscoe and what is the mean weight on Dream?")[0], "How many penguins are on Biscoe");
console.log("one-question tests passed");
