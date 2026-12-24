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
// The number check (number-check.js): right answers pass as people write them, wrong ones do not.
import assert from "node:assert/strict";
import { knownFacts, traceNumbers, onlyKnown, onlyLinks, urlsIn, madeUp, numbersIn, sentencesOf } from "../number-check.js";

const tables = { "result.data": { schema: [{ name: "country" }, { name: "year" }, { name: "share" }, { name: "people" }, { name: "change" }], num_rows: 6, rows: [
  ["Norway", 2023, 0.488, 17012345, -12.5], ["Norway", 2024, 0.531, 17100200, 4.25], ["Spain", 2023, 0.117, 48085361, 3.1],
  ["Spain", 2024, 0.1284, 48592909, 81.7], ["Greece", 2023, 0.09, 10413982, 0.004], ["Greece", 2024, 0.1, 10400720, 1234.56]] } };
const facts = knownFacts({ tables, texts: ["The run took 200 steps and ended at 1,234,567.89 on 2024-03-05.", "Prices are in euros, first seen in 1995."], question: "What happened in Norway, and what of the 65 people?" });
const right = [
  "In 2023 the share in Norway was 48.8%.", "In 2023 was dat 48,8 procent in Noorwegen.", "It was 0.488 in Norway in 2023.", "The share rose to 53% in Norway.",
  "About 17 million people live in Norway.", "Ongeveer 17,1 miljoen mensen in Noorwegen.", "Er wonen 48.085.361 mensen in Spanje.", "Spain has 48,085,361 people.", "Spain has 48 085 361 people.",
  "In Norway it fell by 12.5.", "The change was −12.5 in Norway.", "There are 3 countries and 6 rows.", "It ended at 1,234,568.", "Het eindigde op 1.234.567,89.",
  "The run took 200 steps.", "None of the 65 people.", "On 5 March 2024 it ended.", "Op 5 maart 2024 eindigde het.", "It ended on 2024-03-05.", "Since the 1995 start.",
  "1. Norway is first.\n2. Spain is second.", "The two charts show the same.", "Growth of 1.23 thousand in Greece.", "CO2 and PM10 are not measured.",
  "Norway went from 48.8% in 2023 to 53.1% in 2024, a rise of 4.3 percentage points.", "See https://example.org/page/98765 for more.", "", "The value is about 80 in Spain.", "The smallest is 0.004 in Greece.",
];
for (const s of right) assert.deepEqual(traceNumbers(s, facts).bad, [], `this is right: ${s}`);
const wrong = [
  ["In 2016 the share in Norway was 48.8%.", ["2016"]], ["In 2025 it was higher.", ["2025"]], ["It was 47.8% in Norway.", ["47.8"]], ["There are 7 countries.", ["7"]],
  ["The change was −4.25 in Norway.", ["4.25"]], ["It rose by 12.5 in Norway.", ["12.5"]], ["About 19 million people live there.", ["19"]], ["Er wonen 48.085.361.000 mensen.", ["48.085.361.000"]],
  ["It took 201 steps.", ["201"]], ["Twenty-five countries were asked.", ["Twenty-five"]], ["Vijfentwintig landen.", ["Vijfentwintig"]], ["On 6 March 2024 it ended.", ["6 March 2024"]],
  ["Norway went from 48.8% to 53.1%, a rise of 9 percentage points.", ["9"]], ["It ended at 1.9e6.", ["1.9e6"]], ["About 1,300 in Greece.", ["1,300"]], ["Gravity is 9.81 m/s2.", ["9.81"]],
];
for (const [s, bad] of wrong) assert.deepEqual(traceNumbers(s, facts).bad, bad, `this is wrong: ${s}`);

// It stands in the table, but in another row than the one the sentence speaks of.
assert.deepEqual(traceNumbers("In Spain the share was 53.1%.", facts).misplaced, [{ raw: "53.1", row: "Spain" }]);
assert.deepEqual(traceNumbers("In 2023 the share was 53.1%.", facts).misplaced, [{ raw: "53.1", row: "2023" }]);
assert.deepEqual(traceNumbers("Spain is lower than the 53.1% elsewhere.", facts).bad, [], "a comparison may name another row");
assert.deepEqual(traceNumbers("Spain had 11.7% and Norway 48.8%.", facts).bad, []);

// Only the sentence with the number goes.
const cut = onlyKnown("Norway leads with 53.1%. Its total is 99.9. Spain follows.", facts);
assert.equal(cut.text, "Norway leads with 53.1%. Spain follows.");
assert.deepEqual(cut.bad, ["99.9"]);
assert.equal(onlyKnown("  It is 200.  ", facts).text, "It is 200.");
assert.equal(sentencesOf("It is ca. 5.5 m. Then 3.\nEnd").join(""), "It is ca. 5.5 m. Then 3.\nEnd");
assert.equal(sentencesOf("It is approx. 5 now. Next.").length, 2);
assert.deepEqual(numbersIn("12:30").map((x) => x.time), ["12:30"]);

// Links: only those a source gave.
const urls = urlsIn(["Gravity: https://en.wikipedia.org/wiki/Gravity. More"]);
assert.equal(onlyLinks("See https://en.wikipedia.org/wiki/Gravity.", urls).text, "See https://en.wikipedia.org/wiki/Gravity.");
assert.deepEqual(onlyLinks("See https://en.wikipedia.org/wiki/Gravitation (nice).", urls), { text: "See (nice).", removed: ["https://en.wikipedia.org/wiki/Gravitation"] });
assert.equal(onlyLinks("See [the page](https://made.up/x).", urls).text, "See the page.");
assert.equal(onlyLinks("See [the page](https://en.wikipedia.org/wiki/Gravity).", urls).removed.length, 0);

// What a language model may not make up for a tool.
assert.deepEqual(madeUp("compute", { op: "ratio", a: 0.488, b: 3000 }, { facts }), ["3000"]);
assert.deepEqual(madeUp("calculate_once", { columns: ["people"], where: [{ column: "share", is: ">", value: 24.5 }] }, { facts }), ["24.5"]);
assert.deepEqual(madeUp("calculate_once", { columns: ["people"], where: [{ column: "country", is: "=", value: "Spain" }, { column: "year", is: "=", value: 2024 }] }, { facts }), []);
assert.deepEqual(madeUp("add_story_block", { type: "text", text: "It is 77% now, see {{result.share | year = 1888}}." }, { changes: true, facts }), ["77"]);
assert.deepEqual(madeUp("add_table_data", { name: "sales", text: "a,b\n3,777" }, { changes: true, facts }), ["777"]);
assert.deepEqual(madeUp("add_table_data", { name: "example_sales", text: "a,b\n1,777" }, { changes: true, facts }), []);
assert.deepEqual(madeUp("set_params", { step: "a", params: { n: 777 } }, { changes: true, facts }), []);
console.log("number-check tests passed");
