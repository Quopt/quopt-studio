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
// Paged JSON sources (ROADMAP A19): an address ending in #odata is an OData
// service, one ending in #json-pages any JSON API that pages its answer. The
// page follows the next links and keeps all pages as one JSON file, which
// io.odata_source or io.json_source then reads. Pure apart from the getJSON
// handed in; tested in tests/json-pages.test.mjs.

export const ODATA_HINT = "#odata";
export const PAGES_HINT = "#json-pages";
export const isOData = (url) => String(url).endsWith(ODATA_HINT);
export const isJsonPages = (url) => String(url).endsWith(PAGES_HINT);
export const isPaged = (url) => isOData(url) || isJsonPages(url);
const MAX_PAGES = 500;

// The list of records in one page, and where the next page is.
const get = (o, path) => path.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
export function pageOf(doc) {
  const recs = Array.isArray(doc) ? doc : Array.isArray(doc?.value) ? doc.value : Array.isArray(doc?.d?.results) ? doc.d.results
    : ["data", "results", "items", "records", "rows"].map((k) => doc?.[k]).find(Array.isArray) ?? [];
  const next = ["@odata.nextLink", "odata.nextLink", "d.__next", "__next", "next", "links.next", "next_page_url", "paging.next", "_links.next.href", "meta.next"]
    .map((p) => (p.startsWith("@") || p.startsWith("odata.") ? doc?.[p] : get(doc, p))).find((v) => typeof v === "string" && v) ?? null;
  return { records: recs, next };
}

// Every page of a paged source as one document {value: [...]}; a next link
// is resolved against the page it came from and must stay on the same host.
export async function fetchPages(url, getJSON, { maxPages = MAX_PAGES, onPage = () => {} } = {}) {
  let next = String(url).split("#")[0];
  const host = new URL(next).host, all = [];
  let pages = 0;
  while (next) {
    if (pages >= maxPages) throw new Error(`more than ${maxPages} pages; narrow the address with $filter or $top`);
    const doc = await getJSON(next);
    const { records, next: n } = pageOf(doc);
    all.push(...records);
    pages++;
    onPage(pages, all.length);
    if (!n) break;
    const u = new URL(n, next);
    if (u.host !== host) throw new Error(`the next page is on another host (${u.host}); it is not followed`);
    if (u.href === next) break;
    next = u.href;
  }
  return { json: JSON.stringify({ value: all }), rows: all.length, pages };
}
