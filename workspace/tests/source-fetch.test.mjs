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
import { request, explainFetch, matchesSource, isSdmx, SDMX_ACCEPT, askSdmx, isQueued, QUEUE_WAITS } from "../source-fetch.js";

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

// Eurostat sends a note with HTTP 200 while it prepares an answer, and the figures to the same question later (2026-12-27).
const NOTE = '<?xml version="1.0"?><env:Envelope><env:Body><ns0:syncResponse><queued><id>x</id><status>SUBMITTED</status></queued></ns0:syncResponse></env:Body></env:Envelope>';
const answer = (body, type, status = 200) => () => new Response(body, { status, headers: { "Content-Type": type } });
const asked = async (list) => { let n = 0; const waits = []; const r = await askSdmx(async () => (list[n++] ?? list.at(-1))(), { url: E, sleep: async (ms) => { waits.push(ms); } }); return { r, text: await r.text(), n, waits }; };
const CSV = answer("DATAFLOW,TIME_PERIOD,OBS_VALUE\n", "application/vnd.sdmx.data+csv;version=1.0.0"), LATER = answer(NOTE, "application/xml"), FAULT = answer("Internal server error", "text/plain", 500);
assert.equal(isQueued(NOTE), true);
assert.equal(isQueued("<m:Structure><c:Name>status</c:Name></m:Structure>"), false);
let a = await asked([LATER, LATER, CSV]);
assert.deepEqual([a.n, a.waits, a.text.slice(0, 8)], [3, QUEUE_WAITS.slice(0, 2), "DATAFLOW"]);
a = await asked([FAULT, CSV]);
assert.deepEqual([a.n, a.r.status], [2, 200], "a fault of the institute is asked once more");
a = await asked([FAULT]);
assert.deepEqual([a.n, a.r.status], [3, 500], "a fault that stays comes back as it is");
a = await asked([answer("<m:Structure/>", "application/xml")]);
assert.deepEqual([a.n, a.text], [1, "<m:Structure/>"], "a structure is an answer");
await assert.rejects(asked([LATER]), (e) => e.kind === "late" && /still preparing these figures/.test(e.message));
console.log("source-fetch: SDMX asked for as CSV, failures explained, a dropped file checked against its source");
