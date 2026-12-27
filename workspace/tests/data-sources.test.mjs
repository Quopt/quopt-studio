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
// The list of connected data sources behind the switches in Settings (data-sources.js):
// the same sources as the guided ones of the catalogue, each with its addresses.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DATA_SOURCES, dataSource, findDataSource, sourceOfUrl, offText, PARKED_SOURCES, parkedSource, parkedText } from "../data-sources.js";
import { PROVIDERS } from "../discover.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url), "utf8"));
const guided = read("sources.json").sources.filter((s) => s.adapter), hosts = read("trusted_hosts.json").hosts;
assert.deepEqual(DATA_SOURCES.map((s) => s.adapter).sort(), guided.map((s) => s.adapter).sort(), "every guided source of the catalogue has a switch, and the other way round");
assert.equal(new Set(DATA_SOURCES.map((s) => s.id)).size, DATA_SOURCES.length, "ids are unique");
for (const s of DATA_SOURCES) for (const a of s.at) {
  assert.ok(hosts.includes(new URL(a).hostname), `${s.id}: ${a} is a trusted host`);
  assert.equal(sourceOfUrl(`${a}/x?y=1`)?.id, s.id, `${s.id}: its address belongs to it`);
}
for (const s of guided) assert.ok(sourceOfUrl(s.api), `${s.id}: the address in the catalogue belongs to a source`);
for (const p of Object.keys(PROVIDERS)) assert.ok(dataSource(p), `provider ${p} of the index has a switch`);
assert.equal(dataSource("WB").id, "worldbank");
assert.equal(findDataSource("statistics canada").id, "statcan");
assert.equal(findDataSource("Eurostat").id, "estat");
assert.equal(findDataSource("nothing like it"), undefined);
assert.equal(findDataSource(""), undefined);
// Only the statistics interface of Eurostat, not the rest of its host (web search uses that).
assert.equal(sourceOfUrl("https://ec.europa.eu/eurostat/statistics-explained/api.php"), undefined);
assert.equal(sourceOfUrl("https://data.gov.sg.example.com/x"), undefined);
assert.equal(sourceOfUrl("https://data.gov.il#opendata=x").id, "datagovil");
assert.match(offText(["ECB"]), /^ECB is switched off in Settings/);
// A source that is parked: no switch and not trusted, and its address still says what it was.
for (const s of PARKED_SOURCES) {
  assert.equal(sourceOfUrl(`${s.at}/x?y=1`), undefined, `${s.name} is out of the list`);
  assert.equal(parkedSource(`${s.at}/x?y=1`), s);
  assert.ok(!hosts.includes(new URL(s.at).hostname), `${s.name} is no trusted host`);
}
assert.equal(parkedSource(dataSource("ESTAT").at[0]), undefined);
assert.match(parkedText("Office X"), /^Office X gives no figures at the moment/);
assert.ok(PARKED_SOURCES.every((s) => !dataSource(s.code)));
console.log("data-sources tests passed");
