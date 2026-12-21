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
// Tests of table-text.js: a table pasted from a spreadsheet, CSV or semicolons.
import assert from "node:assert/strict";
import { parseTableText, MAX_TABLE_ROWS } from "../table-text.js";

let t = parseTableText("region\tsales\tnote\nNorth\t10\t\nSouth\t12,5\tbest\n");
assert.deepEqual(t, { columns: ["region", "sales", "note"], rows: [["North", 10, null], ["South", 12.5, "best"]], separator: "tab" });
t = parseTableText('name,value\n"Smith, J.",1.5\n"say ""hi""",-2e3\n');
assert.deepEqual(t.rows, [["Smith, J.", 1.5], ['say "hi"', -2000]]);
assert.equal(t.separator, ",");
t = parseTableText("jaar;bevolking\n2020;17,4\n2021;17,5");
assert.deepEqual(t.rows, [[2020, 17.4], [2021, 17.5]]);
t = parseTableText('a,b\n"two\nlines",3\n'); // a quoted cell over two lines
assert.deepEqual(t.rows, [["two\nlines", 3]]);
t = parseTableText("a,b\n1\n"); // a short row is padded with missing cells
assert.deepEqual(t.rows, [[1, null]]);
t = parseTableText("x\n007\nabc"); // a single column; 007 is a number
assert.deepEqual(t.rows, [[7], ["abc"]]);
assert.throws(() => parseTableText("only a header"), /at least one row/);
assert.throws(() => parseTableText("a,a\n1,2"), /must differ/);
assert.throws(() => parseTableText("a,b\n1,2,3"), /row 2 has 3 cells/);
assert.throws(() => parseTableText(`a\n${"1\n".repeat(MAX_TABLE_ROWS + 1)}`), /at most/);
console.log("table-text: tables pasted from a spreadsheet, CSV and semicolons, quotes, decimal commas and limits");
