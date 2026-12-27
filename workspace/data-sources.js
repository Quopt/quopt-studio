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
// Every connected data source, as Settings shows it: each can be switched off by itself
// (owner, 2026-12-22). A source that is off is not asked for anything; a model that uses it
// runs on the local copy. The browser keeps the ids that are off, so a new source starts on.
// The list follows from the registries, so a source added there is listed by itself.
// Tests: tests/data-sources.test.mjs.

import { PROFILES } from "./sdmx.js";
import { JSONSTAT_OFFICES } from "./jsonstat.js";
import { OPEN_SOURCES, hostsOf } from "./open-data.js";
import { CBS_BASE } from "./cbs.js";
import { WB_BASE } from "./worldbank.js";
import { OWID_BASE } from "./owid.js";

const origin = (u) => new URL(u).origin;
// {id, name, adapter (as in data/sources.json), at: the addresses that belong to it}
export const DATA_SOURCES = [
  { id: "cbs", name: "CBS StatLine", adapter: "cbs", at: [CBS_BASE] },
  ...Object.entries(PROFILES).map(([k, p]) => ({ id: k.toLowerCase(), name: p.name, adapter: `sdmx:${k}`, at: [p.base] })),
  { id: "worldbank", name: "World Bank", adapter: "worldbank", at: [WB_BASE] },
  { id: "owid", name: "Our World in Data", adapter: "owid", at: [origin(OWID_BASE), "https://api.ourworldindata.org"] },
  ...Object.entries(JSONSTAT_OFFICES).map(([k, o]) => ({ id: k.toLowerCase(), name: o.name, adapter: `jsonstat:${k}`, at: [o.base] })),
  ...Object.entries(OPEN_SOURCES).map(([k, o]) => ({ id: k.toLowerCase(), name: o.name, adapter: `opendata:${k}`, at: hostsOf(k).map((h) => `https://${h}`) })),
];
// The source of a provider code (ESTAT, WB, STATCAN), an adapter or an id.
const ALIAS = { wb: "worldbank" };
export function dataSource(code) {
  const c = String(code ?? "").trim().toLowerCase();
  return DATA_SOURCES.find((s) => s.id === (ALIAS[c] ?? c) || s.adapter.toLowerCase() === c);
}
// The same, also from words: "Statistics Canada", "world bank".
export function findDataSource(words) {
  const w = String(words ?? "").trim().toLowerCase();
  return w ? dataSource(w) ?? DATA_SOURCES.find((s) => s.name.toLowerCase() === w) ?? DATA_SOURCES.find((s) => s.name.toLowerCase().includes(w)) : undefined;
}
// The connected source an address belongs to; undefined for another address.
export function sourceOfUrl(url) {
  const u = String(url);
  return DATA_SOURCES.find((s) => s.at.some((a) => u === a || (u.startsWith(a) && /[/?#]/.test(u[a.length]))));
}
// Sources that are out for now, because they worked before and give no figures at the moment
// (owner, 2026-12-27). A model may still name one: it runs on its local copy, and without a copy
// the person reads parkedText. To bring one back: revert the commit that parked it.
// {code, name, at: the address its figures came from}
export const PARKED_SOURCES = [
  { code: "DST", name: "Statistics Denmark", at: "https://api.statbank.dk/v1" },
  { code: "ABS", name: "The Australian Bureau of Statistics", at: "https://data.api.abs.gov.au/rest" },
  { code: "ILO", name: "ILOSTAT", at: "https://sdmx.ilo.org/rest" },
];
export const parkedSource = (url) => PARKED_SOURCES.find((s) => String(url).startsWith(s.at));
export const parkedText = (name) => `${name} gives no figures at the moment, so Quopt Studio does not use it for now. Choose a table of another source, or try a later version.`;
export const offText = (names) => `${names.join(" and ")} ${names.length > 1 ? "are" : "is"} switched off in Settings › Data sources, so nothing is asked there. Switch ${names.length > 1 ? "them" : "it"} on to use ${names.length > 1 ? "them" : "it"}.`;
