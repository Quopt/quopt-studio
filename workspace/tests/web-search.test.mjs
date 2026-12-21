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
// Web search tools (owner, 2026-12-20): the addresses they ask and the short,
// cited results they make from the services' answers (no network here).
import assert from "node:assert/strict";
import { gdeltTime, gdeltUrl, gdeltResults, wikiUrl, wikiResults, customUrl, customResults, WEB_HOSTS } from "../web-search.js";

assert.equal(gdeltTime("2020"), "20200101000000");
assert.equal(gdeltTime("2020", true), "20201231235959");
assert.equal(gdeltTime("2020-02", true), "20200229235959");
assert.equal(gdeltTime("nonsense"), null);
const g = new URL(gdeltUrl({ query: "unemployment", country: "NL", from: "2020-03", to: "2020-06" }));
assert.equal(g.hostname, "api.gdeltproject.org");
assert.equal(g.searchParams.get("query"), "unemployment sourcecountry:NL");
assert.equal(g.searchParams.get("startdatetime"), "20200301000000");
assert.equal(g.searchParams.get("enddatetime"), "20200630235959");
const gr = gdeltResults({ articles: [{ url: "https://news.example/a", title: "Jobless claims rise", seendate: "20200315T120000Z", domain: "news.example", sourcecountry: "Netherlands" }] }, "unemployment");
assert.equal(gr.results[0].date, "2020-03-15");
assert.match(gr.text, /GDELT/);
assert.match(gdeltResults({}, "x").text, /No news/);
const w = new URL(wikiUrl({ query: "standard deviation", lang: "nl" }));
assert.equal(w.hostname, "nl.wikipedia.org");
assert.equal(w.searchParams.get("origin"), "*");
const wr = wikiResults({ query: { pages: { 2: { index: 2, title: "B", extract: "Second." }, 1: { index: 1, title: "Standard deviation", extract: "A measure of spread. ".repeat(40), fullurl: "https://en.wikipedia.org/wiki/Standard_deviation" } } } }, "sd");
assert.equal(wr.results[0].title, "Standard deviation");
assert.ok(wr.results[0].excerpt.length <= 360, "excerpts stay short");
assert.match(wr.text, /CC BY-SA 4\.0/);
assert.equal(customUrl("https://search.example.org/search?format=json&q={q}", "a b"), "https://search.example.org/search?format=json&q=a%20b");
assert.equal(customUrl("http://insecure.example/{q}", "x"), null, "only https");
assert.equal(customUrl("", "x"), null);
assert.equal(customResults({ results: [{ title: "T", url: "https://x.example", content: "c" }] }, "q").results[0].excerpt, "c");
assert.deepEqual(WEB_HOSTS, ["api.gdeltproject.org", "en.wikipedia.org", "nl.wikipedia.org"]);
console.log("web-search: addresses and cited results for GDELT, Wikipedia and an own search engine ok");
