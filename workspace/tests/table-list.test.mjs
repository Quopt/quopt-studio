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
// Tests of table-list.js, and of "no words gives every table, A to Z" at the offices.
import assert from "node:assert/strict";
import { byTitle, allPages, pageOf, PAGE } from "../table-list.js";
import { search, searchUrl } from "../jsonstat.js";
import { searchUrl as cbsSearchUrl } from "../cbs.js";
import * as O from "../open-data.js";

assert.deepEqual(byTitle(["zee", "Élan", "(Speciaal) onderwijs", "eb", "Table 10", "Table 9", "05839: Aardappelen"], (x) => x),
  ["05839: Aardappelen", "eb", "Élan", "(Speciaal) onderwijs", "Table 9", "Table 10", "zee"], "case, accents, brackets and a table number in front do not count");

const asked = [];
const got = await allPages(10, async (at) => { asked.push(at); return { items: Array.from({ length: Math.min(10, 57 - at) }, (_, i) => at + i), total: 57 }; });
assert.deepEqual(got, Array.from({ length: 57 }, (_, i) => i), "all pages, in order");
assert.deepEqual(asked, [0, 10, 20, 30, 40, 50]);
assert.deepEqual(await allPages(10, async () => ({ items: [1] })), [1], "a source without a total: one page");

const many = Array.from({ length: 120 }, (_, i) => i);
assert.deepEqual(pageOf(many, { words: "x" }, 30), many.slice(0, 30), "with words: the first hits");
const p1 = pageOf(many, {}), p3 = pageOf(many, { from: p1.next_from + PAGE });
assert.deepEqual([p1.total, p1.order, p1.tables.length, p1.next_from], [120, "alphabetical", PAGE, 51]);
assert.deepEqual([p3.from, p3.tables.length, p3.next_from], [101, 20, undefined]);
assert.equal(pageOf(many, { words: "x", from: 31 }).tables[0], 30, "with words the list goes on too");
assert.equal(pageOf(Object.assign([1], { total: 9 }), {}).total, 9, "a source that gives a part says how many there are");

// CBS: all at once; a word of 4 to 12 letters is no table id.
assert.ok(!/top=/.test(cbsSearchUrl("")) && !/contains/.test(cbsSearchUrl("")));
assert.match(decodeURIComponent(cbsSearchUrl("inkomen")), /contains\(tolower\(Title\),'inkomen'\)/);
assert.match(cbsSearchUrl("86161ned"), /tolower\(Identifier\) eq '86161ned'/);

// Norway and Sweden: page after page; Ireland: its list once, then found in it.
const urls = [];
const ssb = await search("SSB", "", async (u) => { urls.push(u); const n = Number(/pageNumber=(\d)/.exec(u)?.[1] ?? 1); return { tables: [{ id: `0${n}`, label: `0000${n}: ${"CBA"[n - 1]}` }], page: { totalPages: 3 } }; });
assert.deepEqual(ssb.map((x) => x.id), ["03", "02", "01"]);
assert.ok(urls.length === 3 && urls.every((u) => !u.includes("query=")));
let lists = 0;
const cso = async (u) => { lists++; assert.equal(u, searchUrl("CSO")); return { link: { item: [["B01", "Work"], ["A01", "Births"], ["C01", "Births by county"]].map(([matrix, label]) => ({ label, updated: "2026-01-01", extension: { matrix } })) } }; };
assert.deepEqual((await search("CSO", "", cso)).map((x) => x.id), ["A01", "C01", "B01"]);
assert.deepEqual((await search("CSO", "births county", cso)).map((x) => x.id), ["C01"]);
assert.equal(lists, 1);

// The other sources: page after page (CKAN, 2,300 datasets), the whole index, PxWeb asked with * for all.
const ckan = [];
const packs = Array.from({ length: 2300 }, (_, i) => ({ title: `Set ${2300 - i}`, license_id: "cc-by", resources: [{ id: `r${i}`, datastore_active: true }] }));
const all = await O.search("CHILE", "", { json: async (u) => { ckan.push(u); const at = Number(/start=(\d+)/.exec(u)?.[1] ?? 0); return { success: true, result: { count: 2300, results: packs.slice(at, at + 1000) } }; } });
assert.deepEqual([all.length, all[0].label, all.at(-1).label, ckan.length], [2300, "Set 1", "Set 2300", 3]);
const idx = Array.from({ length: 90 }, (_, i) => ["STATCAN", String(i), `T ${90 - i}`, ""]);
assert.deepEqual((await O.search("STATCAN", "", { index: async () => idx })).map((x) => x.label).slice(0, 2), ["T 1", "T 2"]);
assert.equal((await O.search("STATCAN", "t", { index: async () => idx })).length, 90);
assert.match(await O.search("PSA", "", { json: async (u) => [{ path: "/A", id: "x.px", title: u }] }).then((r) => r[0].label), /\?query=\*&filter=\*$/);
console.log("table-list: A to Z, page after page, every table of an office without words");
