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
// Tests of the CBS OData v4 adapter (cbs.js), with a fake CBS.
import assert from "node:assert/strict";
import { dataUrl, refOf, searchUrl, cbsEntry, fetchCsv, checkSelection, questions, isCbs } from "../cbs.js";

const u = dataUrl({ table: "86161NED", filter: { RegioS: ["NL01", "PV20"], Perioden: "2024JJ00" }, measures: ["M000222"] });
assert.ok(isCbs(u) && u.startsWith("https://datasets.cbs.nl/odata/v1/CBS/86161NED/Observations?$filter="));
assert.equal(decodeURIComponent(u.split("$filter=")[1].split("#")[0]), "(RegioS eq 'NL01' or RegioS eq 'PV20') and Perioden eq '2024JJ00' and Measure eq 'M000222'");
assert.deepEqual(refOf(u), { table: "86161NED" });
assert.throws(() => dataUrl({ table: "86161NED') or 1 eq 1 --" }), /no CBS table id/);
assert.throws(() => dataUrl({ table: "86161NED", filter: { RegioS: ["NL01' or 'a' eq 'a"] } }), /characters/);
assert.throws(() => dataUrl({ table: "86161NED", filter: { "Regio)S": ["NL01"] } }), /no dimension/);
assert.match(decodeURIComponent(searchUrl("Werkloosheid  regio")), /contains\(tolower\(Title\),'werkloosheid'\) and contains\(tolower\(Title\),'regio'\)/);
assert.match(searchUrl("71486NED"), /tolower\(Identifier\) eq '71486ned'/); // the catalogue writes 71486ned but 86161NED
assert.deepEqual(cbsEntry({ table: "86161NED" }).cbs, { table: "86161NED" });
assert.equal(cbsEntry({ table: "86161NED" }).licence, "CC BY 4.0");

// A fake CBS: two dimensions, codes over two pages, observations over two pages.
const B = "https://datasets.cbs.nl/odata/v1/CBS/TEST01";
const answers = {
  [`${B}/Dimensions`]: { value: [{ Identifier: "RegioS" }, { Identifier: "Perioden" }] },
  [`${B}/MeasureCodes`]: { value: [{ Identifier: "M1", Title: "Income, average", Unit: "1 000 euro" }] },
  [`${B}/RegioSCodes`]: { value: [{ Identifier: "NL01", Title: "Nederland" }], "@odata.nextLink": `${B}/RegioSCodes?p=2` },
  [`${B}/RegioSCodes?p=2`]: { value: [{ Identifier: "PV20", Title: "Groningen, \"Stad\"" }] },
  [`${B}/PeriodenCodes`]: { value: [{ Identifier: "2024JJ00", Title: "2024" }] },
  [`${B}/Observations`]: { value: [{ Measure: "M1", RegioS: "NL01", Perioden: "2024JJ00", Value: 41.2 }], "@odata.nextLink": `${B}/Observations?p=2` },
  [`${B}/Observations?p=2`]: { value: [{ Measure: "M1", RegioS: "PV20", Perioden: "2024JJ00", Value: null, StringValue: "." }] },
};
const getJSON = async (url) => { if (url.includes("/Datasets?")) return { value: [{ Version: "202512010000" }] }; if (!(url in answers)) throw new Error(`unexpected ${url}`); return answers[url]; };
const r = await fetchCsv(`${B}/Observations#cbs-odata`, getJSON);
assert.equal(r.rows, 2);
assert.equal(r.version, "cbs:TEST01:202512010000");
assert.equal(r.csv, 'RegioS,RegioS_title,Perioden,Perioden_title,Measure,Measure_title,Unit,Value\nNL01,Nederland,2024JJ00,2024,M1,"Income, average",1 000 euro,41.2\nPV20,"Groningen, ""Stad""",2024JJ00,2024,M1,"Income, average",1 000 euro,.\n');
await assert.rejects(fetchCsv(`${B}/Observations#cbs-odata`, getJSON, { maxRows: 1 }), /more than 1 figures/);
{ // a dimension without a list of codes (postcodes, 900001NED; 2026-12-27) is not asked for one
  const get = async (url) => (url.endsWith("/Dimensions") ? { value: [{ Identifier: "PostCode6", ContainsCodes: false }] } : url.endsWith("/PostCode6Codes") ? Promise.reject(new Error("HTTP 404")) : url.endsWith("/Observations") ? { value: [{ Measure: "M1", PostCode6: "1011AC", Value: 2060 }] } : getJSON(url));
  assert.match((await fetchCsv(`${B}/Observations#cbs-odata`, get)).csv, /\n1011AC,,M1,"Income, average",1 000 euro,2060\n/);
}
// Many codes, a table id with _, and the size of a choice, asked before it is fetched (2026-12-27).
const many = Array.from({ length: 342 }, (_, i) => `GM${String(i).padStart(4, "0")}`), um = dataUrl({ table: "7052_95", filter: { RegioS: many } });
assert.match(decodeURIComponent(um), /filter=RegioS in \('GM0000','GM0001',/);
assert.deepEqual(refOf(um), { table: "7052_95" });
assert.match(decodeURIComponent(searchUrl("huishoudens")), /Status ne 'Vervallen'/);
const count = (n) => async (url) => { assert.match(url, /\$count=true&\$top=0$/); if (n instanceof Error) throw n; return { "@odata.count": n, value: [] }; };
assert.equal(await checkSelection(um, count(12)), 12);
await assert.rejects(checkSelection(um, count(0)), /no figures for this choice/);
await assert.rejects(checkSelection(um, count(100741875)), /100,741,875 figures; at most 500,000/);
await assert.rejects(checkSelection(um, count(Object.assign(new Error("HTTP 404"), { status: 404 }))), /gives no figures for it/);
assert.equal(await checkSelection(um, count(new Error("no network"))), null);
// Every municipality there ever was: more than CBS takes in one address, so asked in parts; no code is lost.
{
  const all = Array.from({ length: 605 }, (_, i) => `GM${String(i).padStart(4, "0")}`), url = dataUrl({ table: "71486ned", filter: { Perioden: ["2025JJ00"], RegioS: all } }), parts = questions(url);
  assert.ok(parts.length > 1 && parts.every((x) => new URL(x).href.length <= 7000 && /Perioden eq '2025JJ00' and RegioS in /.test(decodeURIComponent(x))));
  assert.deepEqual(parts.flatMap((x) => decodeURIComponent(x).match(/GM\d{4}/g)), all);
  assert.equal(await checkSelection(url, count(100)), 100 * parts.length);
  const asked = [], got = await fetchCsv(url, async (u) => { if (/Observations/.test(u)) { asked.push(u); return { value: [{ RegioS: "GM0000", Measure: "M", Value: 1 }] }; } return { value: /Dimensions$/.test(u) ? [{ Identifier: "RegioS", Title: "Regio" }] : [] }; });
  assert.deepEqual([asked, got.rows], [parts, parts.length]);
  assert.equal(questions(dataUrl({ table: "86161NED" })).length, 1);
}
console.log("cbs: addresses, filters that cannot be escaped, search, and a paged answer as one long CSV");
