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
// Fetching data sources straight from the browser (ROADMAP A9b). The fragment
// #sdmx-csv marks a statistical API whose answer is made on request: it is
// asked for as SDMX-CSV and kept whole in the local cache. A source that the
// browser may not read (its host sends no CORS header, or it is not an
// allowed host) gets a direct download link and a drop zone instead.
// Pure apart from fetch; tested in tests/source-fetch.test.mjs.

import { listMissingText } from "./hosts.js";

export const SDMX_HINT = "#sdmx-csv";
export const SDMX_ACCEPT = "application/vnd.sdmx.data+csv;version=1.0.0, text/csv;q=0.9, */*;q=0.5"; // as serve.py
export const isSdmx = (url) => String(url).endsWith(SDMX_HINT);

// What fetch() gets for a source address: no fragment, and the SDMX Accept header.
export function request(url) {
  const clean = String(url).split("#")[0];
  return { url: clean, init: isSdmx(url) ? { headers: { Accept: SDMX_ACCEPT } } : {} };
}

// Why a fetch failed, in words a person can act on. kind: offline | blocked | http.
export function explainFetch(err, { url, online = true, allowed = true, listProblem = "", status = 0 } = {}) {
  let host = ""; try { host = new URL(url).hostname; } catch { /* */ }
  if (status) return { kind: "http", message: `${host} answered HTTP ${status}${status === 403 ? " (refused: often a changed key or a blocked endpoint)" : status === 404 ? " (not found)" : status >= 500 ? " (a problem at the source; try again later)" : ""}.` };
  if (!online) return { kind: "offline", message: "There is no network connection." };
  if (!allowed && listProblem) return { kind: "not_allowed", host, message: `${host} was not contacted. ${listMissingText(listProblem)}` };
  if (!allowed) return { kind: "not_allowed", host, message: `This browser may not contact ${host}. Add it under Settings → Data hosts if you trust it, then reload.` };
  // A trusted host that does send CORS headers may still refuse now and then (sdmx.ilo.org
  // answered 403 without them, 2026-12-19): the browser cannot tell that apart from no CORS.
  return { kind: "blocked", host, message: `${host} gave no answer this page may read: it sends no CORS header, or it refused or failed this time without one. Try again tomorrow; or download the file with the direct link on the Data page and drop it there, it is then used as if it had been fetched.` };
}

// Does a downloaded file look like the source it is meant for? {ok, why}.
// SDMX: an SDMX-CSV header with the dimensions of the key's dataflow; other
// sources: the same file type as the address.
export function matchesSource(url, fileName, firstLine = "", secondLine = "") {
  const head = String(firstLine).replace(/^\uFEFF/, "").toUpperCase();
  if (isSdmx(url)) {
    if (!/(^|[,;])"?(TIME_PERIOD|OBS_VALUE)"?([,;]|$)/.test(head.replace(/:[^,;]*/g, ""))) return { ok: false, why: "this is no SDMX-CSV file (it has no TIME_PERIOD or OBS_VALUE column)" };
    // The DATAFLOW column names the flow (ESTAT:UNE_RT_A(1.0)): it must be the one of the address.
    const flow = /\/data\/(?:[A-Za-z0-9_]+,)?([A-Za-z0-9_]+)/.exec(url)?.[1]?.toUpperCase();
    const cols = head.split(/[,;]/).map((c) => c.replace(/"/g, "").replace(/:.*/, ""));
    const i = cols.indexOf("DATAFLOW");
    if (flow && i >= 0 && secondLine) {
      const v = String(secondLine).split(/[,;]/)[i]?.replace(/"/g, "").toUpperCase() ?? "";
      if (v && !v.includes(flow)) return { ok: false, why: `this file holds dataflow ${v}, the source is ${flow}` };
    }
    return { ok: true, why: "" };
  }
  if (String(url).endsWith("#json-stat")) { // the long CSV the app makes from JSON-stat (jsonstat.js)
    const cols = head.split(",").map((c) => c.replace(/"/g, ""));
    return cols.includes("VALUE") && cols.some((c) => c.endsWith("_TITLE")) ? { ok: true, why: "" } : { ok: false, why: "this is no CSV made from JSON-stat (it has no value and _title columns)" };
  }
  if (String(url).endsWith("#cbs-odata")) { // the long CSV the app makes from CBS (cbs.js)
    const cols = head.split(",").map((c) => c.replace(/"/g, ""));
    return cols.includes("MEASURE") && cols.includes("VALUE") ? { ok: true, why: "" } : { ok: false, why: "this is no CSV made from CBS (it has no Measure and Value columns)" };
  }
  if (String(url).endsWith("#worldbank")) { // the CSV the app makes from the World Bank's answer (worldbank.js)
    const cols = head.split(",").map((c) => c.replace(/"/g, ""));
    return cols.includes("INDICATOR") && cols.includes("VALUE") ? { ok: true, why: "" } : { ok: false, why: "this is no CSV made from the World Bank (it has no indicator and value columns)" };
  }
  if (String(url).endsWith("#owid")) { // the CSV the app makes from a chart of Our World in Data (owid.js)
    const cols = head.split(",").map((c) => c.replace(/"/g, ""));
    return cols.includes("REF_AREA") && cols.includes("IS_AGGREGATE") ? { ok: true, why: "" } : { ok: false, why: "this is no CSV made from Our World in Data (it has no ref_area and is_aggregate columns)" };
  }
  if (String(url).includes("#opendata=")) return /[,]/.test(head) ? { ok: true, why: "" } : { ok: false, why: "this is no CSV with columns made by Quopt Studio from this source" };
  const want = (/\.([a-z0-9]+)(?:$|[?#])/i.exec(new URL(url).pathname)?.[1] ?? "").toLowerCase();
  const got = (/\.([a-z0-9]+)$/i.exec(fileName ?? "")?.[1] ?? "").toLowerCase();
  if (want && got && want !== got) return { ok: false, why: `the source is a .${want} file, this is a .${got} file` };
  return { ok: true, why: "" };
}
