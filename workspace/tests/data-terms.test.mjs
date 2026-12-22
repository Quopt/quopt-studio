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
// The terms of use of data in plain words (data-terms.js): every connected source has terms,
// a licence the app does not know is never called open, and the answer survives a copy of the
// data into the model file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { termsOf, termsOfSource, termsText } from "../data-terms.js";
import { DATA_SOURCES } from "../data-sources.js";
import { sdmxEntry } from "../sdmx.js";
import { openDataEntry, OPEN_SOURCES } from "../open-data.js";
import { sourcesFor } from "../model-file.js";

const cat = JSON.parse(readFileSync(new URL("../../data/sources.json", import.meta.url), "utf8")).sources;
for (const s of DATA_SOURCES) {
  const t = termsOfSource(s.adapter, cat.find((x) => x.adapter === s.adapter)?.licence);
  assert.equal(t.state, "open", `${s.name}: ${t.summary}`);
  assert.match(t.summary, /also commercially/, s.name);
  assert.ok(t.url || /public domain/i.test(t.licence) || t.licence === "Per dataset", `${s.name}: a link to the terms`);
}
// Every publisher with terms of its own says what to do; none falls back to the general text.
for (const [k, o] of Object.entries(OPEN_SOURCES)) if (/own|Licence$|licence of|Free use/.test(o.licence)) {
  const t = termsOf(openDataEntry({ source: k, table: "x", filter: {} }));
  assert.ok(t.must.length && /own terms/.test(t.summary) && t.url.startsWith("https://"), k);
}
const state = (licence) => termsOf({ licence }).state;
for (const l of ["CC BY 4.0", "CC-BY-4.0", "https://creativecommons.org/licenses/by/4.0/", "CC BY 3.0 IGO", "CC0", "CC0-1.0", "Public domain (US government)", "ODC-By", "LicenseRef-Facts", "CC BY 4.0; original figures CC BY 3.0 IGO"]) assert.equal(state(l), "open", l);
for (const l of ["CC BY-NC 4.0", "CC-BY-NC-4.0", "https://creativecommons.org/licenses/by-nc-sa/3.0/", "CC BY-ND 4.0", "CC-BY-SA-4.0", "ODbL", "Free-of-Charge Non-commercial User Agreement", "third-party data: needs the permission of its originator", "not to be passed on"]) assert.equal(state(l), "limits", l);
for (const l of ["JSTOR terms (Maker)", "© Energy Institute 2026", "not checked: see the indicator's metadata at the World Bank"]) assert.equal(state(l), "check", l);
assert.equal(state(""), "none");
assert.equal(termsOf(undefined).state, "none");
assert.match(termsOf({ licence: "CC BY-NC 4.0" }).summary, /not commercially/);
assert.equal(termsOf({ licence: "CC BY 3.0 IGO" }).url, "https://creativecommons.org/licenses/by/3.0/igo/");

// The ECB: its own figures, and those of third parties.
assert.match(termsText(termsOf(sdmxEntry({ provider: "ECB", flow: "EXR", key: "D.USD.EUR.SP00.A" }))), /Name the ECB.*calculate/);
assert.equal(termsOf(sdmxEntry({ provider: "ECB", flow: "FM", key: "M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA" })).state, "limits");
// Data copied into the model file have no address any more, and keep their terms.
const { opendata: _o, source: _s, ...kept } = openDataEntry({ source: "STATCAN", table: "x", filter: {} });
assert.match(termsText(termsOf(kept)), /Adapted from Statistics Canada/);
// An older model file that names the source and not the licence.
assert.equal(termsOf({ sdmx: { provider: "ESTAT", flow: "une_rt_a" } }).licence, "CC BY 4.0");
assert.equal(termsOf({ sdmx: { provider: "ECB", flow: "DCM", key: "x" } }).state, "limits");
for (const e of [{ worldbank: { indicator: "X" } }, { opendata: { source: "CHILE", table: "x" } }, { sdmx: { provider: "GONE", flow: "x" } }]) assert.equal(termsOf(e).state, "none");
// An export names the terms next to the source.
const src = sourcesFor({ steps: [{ id: "a", params: { data: "d" } }] }, { data: { d: { ...kept, title: "Jobs" } } }, "a");
assert.match(src[0].terms, /Full terms: https:\/\/statcan/);
console.log("data-terms tests passed");
