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
import { tableOf as X_tableOf, PROFILES, dataUrl, catalogueUrl, structureUrl, dimensionsOf, buildKey, sdmxEntry, definitionDiffs, SDMX_HINT } from "../sdmx.js";
import { checkModel, newModel, runnable } from "../model-file.js";

assert.deepEqual(Object.keys(PROFILES), ["ESTAT", "OECD", "ECB", "ABS", "ILO", "UNICEF", "UAE"]);
for (const [k, p] of Object.entries(PROFILES)) assert.equal(p.licence, k === "ECB" ? "ECB reuse with attribution" : k === "UNICEF" ? "CC BY 3.0 IGO" : "CC BY 4.0"); // licences checked 2026-12-18; UNICEF and the UAE 2026-12-22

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
  assert.ok(Object.keys(PROFILES).every(hasCodes));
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

// Choosing codes at Eurostat, the OECD, the ILO and the ABS (2026-12-22), shaped as their answers of that day.
{
  const { dimTitles, tableOf, codesUrl, previewUrl, seriesOf, describeSeries, keepOf } = await import("../sdmx.js");
  const q = "?references=all&detail=referencepartial";
  assert.equal(codesUrl({ provider: "ESTAT", flow: "une_rt_m" }), "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/dataflow/ESTAT/une_rt_m/latest?references=descendants&detail=referencepartial");
  assert.equal(codesUrl({ provider: "OECD", flow: "OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0" }), `https://sdmx.oecd.org/public/rest/dataflow/OECD.SDD.TPS/DSD_LFS@DF_IALFS_UNE_M/1.0${q}`);
  assert.equal(codesUrl({ provider: "ILO", flow: "DF_X" }), `https://sdmx.ilo.org/rest/dataflow/ILO/DF_X/1.0${q}`);
  assert.equal(codesUrl({ provider: "ABS", flow: "CPI" }), `https://data.api.abs.gov.au/rest/dataflow/ABS/CPI/latest${q}`);
  assert.throws(() => codesUrl({ provider: "OECD", flow: "a/../b" }), /no dataflow id/);

  // Eurostat: ids in lower case, names in three languages, annotations before the names.
  const names = (en, de) => `<c:Name xml:lang="de">${de}</c:Name><c:Name xml:lang="en">${en}</c:Name>`;
  const dim = (id, pos, list, scheme = "UNE") => `<s:Dimension id="${id}" position="${pos}" urn="u"><s:ConceptIdentity><Ref agencyID="E" class="Concept" id="${id}" maintainableParentID="${scheme}" package="conceptscheme" /></s:ConceptIdentity><s:LocalRepresentation><s:Enumeration><Ref agencyID="E" class="Codelist" id="${list}" package="codelist" version="1.0" /></s:Enumeration></s:LocalRepresentation></s:Dimension>`;
  const list = (id, codes, version = "1.0") => `<s:Codelist agencyID="E" id="${id}" version="${version}">${names(`${id} list`, "Liste")}${codes.map(([c, en, de]) => `<s:Code id="${c}" urn="u"><c:Annotations><c:Annotation><c:AnnotationTitle>Y</c:AnnotationTitle></c:Annotation></c:Annotations>${names(en, de)}</s:Code>`).join("")}</s:Codelist>`;
  const estat = `<s:Dataflow id="UNE_RT_M" agencyID="E"><c:Annotations><c:Annotation><c:AnnotationTitle>2016</c:AnnotationTitle></c:Annotation></c:Annotations>${names("Unemployment by sex &#8211; monthly", "Arbeitslosigkeit")}</s:Dataflow>
    ${list("FREQ", [["M", "Monthly", "Monatlich"]])}${list("UNIT", [["PC_ACT", "Percentage of labour force", "Prozent"]])}${list("GEO", [["NL", "Netherlands", "Niederlande"], ["DE", "Germany", "Deutschland"]])}${list("GEO", [["X", "Other version", "X"]], "2.0")}
    <s:ConceptScheme id="UNE"><c:Name xml:lang="en">x</c:Name><s:Concept id="geo">${names("Geopolitical entity", "Geopolitische Einheit")}</s:Concept><s:Concept id="freq">${names("Time frequency", "Frequenz")}</s:Concept></s:ConceptScheme>
    <s:DimensionList id="DimensionDescriptor">${dim("freq", 1, "FREQ")}${dim("unit", 2, "UNIT")}${dim("geo", 3, "GEO")}<s:TimeDimension id="TIME_PERIOD" position="4"/></s:DimensionList>`;
  const t = tableOf(estat), dims = t.dims.map((d) => d.id);
  assert.equal(t.title, "Unemployment by sex – monthly");
  assert.deepEqual(t.dims, [{ id: "freq", name: "Time frequency", codes: [{ id: "M", title: "Monthly" }] }, { id: "unit", codes: [{ id: "PC_ACT", title: "Percentage of labour force" }] },
    { id: "geo", name: "Geopolitical entity", codes: [{ id: "NL", title: "Netherlands" }, { id: "DE", title: "Germany" }] }]);
  const csv = "DATAFLOW,LAST UPDATE,freq,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG\r\nE:UNE(1.0),18/12/26,M,PC_ACT,DE,2026-10,4.1,\r\nE:UNE(1.0),18/12/26,M,PC_ACT,NL,2026-11,4.2,\r\n";
  assert.deepEqual(describeSeries(seriesOf(csv, dims), t), [{ key: "M.PC_ACT.DE", title: "Germany", unit: "Percentage of labour force", period: "2026-10", value: 4.1 }, { key: "M.PC_ACT.NL", title: "Netherlands", unit: "Percentage of labour force", period: "2026-11", value: 4.2 }]);
  assert.equal(describeSeries(seriesOf(csv.split("\r\n").slice(0, 2).join("\n"), dims), t)[0].title, "Monthly · Percentage of labour force · Germany", "a single series is named in full");
  assert.throws(() => seriesOf("<fault>a,b</fault>\nx,y", dims), /no SDMX-CSV/);
  assert.deepEqual(keepOf(dims, "M..NL+DE"), ["unit"], "geo is the area, also in lower case");
  assert.deepEqual(dimTitles(t.dims), { freq: "Time frequency", ref_area: "Geopolitical entity" }, "the area has the name io.sdmx_source gives its column");
  assert.deepEqual(dimTitles([{ id: "REF_AREA", name: "Reference area" }, { id: "REGION", name: "Region" }, { id: "SEX", name: "Sex" }, { id: "AGE" }]), { ref_area: "Reference area", region: "Region", sex: "Sex" }, "one area only");
  assert.ok(previewUrl({ provider: "ESTAT", flow: "une_rt_m", key: "M.PC_ACT.NL" }).endsWith("une_rt_m/M.PC_ACT.NL?format=SDMX-CSV&lastNObservations=1#sdmx-csv"));

  // The OECD, ILO and ABS say which codes hold data; the unit can be an attribute, with a multiplier.
  const region = (codes, inc = "true") => `<s:CubeRegion include="${inc}"><c:KeyValue id="geo">${codes.map((c) => `<c:Value>${c}</c:Value>`).join("")}</c:KeyValue></s:CubeRegion>`;
  const cons = (type, flow, body) => `<s:ContentConstraint id="C" type="${type}"><s:ConstraintAttachment><s:Dataflow><Ref id="${flow}" class="Dataflow" /></s:Dataflow></s:ConstraintAttachment>${body}</s:ContentConstraint>`;
  const geo = (x) => tableOf(estat + x).dims[2].codes.map((c) => c.id).join();
  assert.equal(geo(cons("Actual", "UNE_RT_M", region(["NL"]))), "NL");
  assert.equal(geo(cons("Actual", "UNE_RT_M", region(["NL"])) + cons("Actual", "UNE_RT_M", region(["DE"]))), "NL,DE", "two releases count together");
  assert.equal(geo(cons("Allowed", "UNE_RT_M", region(["NL"]))), "NL,DE", "allowed is not the same as in use");
  assert.equal(geo(cons("Actual", "OTHER", region(["NL"]))), "NL,DE", "a constraint on another dataflow");
  assert.equal(geo(cons("Actual", "UNE_RT_M", region(["NL"], "false"))), "NL,DE");
  assert.equal(geo(cons("Actual", "UNE_RT_M", region(["ZZ"]))), "NL,DE", "never an empty list");
  const attrUnit = estat.replace(dim("unit", 2, "UNIT"), "") + `<s:AttributeList><s:Attribute id="UNIT_MEASURE"><s:LocalRepresentation><s:Enumeration><Ref class="Codelist" agencyID="E" id="UNIT" version="1.0"/></s:Enumeration></s:LocalRepresentation></s:Attribute></s:AttributeList>`;
  const au = tableOf(attrUnit);
  assert.deepEqual(au.dims.map((d) => d.id), ["freq", "geo"]);
  assert.equal(describeSeries(seriesOf("freq,geo,TIME_PERIOD,OBS_VALUE,UNIT_MEASURE,UNIT_MULT\nM,NL,2026-11,9.8,PC_ACT,3\n", ["freq", "geo"]), au)[0].unit, "thousands, Percentage of labour force");
  
assert.throws(() => X_tableOf('<s:Dataflow id="A" isExternalReference="true"><c:Name>Productivity levels</c:Name></s:Dataflow>'), /'Productivity levels' but keeps its figures elsewhere/);
console.log("sdmx: codes and names of Eurostat, the OECD, the ILO and the ABS");
}
