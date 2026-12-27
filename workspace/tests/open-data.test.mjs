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
// Public sources with an interface of their own (open-data.js), with recorded
// answers (2026-12-22, shortened; tests/open-data-answers.mjs): search, table, figures and
// version of every source, the licence check per dataset, and the reference in a model file.
import assert from "node:assert/strict";
import * as O from "../open-data.js";
import { answer, CASES, INDEX } from "./open-data-answers.mjs";
import { newModel, checkModel, modelDatasets } from "../model-file.js";

const asked = [];
const io = {
  json: async (u, init) => { asked.push(u); return answer(u, init); },
  text: async (u, init) => { asked.push(u); return answer(u, init); },
  index: async () => INDEX,
};
const lines = (csv) => csv.trim().split("\n");

// Every source: find a table, open it, get its figures, and the address goes there and back.
assert.deepEqual(Object.keys(CASES).sort(), Object.keys(O.OPEN_SOURCES).sort(), "a case for every source");
for (const [source, c] of Object.entries(CASES)) {
  O.forgetLists();
  asked.length = 0;
  const found = await O.search(source, c.words, io);
  assert.ok(found.some((x) => x.id === c.table), `${source}: search finds ${c.table}: ${JSON.stringify(found).slice(0, 200)}`);
  assert.ok(found.every((x) => x.label), `${source}: every result has a title`);
  const t = await O.table(source, c.table, io);
  assert.equal(t.title, c.title, `${source}: title`);
  assert.ok(t.vars.length && t.vars.every((v) => v.id && Array.isArray(v.codes)), `${source}: variables`);
  assert.ok(t.licence && t.licence !== "Per dataset", `${source}: a licence`);
  const entry = O.openDataEntry({ source, table: c.table, filter: O.withDefaults(t, c.filter) }, { title: t.title, licence: t.licence });
  assert.ok(O.isOpenData(entry.source));
  assert.equal(O.dataUrl(O.refOf(entry.source)), entry.source, `${source}: address there and back`);
  assert.deepEqual(O.refOf(entry.source), entry.opendata);
  const got = await O.fetchCsv(entry.source, io);
  assert.deepEqual(lines(got.csv).slice(0, 1 + c.first.length), [c.head, ...c.first], `${source}: figures`);
  assert.equal(got.rows, c.rows ?? c.first.length, `${source}: number of rows`);
  assert.equal(got.version, c.version ? `opendata:${source}:${c.table}:${c.version}` : null, `${source}: version`);
  assert.equal(O.statesVersion(entry.source), !!c.version, `${source}: does it state a version`);
  if (c.version) assert.equal(await O.versionOf(entry.source, io), got.version, `${source}: the version asked for by itself`);
  const hosts = O.hostsOf(source);
  assert.ok(asked.every((u) => hosts.includes(new URL(u).hostname)), `${source}: asks only its own hosts: ${asked.find((u) => !hosts.includes(new URL(u).hostname))}`);
  // In a model file the source follows from the reference.
  const m = newModel("t"); m.data = { d: entry };
  assert.deepEqual(checkModel(m).filter((e) => e.startsWith("data")), [], `${source}: a valid model`);
  assert.equal(modelDatasets(m)[0].opendata.source, source);
  m.data.d = { ...entry, source: `${entry.source}x` };
  assert.match(checkModel(m).join(), /does not match its opendata reference/);
}

// Licences of datasets on a portal.
for (const ok of ["cc-by", "cc-zero", "odc-pddl", "CC BY", "CC BY 4.0", "Public Domain U.S. Government", "Public Domain", "Creative Commons Attribution 4.0 International", "Open Data Commons Attribution License"]) assert.ok(O.openLicence(ok), ok);
for (const no of ["", null, "notspecified", "cc-nc", "cc-by-sa", "other-open", "gfdl", "odc-odbl", "CC BY-NC 4.0", "Creative Commons Attribution | Share Alike 4.0 International", "Creative Commons Attribution | NoDerivatives 4.0 International License", "See Terms of Use"]) assert.equal(O.openLicence(no), null, String(no));
for (const [source, id, why] of [["CHILE", "00000000-0000-0000-0000-0000000000c1", /licence “cc-nc”/], ["CDC", "nolc-0001", /states no licence/], ["QATAR", "closed-set", /licence “Restricted”/]]) {
  await assert.rejects(O.table(source, id, io), why);
  await assert.rejects(O.fetchCsv(O.dataUrl({ source, table: id }), io), why, `${source}: also not from an address in a model file`);
}
assert.ok(!(await O.search("CHILE", "poblacion", io)).some((x) => x.id.endsWith("c1")), "a dataset without an open licence is not found");
assert.ok(!(await O.search("CDC", "deaths", io)).some((x) => x.id === "nolc-0001"));

// Choices: defaults, what is needed, and what does not exist.
const nasa = await O.table("NASA", "monthly", io);
assert.throws(() => O.withDefaults(nasa, { latitude: ["52"] }), /give the longitude/);
assert.equal(O.withDefaults(nasa, { latitude: 52.1, longitude: "5.2" }).start[0], "1981");
await assert.rejects(O.fetchCsv(O.dataUrl({ source: "NASA", table: "monthly", filter: { latitude: ["95"], longitude: ["5"] } }), io), /from -90 to 90/);
await assert.rejects(O.fetchCsv(O.dataUrl({ source: "PSA", table: CASES.PSA.table, filter: { Sex: ["9"] } }), io), /Sex has no code 9/);
await assert.rejects(O.fetchCsv(O.dataUrl({ source: "STATCAN", table: CASES.STATCAN.table, filter: { Colour: ["1"] } }), io), /no variable 'Colour'/);
await assert.rejects(O.search("NOAA", "Nairobi", io), /latitude and longitude/);
await assert.rejects(O.table("NYFED", "none", io), /no .*'none'/);
await assert.rejects(O.fetchCsv(O.dataUrl({ source: "USGS", table: "earthquakes", filter: { min_magnitude: ["0"] } }), io), /at most 20,000/);
assert.throws(() => O.dataUrl({ source: "PSA", table: "../x" }), /no table id/);
assert.throws(() => O.dataUrl({ source: "XYZ", table: "a" }), /unknown source 'XYZ'/);
assert.equal(O.refOf("https://evil.example#opendata=PSA/a.px"), null, "an address on another host is none of ours");
assert.equal((await O.search("BLS", "unemployment", io))[0].id, "LNS14000000");

// A large PxWeb choice is asked for in parts, and the parts are joined.
{
  let posts = 0;
  const big = { ...io, json: async (u, init) => {
    if (init?.method !== "POST") return u.endsWith("big.px") ? { title: "Big", variables: [{ code: "a", text: "A", values: Array.from({ length: 300 }, (_, i) => `${i}`), valueTexts: [] }, { code: "b", text: "B", values: Array.from({ length: 300 }, (_, i) => `${i}`), valueTexts: [] }] } : [];
    posts++;
    const q = JSON.parse(init.body).query, dims = Object.fromEntries(q.map((x) => [x.code, { label: x.code, category: { index: x.selection.values } }]));
    const size = q.map((x) => x.selection.values.length);
    return { class: "dataset", id: ["a", "b"], size, dimension: dims, value: q[0].selection.values.flatMap((a) => q[1].selection.values.map((b) => a * 1000 + Number(b))) };
  } };
  const got = await O.fetchCsv(O.dataUrl({ source: "PSA", table: "x/big.px" }), big), rows = lines(got.csv).slice(1).map((l) => l.split(","));
  assert.equal(posts, 2);
  assert.equal(got.rows, 90000);
  assert.ok(rows.every((r) => Number(r[4]) === r[0] * 1000 + Number(r[2])), "every figure keeps its codes");
}

// A table of Statistics Canada with one variable is asked for by coordinate (its SDMX service refuses the key; 2026-12-27).
{
  let body;
  const meta = [{ status: "SUCCESS", object: { cubeTitleEn: "Population", releaseTime: "r1", dimension: [{ dimensionPositionId: 1, dimensionNameEn: "Geography", member: [{ memberId: 1, memberNameEn: "Canada" }, { memberId: 2, memberNameEn: "Ontario" }] }] } }];
  const point = (refPer, value) => ({ refPer, value, scalarFactorCode: 0, frequencyCode: 9 });
  const one = { ...io, json: async (u, opts) => (/getCubeMetadata/.test(u) ? meta : ((body = JSON.parse(opts.body)), [{ status: "SUCCESS", object: { coordinate: "1.0.0.0.0.0.0.0.0.0", vectorDataPoint: [point("2025-10-01", 1), point("2026-04-01", 41)] } }])) };
  const got = await O.fetchCsv(O.dataUrl({ source: "STATCAN", table: "17100009", filter: { Geography: ["1"], start: ["2026"] } }), one);
  assert.equal(got.csv, "Geography,Geography_title,period,value,scalar_factor\n1,Canada,2026-Q2,41,0\n");
  assert.deepEqual(body.map((x) => x.coordinate), ["1.0.0.0.0.0.0.0.0.0"]);
}
console.log("open-data tests passed");
