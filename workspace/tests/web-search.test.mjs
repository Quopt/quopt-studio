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
import { wikiUrl, wikiResults, customUrl, customResults, WEB_HOSTS, WEB_SOURCES, webSources, findWebSource,
  explainedSearchUrl, explainedPageUrl, explainedTitles, explainedResult, wikidataSearchUrl, wikidataDate, wikidataFacts, wikidataLabelIds, wikidataResult,
  doiOf, crossrefDoiUrl, crossrefSearchUrl, crossrefWork, crossrefResults, dataciteDoiUrl, dataciteWork, doajSearchUrl, doajResults } from "../web-search.js";

const w = new URL(wikiUrl({ query: "standard deviation", lang: "nl" }));
assert.equal(w.hostname, "nl.wikipedia.org");
assert.equal(w.searchParams.get("origin"), "*");
const wr = wikiResults({ query: { pages: { 2: { index: 2, title: "B", extract: "Second." }, 1: { index: 1, title: "Standard deviation", extract: "A measure of spread. ".repeat(40), fullurl: "https://en.wikipedia.org/wiki/Standard_deviation" } } } }, "sd");
assert.equal(wr.results[0].title, "Standard deviation");
assert.ok(wr.results[0].excerpt.length <= 360, "excerpts stay short");
assert.ok(wr.results.every((r) => wr.text.includes(r.excerpt)), "the language model reads the text only, so the excerpts stand in it (2026-12-25)");
assert.match(wr.text, /CC BY-SA 4\.0/);
assert.equal(customUrl("https://search.example.org/search?format=json&q={q}", "a b"), "https://search.example.org/search?format=json&q=a%20b");
assert.equal(customUrl("http://insecure.example/{q}", "x"), null, "only https");
assert.equal(customUrl("", "x"), null);
assert.equal(customResults({ results: [{ title: "T", url: "https://x.example", content: "c" }] }, "q").results[0].excerpt, "c");
assert.deepEqual(WEB_HOSTS, ["en.wikipedia.org", "nl.wikipedia.org", "ec.europa.eu", "www.wikidata.org", "api.crossref.org", "api.datacite.org", "doaj.org"]);
// The list in Settings: the fixed sources, plus the installation's own search engine.
assert.equal(webSources("").length, WEB_SOURCES.length);
assert.deepEqual(webSources("https://search.example.org/s?q={q}").at(-1).hosts, ["search.example.org"]);
assert.equal(findWebSource(WEB_SOURCES, "Statistics Explained").id, "eurostat");
assert.equal(findWebSource(WEB_SOURCES, "DOAJ").id, "doaj");
assert.equal(findWebSource(WEB_SOURCES, "google"), undefined);
assert.equal(findWebSource(WEB_SOURCES, ""), undefined);

// Eurostat Statistics Explained (answers as seen on 2026-12-22).
assert.equal(new URL(explainedSearchUrl("unemployment rate")).searchParams.get("srnamespace"), "0|100", "the glossary is namespace 100");
assert.equal(new URL(explainedPageUrl("Glossary:Unemployment rate")).searchParams.get("redirects"), "1");
const titles = explainedTitles({ query: { search: ["Glossary:Persistent at-risk-of-poverty rate", "Glossary:At-risk-of-poverty rate/fr", "Glossary:At-risk-of-poverty rate"].map((title) => ({ title })) } }, "at risk of poverty rate");
assert.deepEqual(titles, ["Glossary:At-risk-of-poverty rate", "Glossary:Persistent at-risk-of-poverty rate"], "the exact term first, no translations");
const ex = explainedResult({ parse: { title: "Glossary:At-risk-of-poverty rate", text: { "*": '<div><p>The <b>rate</b> is set at 60&#160;% of the <a href="/x">median</a> &amp; more. </p><!-- c --><div id="toc">Contents</div><h2>Later</h2><p>not this</p></div>' } } }, titles.slice(1));
assert.match(ex.text, /CC BY 4\.0/);
assert.match(ex.text, /The rate is set at 60 % of the median & more\./);
assert.ok(!/Contents|not this|</.test(ex.text), ex.text);
assert.equal(ex.results[0].url, "https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Glossary:At-risk-of-poverty_rate");
assert.equal(explainedResult({ error: {} }), null);

// Wikidata: the newest value with its date and source.
assert.equal(new URL(wikidataSearchUrl("population", "property")).searchParams.get("type"), "property");
assert.equal(wikidataDate({ time: "+2018-09-30T00:00:00Z", precision: 11 }), "2018-09-30");
assert.equal(wikidataDate({ time: "+2021-00-00T00:00:00Z", precision: 9 }), "2021");
const claim = (amount, time, rank = "normal", source) => ({ rank, mainsnak: { snaktype: "value", datavalue: { type: "quantity", value: { amount, unit: "http://www.wikidata.org/entity/Q11229" } } },
  ...(time ? { qualifiers: { P585: [{ datavalue: { value: { time, precision: 11 } } }] } } : {}), ...(source ? { references: [{ snaks: { P854: [{ datavalue: { value: source } }] } }] } : {}) });
const facts = wikidataFacts({ claims: { P1198: [claim("+7", "+2014-01-01T00:00:00Z"), claim("+3.8", "+2018-09-30T00:00:00Z", "preferred", "https://opendata.cbs.nl/x"), claim("+99", "+2025-01-01T00:00:00Z", "deprecated")] } }, "P1198");
assert.deepEqual(facts.map((f) => f.amount), ["3.8", "7"], "newest first, deprecated values left out");
assert.deepEqual([...wikidataLabelIds(facts)], ["Q11229"]);
assert.deepEqual(wikidataFacts({ claims: { P2046: [claim("+41543"), claim("+37378", null, "preferred")] } }, "P2046").map((f) => f.amount), ["37378"], "without dates the preferred value");
const wf = wikidataResult({ subject: { id: "Q55", label: "Netherlands", description: "country" }, property: { id: "P1198", label: "unemployment rate" }, facts, labels: { entities: { Q11229: { labels: { en: { value: "percent" } } } } } });
assert.match(wf.text, /3\.8 percent \(date: 2018-09-30; source: opendata\.cbs\.nl\)/);
assert.match(wf.text, /it can be old/);
assert.deepEqual(wikidataFacts({}, "P1"), []);

// Crossref: a DOI that exists, one that does not, and a search.
assert.equal(doiOf("https://doi.org/10.1038/171737a0"), "10.1038/171737a0");
assert.equal(doiOf("doi: 10.1038/171737a0."), "10.1038/171737a0");
assert.equal(doiOf("Watson and Crick 1953"), null);
assert.equal(crossrefDoiUrl("10.1038/171737a0"), "https://api.crossref.org/works/10.1038%2F171737a0");
const cu = new URL(crossrefSearchUrl("minimum wage employment", 50));
assert.equal(cu.searchParams.get("rows"), "5");
assert.ok(!cu.searchParams.get("select").includes("abstract"), "abstracts keep their copyright: not asked for");
const work = { DOI: "10.1038/171737a0", title: ["Molecular Structure of <i>Nucleic</i> Acids"], author: [{ family: "Watson" }, { family: "Crick" }], "container-title": ["Nature"], issued: { "date-parts": [[1953, 4]] }, "is-referenced-by-count": 9 };
assert.match(crossrefWork({ message: work }, work.DOI).text, /exists.*“Molecular Structure of Nucleic Acids”, Watson and Crick, Nature, 1953/);
assert.equal(crossrefWork(null, "10.1/x").found, false);
assert.match(crossrefResults({ message: { items: [work] } }, "dna").text, /not by quality/);
assert.match(crossrefResults({}, "dna").text, /No article/);
assert.match(crossrefWork({ message: work }, work.DOI).text, /not that its content is right/);

// DataCite: the DOI of a dataset or program; DOAJ: open access articles.
assert.equal(dataciteDoiUrl("10.5281/zenodo.3509134"), "https://api.datacite.org/dois/10.5281%2Fzenodo.3509134");
const dw = dataciteWork({ data: { attributes: { doi: "10.5281/zenodo.3509134", titles: [{ title: "pandas-dev/pandas: Pandas" }], creators: [{ name: "The pandas development team" }], publisher: "Zenodo", publicationYear: 2026, types: { resourceTypeGeneral: "Software" } } } }, "10.5281/zenodo.3509134");
assert.match(dw.text, /exists \(DataCite, software\).*Zenodo, 2026.*not that its content is right/);
assert.match(dataciteWork(null, "10.1/x").text, /Neither Crossref nor DataCite/);
assert.match(dataciteWork(null, "10.1/x", false).text, /Crossref.*is switched off.*does not show that the reference is wrong/);
assert.equal(doajSearchUrl("COVID-19: effect (review) a/b?", 50), "https://doaj.org/api/search/articles/covid%20AND%2019%20AND%20effect%20AND%20review%20AND%20a%20AND%20b?pageSize=5", "no signs its query language refuses");
assert.equal(doajSearchUrl("?!"), "");
const dr = doajResults({ results: [{ bibjson: { title: "Can the Phillips curve be applied?", author: [{ name: "A. Jansen" }], year: "2023", journal: { title: "J" }, identifier: [{ type: "doi", id: "10.1/abc" }], abstract: "Secret text" } }] }, "Phillips curve");
assert.match(dr.text, /DOAJ.*paywall.*prove nothing yet.*Phillips curve be applied.*10\.1\/abc/);
assert.ok(!dr.text.includes("Secret text"), "abstracts can be copyrighted: not used");
assert.match(doajResults({}, "x").text, /No article/);
console.log("web-search: addresses and cited results for Wikipedia, Statistics Explained, Wikidata, Crossref, DataCite, DOAJ and an own search engine ok");
