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
// Does a source have newer figures than the local copy? (owner, 2026-12-22: checked for
import assert from "node:assert/strict";
import { flowOf, versionRequest, isOld, within, MAX_AGE_MS } from "../source-version.js";
import { dataUrl } from "../sdmx.js";

const ESTAT = dataUrl({ provider: "ESTAT", flow: "une_rt_a", key: "A.Y15-74.PC_ACT.T.NL", start: "2010" });
const OECD = dataUrl({ provider: "OECD", flow: "OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0", key: "all" });
const ILO = dataUrl({ provider: "ILO", flow: "DF_UNE_2EAP_SEX_AGE_RT", key: "all" });
const ABS = dataUrl({ provider: "ABS", flow: "ABS,CPI,1.1.0", key: "all" });
const ECB = dataUrl({ provider: "ECB", flow: "EXR", key: "D.USD.EUR.SP00.A" });

assert.deepEqual(flowOf(OECD), { provider: "OECD", flow: ["OECD.SDD.TPS", "DSD_LFS@DF_IALFS_UNE_M", "1.0"] });
assert.equal(flowOf("https://example.org/data/x#sdmx-csv"), null);
assert.equal(versionRequest(ECB), null, "the ECB states no version: compared by content");
assert.equal(versionRequest("https://example.org/a.csv"), null);
assert.equal(versionRequest(ESTAT).url, "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/dataflow/ESTAT/une_rt_a/latest");
assert.equal(versionRequest(OECD).url, "https://sdmx.oecd.org/public/rest/dataflow/OECD.SDD.TPS/DSD_LFS@DF_IALFS_UNE_M/1.0?references=contentconstraint");
assert.equal(versionRequest(ILO).url, "https://sdmx.ilo.org/rest/dataflow/ILO/DF_UNE_2EAP_SEX_AGE_RT/1.0");
assert.match(versionRequest(ABS).url, /\/dataflow\/ABS\/CPI\/1\.1\.0\?references=contentconstraint$/);

// Eurostat and ILO: an annotation with the type after the title (answers of 2026-12-22).
const estat = `<c:Annotations><c:Annotation><c:AnnotationTitle>2026-12-10T23:00:00+0100</c:AnnotationTitle><c:AnnotationType>UPDATE_DATA</c:AnnotationType></c:Annotation><c:Annotation><c:AnnotationTitle>2026-11-06T23:00:00+0100</c:AnnotationTitle><c:AnnotationType>UPDATE_STRUCTURE</c:AnnotationType></c:Annotation></c:Annotations>`;
assert.equal(versionRequest(ESTAT).read(estat), "sdmx:ESTAT:une_rt_a:2026-12-10T23:00:00+0100");
assert.equal(versionRequest(ESTAT).read("<x/>"), "", "nothing stated");
const ilo = `<common:Annotation>\n<common:AnnotationTitle>19/12/2026 08:29:02</common:AnnotationTitle>\n<common:AnnotationType>LAST_UPDATE</common:AnnotationType></common:Annotation>`;
assert.equal(versionRequest(ILO).read(ilo), "sdmx:ILO:DF_UNE_2EAP_SEX_AGE_RT:19/12/2026 08:29:02");
// OECD and ABS: the newest actual constraint that is in force; one in the future is under embargo.
const abs = `<structure:ContentConstraint id="CR_A_CPI" validFrom="2026-10-28T01:00:00Z" validTo="2026-11-25T00:59:59Z" type="Actual"><structure:ContentConstraint id="CR_B_CPI" validFrom="2026-11-25T01:00:00Z" type="Actual"><structure:ContentConstraint id="CR_X" validFrom="2026-12-01T01:00:00Z" type="Allowed">`;
assert.equal(versionRequest(ABS).read(abs, Date.parse("2026-12-22")), "sdmx:ABS:CPI:2026-11-25T01:00:00Z");
assert.equal(versionRequest(ABS).read(abs, Date.parse("2026-11-20")), "sdmx:ABS:CPI:2026-10-28T01:00:00Z");

const now = Date.now();
assert.equal(isOld({ storedAt: now - 1000 }, now), false);
assert.equal(isOld({ storedAt: now - MAX_AGE_MS - 1 }, now), true);
assert.equal(isOld({ storedAt: 1, checkedAt: now - 1000 }, now), false, "checked a moment ago");
assert.deepEqual(await within(Promise.resolve(3), 50), { value: 3 });
assert.deepEqual(await within(new Promise(() => {}), 5), { late: true });
await assert.rejects(within(Promise.reject(new Error("no")), 50), /no/);
console.log("source-version tests passed");
