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
// Finding sources for a research question (discover.js, ROADMAP A9d), on the
// real index app/data/source_index.json. The test topics: five subjects, each asked
// in English and in Dutch; for each, the main tables of at least two providers
// must be among the first candidates. (Topics proposed 2026-12-18; the owner
// may choose others: edit TOPICS.)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { discover, conceptsOf, CONCEPTS } from "../discover.js";

const idx = JSON.parse(readFileSync(new URL("../../data/source_index.json", import.meta.url), "utf8"));
const TOPICS = [
  { en: "Which sources do I have to study the global trend in wage growth?", nl: "Welke bronnen zijn er voor de wereldwijde trend in loongroei?", want: ["OECD.ELS.SAE,DSD_EARNINGS@AV_AN_WAGE,1.0", "tesem170", "teilm120", "85663NED", "lc_lci_r2_a", "earn_nt_net"] },
  { en: "unemployment in Europe", nl: "werkloosheid in Europa", want: ["une_rt_a", "une_rt_m", "OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0", "80590ned", "DF_UNE_2EAP_SEX_AGE_RT"] },
  { en: "inflation in the euro area", nl: "inflatie in de eurozone", want: ["prc_hicp_manr", "prc_hicp_aind", "OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0", "86141NED"] },
  { en: "greenhouse gas emissions per country", nl: "uitstoot van broeikasgassen per land", want: ["env_air_gge", "OECD.ENV.EPI,DSD_AIR_GHG@DF_AIR_GHG,1.0", "85669NED"] },
  { en: "house prices in the Netherlands and Europe", nl: "huizenprijzen in Nederland en Europa", want: ["prc_hpi_a", "prc_hpi_q", "OECD.SDD.TPS,DSD_RHPI@DF_RHPI_ALL,1.1", "OECD.ECO.MPD,DSD_AN_HOUSE_PRICES@DF_HOUSE_PRICES,1.0", "85773NED"] },
];
const providerOf = (id) => idx.items.find((r) => r[1] === id)?.[0];
for (const t of TOPICS) {
  for (const lang of ["en", "nl"]) {
    const r = discover(idx, t[lang], { limit: 12, perProvider: 4 });
    const hits = r.candidates.slice(0, 12).filter((c) => t.want.includes(c.id));
    const providers = new Set(hits.map((c) => c.provider));
    assert.ok(providers.size >= 2, `${lang} "${t[lang]}": main tables of ${providers.size} provider(s) among the first 12: ${r.candidates.map((c) => c.id).join(", ")}`);
    assert.ok(t.want.includes(r.candidates[0].id) || r.candidates.slice(0, 3).some((c) => t.want.includes(c.id)), `${lang} "${t[lang]}": no main table in the first three`);
  }
  for (const id of t.want) if (!/^DF_UNE/.test(id)) assert.ok(providerOf(id), `${id} is not in the index any more: rebuild it or update the test`);
}
// The ECB and the World Bank (2026-12-22): the table to start with comes first of its provider.
for (const [q, provider, id] of [["exchange rate of the euro and the dollar", "ECB", "EXR"], ["wisselkoers euro dollar", "ECB", "EXR"], ["money supply M3", "ECB", "BSI"],
  ["levensverwachting wereldwijd", "WB", "SP.DYN.LE00.IN"], ["poverty in Africa", "WB", "SI.POV.DDAY"], ["GDP per country in the world", "WB", "NY.GDP.MKTP.CD"], ["hypotheekrente in Nederland", "ECB", null]]) {
  const c = discover(idx, q, { limit: 12, perProvider: 4 }).candidates;
  assert.equal(c[0]?.provider, provider, `"${q}": first is ${c[0]?.provider} ${c[0]?.id}`);
  if (id) assert.equal(c[0].id, id, `"${q}": first is ${c[0].id}`);
}
assert.ok(discover(idx, "hypotheekrente in Nederland").candidates.slice(0, 3).some((c) => c.id === "MIR"));
// The Australian Bureau of Statistics (2026-12-22): first when Australia is asked for, not in front otherwise.
for (const [q, id] of [["unemployment in Australia", "LF"], ["inflatie in Australië", "CPI"], ["wage growth in Australia", "WPI"]]) {
  const c = discover(idx, q, { limit: 12, perProvider: 4 }).candidates;
  assert.ok(c[0]?.provider === "ABS" && c[0].id === id, `"${q}": first is ${c[0]?.provider} ${c[0]?.id}`);
}
assert.ok(discover(idx, "unemployment per country", { limit: 12, perProvider: 4 }).candidates.slice(0, 3).every((c) => c.provider !== "ABS"));
// Households and removals (2026-12-27): "huishoudens" holds "huis" and "houd", and is about neither homes nor their price.
for (const [q, re] of [["huishoudens", /^71486ned$/], ["eenpersoonshuishoudens per gemeente", /^71486ned$/], ["inkomen huishoudens", /^(83932NED|84493NED)$/], ["vermogen huishoudens", /^8383[45]NED$/],
  ["huishoudelijk afval", /^83452NED$/], ["verhuizingen", /^(84547NED|60048ned)$/]]) {
  const c = discover(idx, q, { limit: 12, perProvider: 4 }).candidates;
  assert.ok(re.test(c[0]?.id), `"${q}": first is ${c[0]?.provider} ${c[0]?.id}`);
}
assert.notEqual(discover(idx, "households in Europe").candidates[0].provider, "CBS");
// A table number, in capitals or not, and a title copied from the CBS (2026-12-27).
for (const [q, id] of [["71486NED", "71486ned"], ["tabel 7233", "7233"], ["Bevolkingsontwikkeling; regio per maand", "37230ned"]]) assert.equal(discover(idx, q).candidates[0]?.id, id, q);
// A question in Dutch that names no area: the CBS first; the same in English, or about Europe: not.
for (const [q, re] of [["huizenprijzen", /^85773NED$/], ["bevolkingsprognose", /^86474NED$/], ["veestapel", /^84952NED$/], ["hypotheken", /^85162NED$/], ["vergrijzing", /^85496NED$/], ["misdaad", /^837?[26]/]]) assert.match(discover(idx, q).candidates[0]?.id ?? "", re, q);
for (const q of ["house prices", "huizenprijzen in Europa", "bbp per land"]) assert.notEqual(discover(idx, q).candidates[0].provider, "CBS", q);
// Compounds and synonyms.
assert.deepEqual(conceptsOf("loongroei").map((i) => CONCEPTS[i][0]).sort(), ["growth", "wages"]);
assert.deepEqual(conceptsOf("unemployment").map((i) => CONCEPTS[i][0]), ["unemployment"]);
assert.ok(conceptsOf("", ["salaries"]).length === 1);
assert.deepEqual(discover(idx, "the and of").candidates, []);
console.log(`discover: ${TOPICS.length} topics in English and Dutch find the main tables of at least two providers (index of ${idx.items.length} tables)`);
