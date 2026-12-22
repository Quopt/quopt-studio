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
// every connected source.) CBS, the World Bank and the JSON-stat offices state a table
// version themselves (cbs.js, worldbank.js, jsonstat.js). This module adds the SDMX
// institutes, which state it next to the dataflow, and the rule for sources that state
// nothing (the ECB, OData, paged JSON, a file whose host gives no version): their copy is
// asked for again when it is older than MAX_AGE, and the two answers are compared.
//
// Pure; tested in tests/source-version.test.mjs. Checked live on 2026-12-22.
import { PROFILES } from "./sdmx.js";
import { isSdmx } from "./source-fetch.js";

export const CHECK_MS = 8000; // a run waits this long for a version, then uses the local copy
export const REFRESH_MS = 10000; // and this long for a second answer of a source without a version
export const SEEN_MS = 15 * 60 * 1000; // a version is not asked again within this time
export const MAX_AGE_MS = 6 * 3600 * 1000; // a copy without a version is asked for again after this time

const ACCEPT = "application/vnd.sdmx.structure+xml;version=2.1, application/xml;q=0.9, */*;q=0.5";

// The institute and dataflow of an SDMX address: {provider, flow: [agency?, id, version?]}, or null.
export function flowOf(url) {
  if (!isSdmx(url)) return null;
  for (const [provider, p] of Object.entries(PROFILES)) {
    const at = `${p.base}/data/`;
    if (String(url).startsWith(at)) return { provider, flow: decodeURIComponent(String(url).slice(at.length).split(/[/?#]/)[0]).split(",") };
  }
  return null;
}

// An annotation's title by its type (Eurostat, ILO): <Annotation><AnnotationTitle>…</…><AnnotationType>type</…>
function annotation(xml, type) {
  for (const m of xml.matchAll(/<(?:\w+:)?Annotation\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Annotation>/g)) {
    if (new RegExp(`<(?:\\w+:)?AnnotationType>\\s*${type}\\s*<`).test(m[1])) return /<(?:\w+:)?AnnotationTitle>\s*([^<]+?)\s*</.exec(m[1])?.[1] ?? "";
  }
  return "";
}
// .Stat Suite (OECD, ABS): the data now in force is described by an actual constraint, valid
// from the moment it was published. One in the future is a release under embargo.
function publishedAt(xml, now) {
  const from = [...xml.matchAll(/<(?:\w+:)?ContentConstraint\b[^>]*>/g)].map((m) => m[0]).filter((t) => /\btype="Actual"/.test(t))
    .map((t) => /\bvalidFrom="([^"]+)"/.exec(t)?.[1]).filter((d) => d && Date.parse(d) <= now);
  return from.sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? "";
}
const constraints = { path: ([agency, id, version = "latest"]) => `dataflow/${agency}/${id}/${version}?references=contentconstraint`, read: publishedAt };
const SIGNALS = {
  ESTAT: { path: (f) => `dataflow/ESTAT/${f.at(-1)}/latest`, read: (xml) => annotation(xml, "UPDATE_DATA") || annotation(xml, "DISSEMINATION_TIMESTAMP_DATA") },
  ILO: { path: (f) => `dataflow/ILO/${f.length > 1 ? f[1] : f[0]}/${f[2] ?? "latest"}`, read: (xml) => annotation(xml, "LAST_UPDATE") },
  OECD: constraints,
  ABS: constraints,
  UAE: constraints,
};

// Where an SDMX source states when its figures were last published:
// {url, accept, read(text, now) -> version or ""}; null when it does not say.
export function versionRequest(url) {
  const ref = flowOf(url), s = ref && SIGNALS[ref.provider];
  if (!s) return null;
  const flow = ref.flow.length > 1 ? ref.flow : ["ABS", "UAE"].includes(ref.provider) ? [PROFILES[ref.provider].agency, ...ref.flow] : ref.provider === "OECD" ? ["all", ...ref.flow] : ref.flow;
  const id = flow.length > 1 ? flow[1] : flow[0];
  return { url: `${PROFILES[ref.provider].base}/${s.path(flow)}`, accept: ACCEPT,
    read: (text, now = Date.now()) => { const v = s.read(String(text), now); return v ? `sdmx:${ref.provider}:${id}:${v}` : ""; } };
}

// Is a copy without a version old enough to ask again? entry: the cache's record.
export const isOld = (entry, now = Date.now()) => now - Math.max(entry?.storedAt ?? 0, entry?.checkedAt ?? 0) > MAX_AGE_MS;

// The result of a promise, or {late: true} after ms.
export function within(promise, ms) {
  let h;
  return Promise.race([promise.then((value) => ({ value })), new Promise((r) => { h = setTimeout(() => r({ late: true }), ms); })]).finally(() => clearTimeout(h));
}
