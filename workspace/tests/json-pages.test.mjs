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
//
// node app/workspace/tests/json-pages.test.mjs — paged JSON and OData sources (A19).
import assert from "node:assert/strict";
import { fetchPages, pageOf, isOData, isJsonPages } from "../json-pages.js";

assert.ok(isOData("https://x.nl/odata/T?$top=5#odata") && !isOData("https://x.nl/a.json"));
assert.ok(isJsonPages("https://api.x.org/items#json-pages"));
assert.deepEqual(pageOf({ value: [1], "@odata.nextLink": "p2" }), { records: [1], next: "p2" });
assert.deepEqual(pageOf({ d: { results: [1, 2], __next: "n" } }), { records: [1, 2], next: "n" });
assert.deepEqual(pageOf({ data: [3], links: { next: "?page=2" } }), { records: [3], next: "?page=2" });
assert.deepEqual(pageOf([4, 5]), { records: [4, 5], next: null });

const pages = { "https://s.nl/odata/T": { value: [{ a: 1 }, { a: 2 }], "@odata.nextLink": "https://s.nl/odata/T?$skip=2" },
  "https://s.nl/odata/T?$skip=2": { value: [{ a: 3 }], "@odata.nextLink": "T?$skip=3" },
  "https://s.nl/odata/T?$skip=3": { value: [{ a: 4 }] } };
const asked = [];
const got = await fetchPages("https://s.nl/odata/T#odata", async (u) => { asked.push(u); return pages[u]; });
assert.equal(got.rows, 4);
assert.equal(got.pages, 3);
assert.deepEqual(JSON.parse(got.json).value.map((r) => r.a), [1, 2, 3, 4]);
assert.deepEqual(asked, ["https://s.nl/odata/T", "https://s.nl/odata/T?$skip=2", "https://s.nl/odata/T?$skip=3"], "the fragment is not sent; a relative next link is resolved");
await assert.rejects(fetchPages("https://s.nl/a#json-pages", async () => ({ data: [1], next: "https://evil.example/b" })), /another host/);
await assert.rejects(fetchPages("https://s.nl/a#json-pages", async (u) => ({ data: [1], next: `${u.split("?")[0]}?p=${Math.random()}` }), { maxPages: 3 }), /more than 3 pages/);
console.log("json-pages: OData and paged JSON sources are followed page by page on one host");
