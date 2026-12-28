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
// Run: node app/workspace/tests/name-slips.test.mjs
import assert from "node:assert/strict";
import { nameList, nameMeant, namesIn, readNames } from "../name-slips.js";
import { queryTable } from "../data-query.js";

const towns = ["Schiermonnikoog", "Schiedam", "Amsterdam", "Utrecht", "Utrechtse Heuvelrug", "Haarlemmermeer", "Haarlem", "Laren (NH.)", "Baarn", "Laarbeek", "'s-Gravenhage", "Urk", "Epe", "Eindhoven", "Bergen (L.)", "Bergen (NH.)", "Midden-Delfland"];
const names = nameList(towns), is = (said) => nameMeant(said, names);
for (const [said, name] of [["Schiermonikoog", "Schiermonnikoog"], ["schiermonikoog", "Schiermonnikoog"], ["Schiermonikog", "Schiermonnikoog"], ["Amsterdm", "Amsterdam"], ["Asmterdam", "Amsterdam"], ["Utrech", "Utrecht"], ["Haarlemermeer", "Haarlemmermeer"], ["Eindhovn", "Eindhoven"], ["Utrechtse Heuvelrg", "Utrechtse Heuvelrug"], ["s-Gravenhaage", "'s-Gravenhage"]]) assert.equal(is(said)?.name ?? null, name, said);
assert.deepEqual(is("Laarn"), { maybe: ["Baarn", "Laren"] }); // two fit: the person says which
for (const said of ["Amsterdam", "Urkk", "Ep", "Parijs", "Rotterdam", "Zwolle"]) assert.equal(is(said), null, said); // right, short, or not there
assert.equal(nameMeant("GM0364", nameList(["GM0363", "GM0365"])), null); // a code is right or it is not
assert.equal(nameMeant("Region 12", nameList(["Region 11", "Region 13"])), null);

const data = namesIn([{ title: "Six kinds of town", columns: ["gemeente", "type", "inwoners"], rows: towns.map((t, i) => [t, i % 2 ? "Rural community" : "Commuter town", i]) }], ["Bevolking per provincie"]);
const read = (q) => readNames(q, data);
assert.equal(read("Welk type is Schiermonikoog?").question, "Welk type is Schiermonnikoog?");
assert.deepEqual(read("welk type is schiermonikoog").read, [{ said: "schiermonikoog", name: "Schiermonnikoog" }]);
assert.equal(read("Vergelijk Amsterdm met Utrech.").question, "Vergelijk Amsterdam met Utrecht.");
assert.equal(read("Welk type is 's-Gravenhaage?").question, "Welk type is 's-Gravenhage?");
assert.equal(read("Hoeveel inwoners heeft Utrechtse Heuvelrg?").question, "Hoeveel inwoners heeft Utrechtse Heuvelrug?");
assert.deepEqual(read("Welk type is Laarn?").ask, { said: "Laarn", choices: ["Baarn", "Laren"] });
for (const q of ["Welk type is Schiermonnikoog?", "Welke Amsterdamse gemeenten zijn er?", "Hoeveel inwoners hebben de gemeenten gemiddeld?", "Which towns are commuter towns?", "Wat is het verschil tussen Rotterdam en Zwolle?", "Hoeveel mensen wonen in Laren?", "Waarom is Heerlen anders dan de andere gemeenten?"]) assert.deepEqual([read(q).question, read(q).read, read(q).ask], [q, [], null], q);

const t = { id: "towns", title: "Towns", columns: ["gemeente", "type"], rows: towns.map((x, i) => [x, i % 2 ? "a" : "b"]), names: {} };
const out = queryTable(t, { where: [{ column: "gemeente", is: "=", value: "Schiermonikoog" }] });
assert.equal(out.rows.length, 1);
assert.match(out.notes.join(" "), /no “Schiermonikoog” in the data; it is read as “Schiermonnikoog”/);
assert.throws(() => queryTable(t, { where: [{ column: "gemeente", is: "=", value: "Laarn" }] }), /Closest/);
console.log("name-slips: all tests pass");
