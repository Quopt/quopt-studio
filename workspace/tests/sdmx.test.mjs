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
// SDMX profiles and references (ROADMAP 7p, ADR-0032). Run: node app/workspace/tests/sdmx.test.mjs
import assert from "node:assert/strict";
import { PROFILES, dataUrl, catalogueUrl, structureUrl, dimensionsOf, buildKey, sdmxEntry, definitionDiffs, SDMX_HINT } from "../sdmx.js";
import { checkModel, newModel, runnable } from "../model-file.js";

assert.deepEqual(Object.keys(PROFILES), ["ESTAT", "OECD", "ECB", "ABS", "ILO"]);
for (const [k, p] of Object.entries(PROFILES)) assert.equal(p.licence, k === "ECB" ? "ECB reuse with attribution" : "CC BY 4.0"); // licences checked 2026-12-18

assert.equal(dataUrl({ provider: "ESTAT", flow: "une_rt_a", key: "A.Y15-74.PC_ACT.T.NL", start: 2010 }),
  "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/une_rt_a/A.Y15-74.PC_ACT.T.NL?format=SDMX-CSV&startPeriod=2010#sdmx-csv");
assert.equal(dataUrl({ provider: "ilo", flow: "DF_X", key: "NLD.A" }), "https://sdmx.ilo.org/rest/data/ILO,DF_X,1.0/NLD.A#sdmx-csv");
assert.equal(dataUrl({ provider: "OECD", flow: "OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0" }), "https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0/all#sdmx-csv");
assert.ok(dataUrl({ provider: "OECD", flow: "x", key: "A" }).endsWith(SDMX_HINT));
assert.throws(() => dataUrl({ provider: "IMF", flow: "x" }), /unknown SDMX provider/);
assert.throws(() => dataUrl({ provider: "ESTAT", flow: "x", key: "A/../B" }), /may only hold codes/);
assert.equal(catalogueUrl("ESTAT"), "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/dataflow/ESTAT/all/latest");
assert.equal(structureUrl({ provider: "OECD", flow: "OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0" }), "https://sdmx.oecd.org/public/rest/dataflow/OECD.SDD.TPS/DSD_LFS@DF_IALFS_UNE_M/1.0?references=datastructure");

const xml = `<str:DataStructureComponents><str:DimensionList id="DimensionDescriptor">
  <str:Dimension id="GEO" position="3"><x/></str:Dimension><str:Dimension id="FREQ" position="1"/>
  <str:Dimension id="UNIT" position="2"/><str:TimeDimension id="TIME_PERIOD" position="4"/></str:DimensionList></str:DataStructureComponents>`;
const dims = dimensionsOf(xml);
assert.deepEqual(dims, ["FREQ", "UNIT", "GEO"]);
assert.equal(buildKey(dims, { FREQ: "A", GEO: ["NL", "DE"] }), "A..NL+DE");
assert.throws(() => buildKey(dims, { AGE: "Y15" }), /not dimensions/);

// Definitions: only the fields that differ are listed, with every source's value.
const d = definitionDiffs([
  { name: "eurostat", definition: { measure: "Unemployment rate", age: "15-74", unit: "% of labour force" } },
  { name: "oecd", definition: { measure: "unemployment rate", age: "15 and over", unit: "% of labour force" } },
  { name: "ilo", definition: { measure: "Unemployment rate", age: "15 and over", method: "modelled" } },
]);
assert.deepEqual(d.rows.map((r) => r[0]), ["unit", "age", "method"]);
assert.deepEqual(d.rows[1], ["age", "15-74", "15 and over", "15 and over"]);
assert.match(d.text, /differ in 3 point/);
assert.match(definitionDiffs([{ name: "a" }, { name: "b", definition: { age: "15+" } }]).text, /No definition stated for: a/);

// In a model file: the source follows from the reference, and a mismatch is a problem.
const m = newModel({ steps: [{ id: "s", module: "io.sdmx_source", version: "1.0.0", params: { data: "u" } }] }, { id: "t", title: "T" });
m.data.u = sdmxEntry({ provider: "ESTAT", flow: "une_rt_a", key: "A.NL" });
m.catalogues = { eurostat: { sdmx: { provider: "ESTAT" } } };
assert.deepEqual(checkModel(m), []);
const wf = runnable(m.pipeline, m);
assert.equal(wf.steps[0].params.path, "remote/u.csv");
assert.equal(wf.refs["remote/u.csv"].url, m.data.u.source);
m.data.u.sdmx.key = "A.DE";
assert.match(checkModel(m).join(), /does not match its sdmx reference/);
m.data.u.sdmx.key = "A.NL";
m.catalogues.imf = { sdmx: { provider: "IMF" } };
assert.match(checkModel(m).join(), /catalogue 'imf'/);
console.log("sdmx tests passed");

// A10: the ECB and ABS write structure: instead of str:, and ABS names flows as ABS,CPI.
{
  const { dimensionsOf: dims, structureUrl: su } = await import("../sdmx.js");
  const xml = `<structure:DataStructureComponents><structure:DimensionList id="DimensionDescriptor"><structure:Dimension id="FREQ" position="1"/><structure:Dimension id="CURRENCY" position="2"/><structure:TimeDimension id="TIME_PERIOD" position="3"/></structure:DimensionList></structure:DataStructureComponents>`;
  assert.deepEqual(dims(xml), ["FREQ", "CURRENCY"]);
  assert.equal(su({ provider: "ABS", flow: "CPI" }), "https://data.api.abs.gov.au/rest/dataflow/ABS/CPI/latest?references=datastructure");
  assert.equal(su({ provider: "ECB", flow: "EXR" }), "https://data-api.ecb.europa.eu/service/dataflow/ECB/EXR/latest?references=datastructure");
  console.log("sdmx: ECB and ABS structures (structure: prefix) and ABS flow names");
}
assert.equal(structureUrl({ provider: "ESTAT", flow: "une_rt_a" }), "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/datastructure/ESTAT/UNE_RT_A");

// Choosing codes (ECB, 2026-12-22): the structure with its code lists, keys, a preview and what to keep.
{
  const { tableOf, codesUrl, hasCodes, previewUrl, seriesOf, keepOf, THIRD_PARTY } = await import("../sdmx.js");
  // As the ECB answers dataflow/ECB/EXR/latest?references=descendants (shortened).
  const xml = `<str:Codelists><str:Codelist urn="x" agencyID="ECB" id="CL_CURRENCY" version="1.0"><com:Name xml:lang="en">Currency code list</com:Name><str:Code urn="u" id="USD"><com:Name xml:lang="en">US dollar</com:Name></str:Code><str:Code urn="u" id="GBP"><com:Name xml:lang="en">UK pound &amp; more</com:Name></str:Code></str:Codelist>
    <str:Codelist id="CL_FREQ"><str:Code id="D"><com:Name xml:lang="en">Daily</com:Name></str:Code></str:Codelist></str:Codelists>
    <str:Dataflows><str:Dataflow urn="d" id="EXR"><com:Name xml:lang="en">Exchange Rates</com:Name></str:Dataflow></str:Dataflows>
    <str:DimensionList id="DimensionDescriptor"><str:Dimension id="CURRENCY" position="2"><str:ConceptIdentity><Ref id="CURRENCY" class="Concept"/></str:ConceptIdentity><str:LocalRepresentation><str:Enumeration><Ref package="codelist" agencyID="ECB" id="CL_CURRENCY" version="1.0" class="Codelist"/></str:Enumeration></str:LocalRepresentation></str:Dimension>
    <str:Dimension id="FREQ" position="1"><str:LocalRepresentation><str:Enumeration><Ref package="codelist" id="CL_FREQ" class="Codelist"/></str:Enumeration></str:LocalRepresentation></str:Dimension><str:TimeDimension id="TIME_PERIOD" position="3"/></str:DimensionList>`;
  const t = tableOf(xml);
  assert.equal(t.title, "Exchange Rates");
  assert.deepEqual(t.dims, [{ id: "FREQ", codes: [{ id: "D", title: "Daily" }] }, { id: "CURRENCY", codes: [{ id: "USD", title: "US dollar" }, { id: "GBP", title: "UK pound & more" }] }]);
  assert.ok(hasCodes("ecb") && !hasCodes("OECD"));
  assert.equal(codesUrl({ provider: "ECB", flow: "EXR" }), "https://data-api.ecb.europa.eu/service/dataflow/ECB/EXR/latest?references=descendants");
  assert.throws(() => codesUrl({ provider: "ECB", flow: "../x" }), /no dataflow id/);
  assert.equal(previewUrl({ provider: "ECB", flow: "EXR", key: "D.USD", start: 2020 }), "https://data-api.ecb.europa.eu/service/data/EXR/D.USD?format=csvdata&lastNObservations=1#sdmx-csv");
  const csv = 'KEY,FREQ,CURRENCY,TIME_PERIOD,OBS_VALUE,TITLE,TITLE_COMPL,UNIT\r\nEXR.D.USD,D,USD,2026-12-18,1.07,US dollar/Euro,"ECB reference exchange rate, US dollar/Euro",USD\r\nEXR.D.USD,D,USD,2026-12-21,1.0707,US dollar/Euro,"ECB reference exchange rate, US dollar/Euro",USD\r\nEXR.D.GBP,D,GBP,2026-12-21,,Pound,,GBP\r\n';
  assert.deepEqual(seriesOf(csv, ["FREQ", "CURRENCY"]), [
    { key: "D.USD", title: "ECB reference exchange rate, US dollar/Euro", unit: "USD", period: "2026-12-21", value: 1.0707 },
    { key: "D.GBP", title: "Pound", unit: "GBP", period: "2026-12-21", value: null }]);
  const dims = ["FREQ", "REF_AREA", "ITEM"];
  assert.deepEqual(keepOf(dims, "M.NL+DE.X"), [], "several areas need no extra column");
  assert.deepEqual(keepOf(dims, "M.NL.X+Y"), ["ITEM"]);
  assert.deepEqual(keepOf(dims, ".NL."), ["FREQ", "ITEM"]);
  assert.deepEqual(keepOf(dims, "all"), ["FREQ", "ITEM"]);
  // Third-party data at the ECB: only the key interest rates of FM are its own.
  assert.equal(sdmxEntry({ provider: "ECB", flow: "FM", key: "D.U2.EUR.4F.KR.DFR.LEV" }).licence, PROFILES.ECB.licence);
  assert.equal(sdmxEntry({ provider: "ECB", flow: "FM", key: "A.GB.EUR.4F.CY.EUCRBRDT.HSTA" }).licence, THIRD_PARTY);
  assert.equal(sdmxEntry({ provider: "ECB", flow: "EXR", key: "D.USD.EUR.SP00.A" }).licence, PROFILES.ECB.licence);
  console.log("sdmx: codes, preview, kept dimensions and third-party data of the ECB");
}
