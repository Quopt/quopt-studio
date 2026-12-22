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
// Charts of Our World in Data (owid.js). Run: node app/workspace/tests/owid.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chartOf, chartId, dataUrl, refOf, isOwid, fileUrl, metadataUrl, searchResults, metaOf, licenceOf, isOpenLicence, tableOf, fetchCsv, owidEntry } from "../owid.js";
import { checkModel, newModel, modelDatasets } from "../model-file.js";
import { matchesSource } from "../source-fetch.js";
import { outsideServices } from "../help.js";

// A chart by its id or its address; how it is drawn is left out.
assert.deepEqual(chartOf("life-expectancy"), { chart: "life-expectancy" });
assert.deepEqual(chartOf("https://ourworldindata.org/grapher/energy-mix?tab=map&metric=per_capita&source=total&country=~NLD&time=2000..latest"), { chart: "energy-mix", view: "metric=per_capita&source=total" });
assert.equal(chartId({ chart: "energy-mix", view: "source=total" }), "energy-mix?source=total");
for (const bad of ["", "../x", "https://evil.example/grapher/x", "a b"]) assert.throws(() => chartOf(bad), /no chart of Our World in Data/);
assert.throws(() => chartOf("energy-mix?a=<b>"), /no choice of figures/);

// Addresses, there and back; the whole chart is asked for.
const ref = { chart: "energy-mix", view: "metric=per_capita&source=total", countries: ["NLD", "Africa (UN)"], start: "2000", end: "2020" };
const url = dataUrl(ref);
assert.equal(url, "https://ourworldindata.org/grapher/energy-mix.csv?metric=per_capita&source=total&csvType=full&useColumnShortNames=true&country=NLD~Africa%20(UN)&time=2000..2020#owid");
assert.deepEqual(refOf(url), ref);
assert.deepEqual(refOf(dataUrl({ chart: "life-expectancy" })), { chart: "life-expectancy" });
assert.deepEqual(refOf(dataUrl({ chart: "life-expectancy", end: "1900" })), { chart: "life-expectancy", end: "1900" });
assert.equal(fileUrl(ref), "https://ourworldindata.org/grapher/energy-mix.csv?metric=per_capita&source=total&csvType=full&useColumnShortNames=true");
assert.equal(metadataUrl(ref), "https://ourworldindata.org/grapher/energy-mix.metadata.json?metric=per_capita&source=total");
assert.ok(isOwid(url));
assert.equal(refOf("https://evil.example/grapher/x.csv?csvType=full&useColumnShortNames=true#owid"), null);
assert.throws(() => dataUrl({ chart: "life-expectancy", start: "2020", end: "2000" }), /is after end/);
assert.throws(() => dataUrl({ chart: "life-expectancy", start: "last year" }), /is no year or date/);
assert.ok(dataUrl({ chart: "x-y", start: "-5000", end: "-300" }).includes("time=-5000..-300"));

// The file, shaped as the site's answers of 2026-12-22: names with a comma, groups with and without a code.
const FILE = `entity,code,year,population
Africa,OWID_AFR,2020,1300
Kenya,KEN,2019,51
Kenya,KEN,2020,52
Kosovo,OWID_KOS,2020,1.7
"Less developed regions, excluding China",,2020,5000
Kenya,KEN,2021,
World,OWID_WRL,2020,7800
`;
const all = tableOf(FILE);
assert.deepEqual(all.columns, ["ref_area", "country", "is_aggregate", "year", "population"], "joins with io.sdmx_source on ref_area and year");
assert.deepEqual(all.rows.map((r) => [r[0], r[2]]), [["OWID_AFR", 1], ["KEN", 0], ["KEN", 0], ["OWID_KOS", 0], ["", 1], ["OWID_WRL", 1]], "a year without a figure is left out");
assert.deepEqual(tableOf(FILE, { countries: ["kenya", "WLD"], start: "2020" }).rows.map((r) => r[1]), ["Kenya", "World"], "names, codes, and WLD for the world");
assert.throws(() => tableOf(FILE, { countries: ["KEN", "Atlantis"] }), /no figures for 'Atlantis'/);
const days = tableOf("entity,code,day,year\nPeru,PER,2021-01-31,1\nPeru,PER,2021-02-01,2\nPeru,PER,2022-01-01,3\n", { start: "2021-02", end: "2021" });
assert.deepEqual([days.columns, days.rows.length], [["ref_area", "country", "is_aggregate", "date", "year_2"], 1], "days, and a year that covers its days");
assert.throws(() => tableOf("a,b\n1,2\n"), /no file of Our World in Data/);

// Metadata: title, units, version.
const META = { chart: { title: "Population", citation: "UN WPP (2024)" }, columns: { Population: { titleShort: "Population", unit: "people", shortName: "population", owidVariableId: 11, lastUpdated: "2025-01-01", descriptionShort: "People." }, Other: { shortName: "other", owidVariableId: 12, lastUpdated: "2026-02-02" } } };
const meta = metaOf({ chart: "population" }, META);
assert.deepEqual([meta.title, meta.about, meta.updated, meta.version, meta.indicators], ["Population", "People.", "2026-02-02", "owid:population:2026-02-02:12", [11, 12]]);
assert.throws(() => metaOf({ chart: "x" }, { error: "no" }), /gives no description/);

// Fetching: the choice is not sent, the version comes from the metadata.
const asked = [];
const got = await fetchCsv(dataUrl({ chart: "population", countries: ["KEN"] }), async (u) => { asked.push(u); return FILE; }, async (u) => { asked.push(u); return META; });
assert.equal(got.csv, "ref_area,country,is_aggregate,year,population\nKEN,Kenya,0,2019,51\nKEN,Kenya,0,2020,52\n");
assert.deepEqual([got.rows, got.version], [2, "owid:population:2026-02-02:12"]);
assert.ok(asked.every((u) => !u.includes("#") && !u.includes("KEN")));
await assert.rejects(fetchCsv(dataUrl({ chart: "population", start: "2050" }), async () => FILE, async () => META), /has no figures of population/);
await assert.rejects(fetchCsv(dataUrl({ chart: "population" }), async () => FILE, async () => META, { maxRows: 2 }), /choose fewer countries/);

// Licences: open only when every maker says so.
const by = (...names) => ({ origins: names.map((n) => ({ producer: "Maker", license: n ? { name: n } : undefined })) });
for (const n of ["CC BY 4.0", "CC BY 3.0 IGO", "CC0 1.0 Universal", "Public domain", "Open Government Licence v3.0", "OGL v3.0", "CC BY"]) assert.ok(isOpenLicence(n), n);
for (const n of ["CC BY-NC 4.0", "CC BY-SA 4.0", "CC BY-NC-SA 3.0 IGO", "© WHO", "OECD Terms and Conditions", "Open Government Licence v3.0 except", "Free-of-Charge Non-commercial User Agreement", ""]) assert.ok(!isOpenLicence(n), n);
assert.deepEqual(licenceOf([by("CC BY 4.0")]), { licence: "CC BY 4.0", checked: true });
assert.deepEqual(licenceOf([by("CC BY 4.0"), by("CC BY 3.0 IGO")]), { licence: "CC BY 4.0; original figures CC BY 3.0 IGO", checked: true });
assert.deepEqual(licenceOf([by("CC BY 4.0", "JSTOR terms")]), { licence: "JSTOR terms (Maker)", checked: true, restricted: true });
assert.equal(licenceOf([by("CC BY 4.0", "")]).checked, false);
assert.equal(licenceOf([by("CC BY 4.0"), null]).checked, false, "an indicator that did not answer is not called open");
assert.equal(licenceOf([]).checked, false);
assert.ok(licenceOf([{ ...by("CC BY 4.0"), nonRedistributable: true }]).refused);

// Search answers.
assert.deepEqual(searchResults({ results: [{ title: "Energy", url: "https://ourworldindata.org/grapher/energy-mix?source=total", source: "EI" }, { title: "?", url: "https://ourworldindata.org/explorers/x y" }] }), [{ chart: "energy-mix?source=total", title: "Energy", origin: "EI" }]);
assert.throws(() => searchResults({}), /no answer of the search/);

// The index: every row is an address of a chart.
const idx = JSON.parse(readFileSync(new URL("../../data/source_index.json", import.meta.url), "utf8"));
const rows = idx.items.filter((r) => r[0] === "OWID");
assert.ok(rows.length > 250, `${rows.length} charts in the index`);
for (const r of rows) assert.equal(chartId(chartOf(r[1])), r[1]);

// In a model file: the source follows from the reference.
const m = newModel({ steps: [] }, { id: "t", title: "T" });
m.data.pop = owidEntry({ chart: "population", countries: ["KEN"] }, { title: "Population" });
assert.deepEqual(checkModel(m), []);
assert.equal(modelDatasets(m)[0].owid.chart, "population");
m.data.pop.owid.countries = ["GHA"];
assert.match(checkModel(m).join(), /does not match its owid reference/);
assert.ok(matchesSource(url, "x.csv", all.columns.join(",")).ok);
assert.ok(!matchesSource(url, "x.csv", "a,b").ok);
assert.ok(outsideServices().some((s) => /ourworldindata\.org/.test(s.host)));
console.log("owid: charts by id or address, choice of countries and years, licences of every maker, index, model file");
