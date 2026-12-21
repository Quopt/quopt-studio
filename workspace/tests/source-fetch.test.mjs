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
// node app/workspace/tests/source-fetch.test.mjs — fetching sources straight from the browser (A9b).
import assert from "node:assert/strict";
import { request, explainFetch, matchesSource, isSdmx, SDMX_ACCEPT } from "../source-fetch.js";

const E = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/une_rt_a/A.Y15-74.PC_ACT.T.NL?format=SDMX-CSV#sdmx-csv";
assert.equal(isSdmx(E), true);
assert.deepEqual(request(E), { url: E.split("#")[0], init: { headers: { Accept: SDMX_ACCEPT } } });
assert.deepEqual(request("https://x.org/a.csv"), { url: "https://x.org/a.csv", init: {} });

assert.equal(explainFetch(new TypeError("Failed to fetch"), { url: E }).kind, "blocked");
assert.match(explainFetch(new TypeError("x"), { url: E }).message, /direct link on the Data page/);
assert.equal(explainFetch(null, { url: E, online: false }).kind, "offline");
assert.match(explainFetch(null, { url: "https://data.example.org/a", allowed: false }).message, /Settings → Data hosts/);
assert.match(explainFetch(null, { url: E, status: 403 }).message, /HTTP 403 \(refused/);
assert.match(explainFetch(null, { url: E, status: 500 }).message, /try again later/);

assert.equal(matchesSource(E, "data.csv", "DATAFLOW,LAST UPDATE,freq,age,unit,sex,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG", "ESTAT:UNE_RT_A(1.0),01/12/25,A,Y15-74,PC_ACT,T,NL,2020,4.9,").ok, true);
assert.match(matchesSource(E, "x.csv", "DATAFLOW,TIME_PERIOD,OBS_VALUE", "ESTAT:LFSA_URGAED(1.0),2020,3").why, /dataflow ESTAT:LFSA_URGAED\(1.0\), the source is UNE_RT_A/);
assert.equal(matchesSource(E, "x.csv", "\uFEFFSTRUCTURE,STRUCTURE_ID,ACTION,REF_AREA:Reference area,TIME_PERIOD:Time,OBS_VALUE").ok, true, "OECD labelled headers");
assert.match(matchesSource(E, "x.csv", "region,year,value").why, /no SDMX-CSV/);
assert.equal(matchesSource("https://x.org/data/a.parquet", "a.parquet").ok, true);
assert.match(matchesSource("https://x.org/data/a.parquet", "a.csv").why, /\.parquet file, this is a \.csv/);
const CBSU = "https://datasets.cbs.nl/odata/v1/CBS/86161NED/Observations#cbs-odata";
assert.equal(matchesSource(CBSU, "x.csv", "RegioS,RegioS_title,Measure,Measure_title,Unit,Value").ok, true);
assert.equal(matchesSource(CBSU, "x.csv", "a,b,c").ok, false);
console.log("source-fetch: SDMX asked for as CSV, failures explained, a dropped file checked against its source");
