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
// Tests of the JSON-stat offices (jsonstat.js): addresses, and a dataset as one long CSV.
import assert from "node:assert/strict";
import { dataUrl, refOf, toCsv, variablesOf, jsonstatEntry, searchUrl, metadataUrl, isJsonStat, searchResults, tableOf, canChoose } from "../jsonstat.js";

const u = dataUrl({ office: "ssb", table: "07459", filter: { Region: ["0"], Tid: ["2025", "2026"], Kjonn: "*" } });
assert.equal(u, "https://data.ssb.no/api/pxwebapi/v2/tables/07459/data?lang=en&outputFormat=json-stat2&valueCodes[Region]=0&valueCodes[Tid]=2025,2026&valueCodes[Kjonn]=*#json-stat");
assert.ok(isJsonStat(u));
assert.deepEqual(refOf(u), { office: "SSB", table: "07459" });
assert.deepEqual(refOf(dataUrl({ office: "CSO", table: "CPM01" })), { office: "CSO", table: "CPM01" });
assert.throws(() => dataUrl({ office: "SSB", table: "07459", filter: { Region: ["0&x=1"] } }), /characters/);
assert.throws(() => dataUrl({ office: "XX", table: "1" }), /unknown office/);
assert.throws(() => dataUrl({ office: "SSB", table: "../x" }), /no table id/);
assert.match(searchUrl("SCB", "unemployment rate"), /tables\?lang=en&query=unemployment%20rate/);
assert.match(searchUrl("CSO"), /ReadCollection$/);
assert.match(metadataUrl("CSO", "CPM01"), /ReadMetadata\/CPM01\//);
assert.equal(jsonstatEntry({ office: "scb", table: "TAB638" }).licence, "CC0");

const js = { class: "dataset", updated: "2026-02-25T07:00:00Z", id: ["Kjonn", "Tid"], size: [2, 2],
  dimension: { Kjonn: { label: "sex", category: { index: { 1: 1, 2: 0 }, label: { 1: "Males", 2: "Females" } } }, Tid: { label: "year", category: { index: ["2025", "2026"], label: { 2025: "2025", 2026: "2026" } } } },
  value: [37438, 37478, 39189, null], status: { 3: ".." } };
assert.deepEqual(variablesOf(js)[0].codes.map((c) => c.id), ["2", "1"]);
const r = toCsv(js);
assert.equal(r.rows, 4);
assert.equal(r.version, "2026-02-25T07:00:00Z");
assert.equal(r.csv, "Kjonn,Kjonn_title,Tid,Tid_title,value,status\n2,Females,2025,2025,37438,\n2,Females,2026,2026,37478,\n1,Males,2025,2025,39189,\n1,Males,2026,2026,,..\n");
assert.throws(() => toCsv(js, { maxRows: 3 }), /4 figures/);

// Statistics Denmark (A10, rest): StatBank API, JSON-stat 1.0 in a "dataset" wrapper; an answer as it came on 2026-12-19.
const dkUrl = dataUrl({ office: "DST", table: "FOLK1A", filter: { "OMRÅDE": ["000"], "KØN": ["1"], ALDER: ["30"], Tid: ["2020K1"] } });
assert.match(dkUrl, /^https:\/\/api\.statbank\.dk\/v1\/data\/FOLK1A\/JSONSTAT\?lang=en&OMR%C3%85DE=000&K%C3%98N=1&ALDER=30&Tid=2020K1/);
assert.deepEqual(refOf(dkUrl), { office: "DST", table: "FOLK1A" });
assert.ok(canChoose("DST") && canChoose("SCB") && !canChoose("CSO"));
assert.match(searchUrl("DST", "population"), /\/tables\?lang=en&format=JSON&searchText=population/);
assert.match(metadataUrl("DST", "FOLK1A"), /\/tableinfo\/FOLK1A\?lang=en&format=JSON/);
assert.throws(() => dataUrl({ office: "DST", table: "FOLK1A", filter: { "OMRÅDE&x": ["1"] } }), /no variable name/);
const dk = {"dataset": {"dimension": {"OMRÅDE": {"label": "region", "category": {"index": {"000": 0}, "label": {"000": "All Denmark"}}}, "KØN": {"label": "sex", "category": {"index": {"1": 0}, "label": {"1": "Men"}}}, "ALDER": {"label": "age", "category": {"index": {"30": 0}, "label": {"30": "30 years"}}}, "ContentsCode": {"label": "Indhold", "category": {"index": {"FOLK1A": 0}, "label": {"FOLK1A": "Population at the first day of the quarter"}, "unit": {"FOLK1A": {"base": "Number", "decimals": 0}}}}, "Tid": {"label": "time", "category": {"index": {"2020K1": 0}, "label": {"2020K1": "2020Q1"}}}, "id": ["OMRÅDE", "KØN", "ALDER", "ContentsCode", "Tid"], "size": [1, 1, 1, 1, 1], "role": {"geo": ["OMRÅDE"], "metric": ["ContentsCode"], "time": ["Tid"]}}, "label": "Population at the first day of the quarter by region, sex, age, Indhold and time", "source": "Statistics Denmark", "updated": "2026-11-10T07:00:00Z", "value": [38816], "extension": {"px": {"infofile": "https://www.dst.dk/documentationofstatistics/4a12721d-a8b0-4bde-82d7-1d1c6f319de3", "tableid": "FOLK1A", "decimals": 0}}}};
const dr = toCsv(dk);
assert.equal(dr.rows, 1);
assert.equal(dr.version, "2026-11-10T07:00:00Z");
assert.match(dr.csv, /^OMRÅDE,OMRÅDE_title,KØN,KØN_title,ALDER,ALDER_title,ContentsCode,ContentsCode_title,Tid,Tid_title,value\n000,All Denmark,1,Men,30,30 years,FOLK1A,/);
assert.match(dr.csv, /2020K1,2020Q1,38816\n$/);
assert.deepEqual(variablesOf(dk).map((v) => v.id), ["OMRÅDE", "KØN", "ALDER", "ContentsCode", "Tid"]);
assert.deepEqual(searchResults("DST", [{ id: "FOLK1A", text: "Population at the first day of the quarter", firstPeriod: "2008Q1", latestPeriod: "2026Q4", active: true }, { id: "OLD1", text: "x", active: false }]),
  [{ id: "FOLK1A", label: "Population at the first day of the quarter", firstPeriod: "2008Q1", lastPeriod: "2026Q4", updated: undefined }]);
const ti = tableOf("DST", { text: "Population", updated: "2026-11-10T08:00:00", variables: [{ id: "KØN", text: "sex", values: [{ id: "1", text: "Men" }, { id: "2", text: "Women" }] }] });
assert.deepEqual(ti.vars, [{ id: "KØN", title: "sex", codes: [{ id: "1", title: "Men" }, { id: "2", title: "Women" }] }]);
assert.equal(jsonstatEntry({ office: "dst", table: "FOLK1A" }).licence, "CC BY 4.0");

// An answer with fewer figures than cells is refused (the Philippines' json-stat2 held one figure, 1; 2026-12-27).
{
  const J = await import("../jsonstat.js"), js = { id: ["a"], size: [2], dimension: { a: { category: { index: ["x", "y"] } } } };
  assert.throws(() => J.toCsv({ ...js, value: [1] }), /1 figures for 2 cells/);
  assert.equal(J.toCsv({ ...js, value: { 1: 5 } }).csv, "a,a_title,value\nx,x,\ny,y,5\n", "a sparse answer names its cells");
  // Words in the office's own language find the same tables, with their English titles.
  const get = async (u) => (/lang=no/.test(u) ? { tables: [{ id: "1", label: "Ledige" }, { id: "9", label: "Bare norsk" }] } : /query=/.test(u) ? { tables: [] } : { tables: [{ id: "1", label: "Unemployed" }, { id: "2", label: "Other" }] });
  assert.deepEqual((await J.search("SSB", "arbeidsledighet", get)).map((t) => t.label), ["Unemployed"]);
}
console.log("jsonstat: PxWebApi 2, PxStat and StatBank (Denmark) addresses, escaping refused, and JSON-stat as one long CSV");
