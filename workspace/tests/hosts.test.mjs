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
// node app/workspace/tests/hosts.test.mjs — the rules for user-added data hosts (A9b, ADR-0038 T6).
import assert from "node:assert/strict";
import { hostProblem, normHost, createHosts, COOKIE } from "../hosts.js";

for (const ok of ["data.example.org", "https://Data.Example.ORG/api/v1?x=1", "sdmx.oecd.org", "api.worldbank.org"]) assert.equal(hostProblem(ok), null, ok);
for (const [bad, why] of [["", /Give a host/], ["http://data.example.org", /Only https/], ["ftp://x.org", /Only https/], ["*.example.org", /wildcard|not a host/i],
  ["127.0.0.1", /IP/], ["10.0.0.8", /IP/], ["[::1]", /IP|not a host/], ["localhost", /local/], ["nas.local", /local/], ["db.internal", /local/], ["intranet", /local/],
  ["https://user:pw@data.example.org", /not a host/], ["data.example.org:8443", /not a host/], ["exa mple.org", /not a host|valid/]])
  assert.match(hostProblem(bad) ?? "", why, bad);
assert.equal(normHost("HTTPS://Data.Example.org./x"), "data.example.org");

const mem = new Map(); const ls = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
const doc = { cookie: "" };
const h = createHosts({ ls, doc, trusted: ["ec.europa.eu"] });
assert.deepEqual(h.add("https://data.example.org/x"), { ok: true, host: "data.example.org" });
assert.match(doc.cookie, new RegExp(`^${COOKIE}=data.example.org; Path=/; Max-Age=31536000; SameSite=Strict`));
assert.equal(h.add("data.example.org").already, true);
assert.equal(h.add("ec.europa.eu").already, true, "a trusted host is not added twice");
assert.equal(h.add("192.168.1.2").ok, false);
assert.deepEqual(h.all(), ["ec.europa.eu", "data.example.org"]);
assert.equal(h.allows("https://data.example.org/a.csv"), true);
assert.equal(h.allows("https://evil.example.net/a.csv"), false);
h.remove("data.example.org");
assert.deepEqual(h.added(), []);
assert.match(doc.cookie, /Max-Age=0/, "the cookie goes when the list is empty");
mem.set("qs.dataHosts", JSON.stringify(["ok.example.org", "127.0.0.1", "x"]));
assert.deepEqual(h.added(), ["ok.example.org"], "a tampered list keeps only valid hosts");
console.log("hosts: only public https host names are added, kept in this browser and in the cookie the server reads");
