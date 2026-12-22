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
// node app/workspace/tests/rows.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matcher, sortOrder, localReader, nextHit, scrollMap, MAX_HEIGHT } from "../rows.js";

const cases = JSON.parse(readFileSync(new URL("./rows_cases.json", import.meta.url), "utf8"));
for (const c of cases.match) assert.equal(matcher(c.text)(c.value), c.hit, `${c.value} ~ ${c.text}`);
assert.equal(matcher("")("a"), false);
for (const c of cases.sort) {
  assert.deepEqual(sortOrder(c.values), c.asc, c.name);
  assert.deepEqual(sortOrder(c.values, true), c.desc, `${c.name}, descending`);
}

// The reader of a table in the model file: positions follow the filter and the sort.
const rows = Array.from({ length: 500 }, (_, i) => [`r${i}`, (i * 37) % 100]);
const read = localReader([{ name: "id" }, { name: "x" }], () => rows);
let r = await read({ from: 498, count: 10 });
assert.deepEqual([r.total, r.shown, r.index], [500, 500, [498, 499]]);
r = await read({ from: 0, count: 500, filter: "R4", sort: { col: "x", dir: "desc" }, find: "r499", row: 499 });
assert.equal(r.shown, 111);
assert.equal(r.index[r.row_at], 499);
assert.deepEqual(r.find, { count: 1, at: [r.row_at] });
assert.ok(r.rows.every((x, i) => !i || r.rows[i - 1][1] >= x[1]));
assert.equal((await read({ filter: "r4", row: 0 })).row_at, null);

// Next and previous hit, round at the ends.
const at = [3, 10, 20];
assert.deepEqual([nextHit(at, -1, 1), nextHit(at, 3, 1), nextHit(at, 4, 1), nextHit(at, 20, 1)], [0, 1, 1, 0]);
assert.deepEqual([nextHit(at, 3, -1), nextHit(at, 11, -1), nextHit([], 0, 1)], [2, 1, -1]);

// Scrolling: pixel for pixel while the table fits, by share above MAX_HEIGHT, with small steps row by row.
let m = scrollMap(1000, 20, 400);
assert.deepEqual([m.scaled, m.height, m.posOf(200, 0, 0), m.topOf(10), m.topOf(5000)], [false, 20000, 10, 200, 19600]);
m = scrollMap(4_000_000, 20, 400);
assert.ok(m.scaled && m.height === MAX_HEIGHT);
assert.equal(m.posOf(1100, 1000, 50), 55, "100 pixels are 5 rows");
assert.ok(Math.abs(m.posOf(4_000_000, 0, 0) - 2_000_000) < 200, "half way is the middle row");
assert.equal(m.posOf(MAX_HEIGHT - 400, 0, 0), 4_000_000 - 20, "the end is the last row");
assert.ok(Math.abs(m.posOf(m.topOf(1_234_567), 0, 0) - 1_234_567) < 1, "to a row and back");
assert.equal(scrollMap(5, 20, 400).topOf(3), 0);
console.log("rows: match, sort, reader, hits and scroll map");
