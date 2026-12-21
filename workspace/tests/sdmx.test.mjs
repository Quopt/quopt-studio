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
