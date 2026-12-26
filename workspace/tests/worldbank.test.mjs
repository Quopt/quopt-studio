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
// World Bank indicators (worldbank.js). Run: node app/workspace/tests/worldbank.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dataUrl, refOf, isWorldBank, worldBankEntry, fetchCsv, answerOf, countriesOf, searchIndicators, licenceOf, versionUrl, countriesUrl, databaseIn, COLUMNS } from "../worldbank.js";
import { checkModel, newModel, modelDatasets } from "../model-file.js";
import { matchesSource } from "../source-fetch.js";

// Addresses.
const url = dataUrl({ indicator: "SP.POP.TOTL", countries: ["nld", "WLD"], start: 2020, end: 2024 });
assert.equal(url, "https://api.worldbank.org/v2/country/NLD;WLD/indicator/SP.POP.TOTL?format=json&per_page=20000&date=2020:2024#worldbank");
assert.equal(dataUrl({ indicator: "SP.POP.TOTL" }), "https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&per_page=20000#worldbank");
assert.ok(dataUrl({ indicator: "SP.POP.TOTL", start: 2000 }).includes("&date=2000:2100"));
assert.ok(isWorldBank(url));
assert.deepEqual(refOf(url), { indicator: "SP.POP.TOTL" });
assert.equal(refOf("https://evil.example/v2/country/all/indicator/X?format=json#worldbank"), null);
assert.throws(() => dataUrl({ indicator: "../x" }), /no World Bank indicator id/);
assert.throws(() => dataUrl({ indicator: "SP.POP.TOTL", countries: ["N/L"] }), /no country code/);
assert.throws(() => dataUrl({ indicator: "SP.POP.TOTL", start: "20x0" }), /is no year/);
assert.throws(() => dataUrl({ indicator: "SP.POP.TOTL", start: 2024, end: 2020 }), /is after end/);
assert.ok(versionUrl("SP.POP.TOTL").includes("/country/WLD/") && versionUrl("SP.POP.TOTL").includes("per_page=1"));
// An indicator of another database: the address names it, and its date is asked of all countries.
const findex = dataUrl({ indicator: "account.t.d", database: 28, countries: ["KEN"] });
assert.equal(findex, "https://api.worldbank.org/v2/country/KEN/indicator/account.t.d?format=json&per_page=20000&source=28#worldbank");
assert.deepEqual(refOf(findex), { indicator: "account.t.d", database: "28" });
assert.equal(versionUrl("account.t.d", "28"), "https://api.worldbank.org/v2/country/all/indicator/account.t.d?format=json&per_page=1&source=28");
assert.throws(() => dataUrl({ indicator: "account.t.d", database: "x" }), /no database number/);
assert.deepEqual(worldBankEntry({ indicator: "account.t.d", database: "28" }).worldbank, { indicator: "account.t.d", database: "28" });

// An answer becomes one CSV: missing figures left out, aggregates marked, pages followed.
const country = (id, iso2Code, name, region) => ({ id, iso2Code, name, region: { id: region ? "ECS" : "NA", value: region || "Aggregates" }, incomeLevel: { value: "High income" } });
const COUNTRIES = [{ page: 1, pages: 1, total: 3 }, [country("NLD", "NL", "Netherlands", "Europe & Central Asia"), country("KOR", "KR", "Korea, Rep.", "East Asia & Pacific "), country("WLD", "1W", "World", "")]];
const rec = (id, value3, name, date, value) => ({ indicator: { id: "SP.POP.TOTL", value: "Population, total" }, country: { id, value: name }, countryiso3code: value3, date, value });
const PAGES = { 1: [{ page: 1, pages: 2, total: 4, lastupdated: "2026-12-16" }, [rec("1W", "WLD", "World", "2024", 8142000000), rec("NL", "NLD", "Netherlands", "2024", 17994000)]],
  2: [{ page: 2, pages: 2, total: 4, lastupdated: "2026-12-16" }, [rec("NL", "NLD", "Netherlands", "2023", null), rec("KR", "KOR", "Korea, Rep.", "2024", 51751000)]] };
const asked = [];
const got = await fetchCsv(url, async (u) => { asked.push(u); return u === countriesUrl() ? COUNTRIES : PAGES[/&page=(\d)/.exec(u)?.[1] ?? 1]; });
const lines = got.csv.trim().split("\n");
assert.equal(lines[0], COLUMNS.join(","));
assert.deepEqual(COLUMNS.slice(0, 1).concat(COLUMNS[4]), ["ref_area", "year"], "joins with io.sdmx_source on ref_area and year");
assert.equal(lines[1], 'KOR,"Korea, Rep.",East Asia & Pacific,0,2024,51751000,SP.POP.TOTL,"Population, total"');
assert.ok(lines[2].startsWith("NLD,Netherlands,Europe & Central Asia,0,2024,17994000"));
assert.ok(lines[3].startsWith("WLD,World,,1,2024,8142000000"), "an aggregate is marked");
assert.equal(got.rows, 3);
assert.equal(got.version, "worldbank:SP.POP.TOTL:2026-12-16");
assert.ok(asked.every((u) => !u.includes("#")), "the fragment is not sent");

// Refusals come with HTTP 200 (seen 2026-12-22).
assert.throws(() => answerOf([{ message: [{ id: "120", key: "Invalid value", value: "The provided parameter value is not valid" }] }]), /does not know this indicator, country or period/);
await assert.rejects(fetchCsv(url, async (u) => (u === countriesUrl() ? COUNTRIES : [{ page: 1, pages: 1, total: 0 }, null])), /has no figures of SP.POP.TOTL/);
await assert.rejects(fetchCsv(url, async (u) => (u === countriesUrl() ? COUNTRIES : [{ page: 1, pages: 99, total: 900000 }, []])), /choose fewer countries/);
assert.deepEqual(countriesOf(COUNTRIES).map((c) => [c.code, c.aggregate]), [["NLD", false], ["KOR", false], ["WLD", true]]);

// The real index: only CC BY indicators, those with other terms are named as such.
const idx = JSON.parse(readFileSync(new URL("../../data/source_index.json", import.meta.url), "utf8"));
assert.equal(searchIndicators(idx, "population total")[0].indicator, "SP.POP.TOTL");
assert.equal(searchIndicators(idx, "sp.pop.totl")[0].indicator, "SP.POP.TOTL");
assert.equal(searchIndicators(idx, "life expectancy birth total")[0].indicator, "SP.DYN.LE00.IN");
{ const all = searchIndicators(idx, " "), n = idx.items.filter((r) => r[0] === "WB").length; assert.equal(all.length, n, "without words every indicator"); assert.ok(all[0].title.localeCompare(all.at(-1).title, "en") < 0); }
assert.deepEqual(licenceOf(idx, "SP.POP.TOTL"), { licence: "CC BY 4.0", checked: true });
assert.ok(licenceOf(idx, "MS.MIL.XPND.GD.ZS").restricted, "military expenditure (SIPRI) has its own terms");
assert.ok(!idx.items.some((r) => r[0] === "WB" && r[1].startsWith("MS.MIL.XPND")), "and is not offered");
assert.equal(licenceOf(idx, "NO.SUCH").checked, false);
assert.deepEqual([databaseIn(idx, "SP.POP.TOTL"), databaseIn(idx, "account.t.d"), databaseIn(idx, "NO.SUCH")], ["", "28", ""]);
assert.ok(searchIndicators(idx, "account age 15").some((h) => h.indicator === "account.t.d" && /Findex/.test(h.database)));
assert.ok(idx.items.every((r) => r[0] !== "WB" || !r[7] || idx.databases.WB[r[7]]), "every database has a name");

// In a model file: the source follows from the reference.
const m = newModel({ steps: [] }, { id: "t", title: "T" });
m.data.pop = worldBankEntry({ indicator: "SP.POP.TOTL", countries: ["NLD"] }, { title: "Population" });
assert.deepEqual(checkModel(m), []);
assert.equal(m.data.pop.licence, "CC BY 4.0");
assert.equal(modelDatasets(m)[0].worldbank.indicator, "SP.POP.TOTL");
m.data.pop.worldbank.countries = ["DEU"];
assert.match(checkModel(m).join(), /does not match its worldbank reference/);
assert.ok(matchesSource(url, "x.csv", COLUMNS.join(",")).ok);
assert.ok(!matchesSource(url, "x.csv", "a,b").ok);
console.log("worldbank: addresses, pages to one CSV, aggregates marked, licences from the index, model file");
